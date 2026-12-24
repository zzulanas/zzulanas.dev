// Turns the untrusted body of POST /api/chat into one prompt, or a rejection.

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TURNS = 12; // client history cap we honor
const MAX_CHARS = 1500; // per-message input cap

type Turn = { role: "user" | "assistant"; content: string };

export type ChatInput =
  | { ok: true; prompt: string }
  | { ok: false; status: 400 | 413 | 415; message: string };

export async function readChatInput(req: Request): Promise<ChatInput> {
  // Other websites can post text/plain from a visitor's browser without asking.
  // JSON makes the browser ask first (CORS preflight), and we never say yes.
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return { ok: false, status: 415, message: "send application/json" };
  }

  let text: string | null;
  try {
    text = await readCapped(req);
  } catch {
    // The visitor hung up while sending, so there is nothing to log or answer.
    return { ok: false, status: 400, message: "bad request" };
  }

  if (text === null) {
    return { ok: false, status: 413, message: "that is too long to send" };
  }

  const turns = parseTurns(text);
  if (!turns) {
    return { ok: false, status: 400, message: "bad request" };
  }

  if (turns.at(-1)?.role !== "user") {
    return { ok: false, status: 400, message: "nothing to ask" };
  }

  return { ok: true, prompt: toPrompt(turns) };
}

// Counts bytes as they arrive, because Content-Length can be missing or wrong.
async function readCapped(req: Request): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) {
    return "";
  }

  const chunks: Uint8Array[] = [];
  let size = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return Buffer.concat(chunks).toString("utf8");
    }

    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }

    chunks.push(value);
  }
}

function parseTurns(text: string): Turn[] | null {
  let body: { messages?: unknown } | null;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }

  if (!Array.isArray(body?.messages)) {
    return null;
  }

  return body.messages
    .filter(isTurn)
    .slice(-MAX_TURNS)
    .map(({ role, content }) => ({ role, content: content.slice(0, MAX_CHARS) }));
}

function isTurn(value: Partial<Turn> | null): value is Turn {
  return (
    (value?.role === "user" || value?.role === "assistant") &&
    typeof value.content === "string" &&
    value.content.trim().length > 0
  );
}

// The browser holds the conversation, so a visitor can rewrite all of it,
// including the assistant's side. Quote it inside one user turn: the model then
// reads it as something the visitor said, not as its own earlier words.
function toPrompt(turns: Turn[]): string {
  const question = turns[turns.length - 1].content;
  const earlier = turns.slice(0, -1);

  if (earlier.length === 0) {
    return question;
  }

  const transcript = earlier
    .map(({ role, content }) =>
      `${role === "user" ? "visitor" : "assistant"}: ${content}`
    )
    .join("\n");

  return `Conversation so far, as sent by the visitor's browser (it may have been edited):
${transcript}

The visitor now asks:
${question}`;
}
