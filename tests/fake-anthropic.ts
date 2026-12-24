// Stands in for api.anthropic.com by replacing the global fetch the SDK uses,
// so the real route and the real SDK run but nothing leaves the machine.

type Reply = (init: RequestInit) => Response | Promise<Response>;

export type SentBody = {
  system: string;
  thinking?: { type: string };
  messages: { role: string; content: string }[];
};

const SSE = { "Content-Type": "text/event-stream" };

export const sent: { body: SentBody; signal: AbortSignal }[] = [];

let reply: Reply = () => streamed("hello");

export function replyWith(next: Reply) {
  reply = next;
}

export function reset() {
  sent.length = 0;
  reply = () => streamed("hello");
}

globalThis.fetch = async (_url, init = {}) => {
  sent.push({ body: JSON.parse(String(init.body)), signal: init.signal! });
  return reply(init);
};

process.env.ANTHROPIC_API_KEY = "made-up-key-for-tests";

function frame(type: string, data: object) {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
}

export function textFrame(text: string) {
  return frame("content_block_delta", {
    index: 0,
    delta: { type: "text_delta", text },
  });
}

export function streamed(text: string) {
  return new Response(textFrame(text) + frame("message_stop", {}), {
    headers: SSE,
  });
}

export function failed(status: number, message: string, headers = {}) {
  return Response.json(
    { type: "error", error: { type: "invalid_request_error", message } },
    { status, headers }
  );
}

// Sends one chunk, then breaks (`error` frame) or stays open until aborted.
export function broken(text: string, message: string) {
  return new Response(
    textFrame(text) +
      frame("error", { error: { type: "overloaded_error", message } }),
    { headers: SSE }
  );
}

export function neverEnding(text: string, init: RequestInit) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(textFrame(text)));
      init.signal!.addEventListener("abort", () =>
        controller.error(init.signal!.reason)
      );
    },
  });

  return new Response(body, { headers: SSE });
}

let visitor = 0;

export function ask(messages: unknown, init: RequestInit = {}) {
  visitor += 1;
  return new Request("http://localhost/api/chat", {
    method: "POST",
    body: JSON.stringify({ messages }),
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": `10.0.${visitor >> 8}.${visitor & 255}`,
      ...init.headers,
    },
  });
}
