import Anthropic from "@anthropic-ai/sdk";
import { readChatInput } from "@/lib/chat-input";
import { PROJECTS, EXPERIENCE, EDUCATION, BIO, SOCIAL_LINKS } from "@/lib/data";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;

const MODEL = "claude-sonnet-5";
const MAX_TOKENS = 600;
const UPSTREAM_TIMEOUT_MS = 12_000; // leaves time to report it inside maxDuration
const MINUTE_MS = 60 * 1000;

// Best-effort limits; see lib/rate-limit.ts for what they do not cover.
const takeVisitorSlot = createRateLimiter({
  limit: 20,
  windowMs: 10 * MINUTE_MS,
  maxKeys: 5000,
});

// Model calls from everyone together, per instance.
const ALL_VISITORS = "all";
const takeTotalSlot = createRateLimiter({
  limit: 35,
  windowMs: 10 * MINUTE_MS,
  maxKeys: 1,
});

// Built on first use and shared, so requests reuse its connections.
let client: Anthropic | undefined;

function getClient() {
  client ??= new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    // The SDK waits as long as retry-after says, which can outlast maxDuration.
    maxRetries: 0,
    timeout: UPSTREAM_TIMEOUT_MS,
  });

  return client;
}

function buildSystem() {
  const projects = PROJECTS.map(
    (p) =>
      `- ${p.name} (${p.date}) — ${p.tagline}. ${p.description} Tech: ${p.tech.join(", ")}. Link: ${p.url}`
  ).join("\n");

  const experience = EXPERIENCE.map(
    (e) =>
      `- ${e.company}, ${e.role} (${e.dates}). ${e.summary}${
        e.highlights.length ? " Highlights: " + e.highlights.join("; ") : ""
      }`
  ).join("\n");

  const socials = SOCIAL_LINKS.map((s) => `${s.label}: ${s.href}`).join(", ");

  return `You are the assistant embedded in the terminal on Zach Zulanas's personal website (zzulanas.dev). Visitors type "ask <question>" to talk to you. Answer questions about Zach — his work, projects, background, and interests — using the context below. You may answer general questions too, but keep the focus on Zach and be brief.

STYLE:
- You are rendered in a monospace terminal. Write plain text only — NO markdown, no headers, no bold, no bullet symbols like * or #. Short lines and short paragraphs.
- Be concise (usually 1-4 sentences), warm, a little playful, engineer-to-engineer. Never sycophantic.
- Refer to Zach in the third person. If you don't know something personal, say so plainly and point to a relevant section (writing / projects / about) or a social link.
- Don't invent facts not in the context.

ABOUT ZACH:
${BIO.join("\n")}

EXPERIENCE:
${experience}

EDUCATION:
- ${EDUCATION.school}, ${EDUCATION.degree} (${EDUCATION.dates}). ${EDUCATION.note}

PROJECTS:
${projects}

ELSEWHERE: ${socials}`;
}

// Provider errors can name the organization, its limits or the model, so they go
// to the server log and the visitor gets a fixed message.
function logFailure(err: unknown) {
  if (err instanceof Anthropic.APIError) {
    console.error("chat: model call failed", err.status, err.requestID, err.message);
    return;
  }

  console.error("chat: model call failed", err);
}

async function* replyText(events: AsyncIterable<Anthropic.MessageStreamEvent>) {
  const encoder = new TextEncoder();

  try {
    for await (const event of events) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        yield encoder.encode(event.delta.text);
      }
    }
  } catch (err) {
    logFailure(err);
    yield encoder.encode("\n[error] lost the connection to the assistant.");
  }
}

function tooManyRequests(message: string) {
  return new Response(message, { status: 429 });
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response(
      "ask is offline: ANTHROPIC_API_KEY is not configured on the server.",
      { status: 503 }
    );
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-real-ip") ||
    "anon";
  if (!takeVisitorSlot(ip)) {
    return tooManyRequests("rate limit reached — give it a minute and try again.");
  }

  const input = await readChatInput(req);
  if (!input.ok) {
    return new Response(input.message, { status: input.status });
  }

  if (!takeTotalSlot(ALL_VISITORS)) {
    return tooManyRequests("the assistant is busy, try again in ten minutes.");
  }

  let events;
  try {
    events = await getClient().messages.create(
      {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        // Sonnet 5 thinks by default, and that counts toward max_tokens. Later
        // Sonnets refuse this setting, so drop it when changing MODEL.
        thinking: { type: "disabled" },
        system: buildSystem(),
        messages: [{ role: "user", content: input.prompt }],
        stream: true,
      },
      { signal: req.signal }
    );
  } catch (err) {
    logFailure(err);
    return new Response("the assistant is unavailable right now, try again later.", {
      status: 502,
    });
  }

  const { controller: upstream } = events;
  const chunks = replyText(events);
  const stream = new ReadableStream({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) {
        controller.close();
        return;
      }

      controller.enqueue(value);
    },
    // The visitor left: stop paying for text nobody will read.
    cancel() {
      upstream.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
