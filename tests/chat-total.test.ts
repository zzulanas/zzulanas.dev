import assert from "node:assert/strict";
import { test } from "node:test";
import { ask, sent } from "@/tests/fake-anthropic";
import { POST } from "@/app/api/chat/route";

const TOTAL_LIMIT = 200;

test("caps model calls across all visitors", async () => {
  const question = [{ role: "user", content: "hi" }];
  let last = 200;

  // Every request comes from a new address, so only the total can stop it.
  for (let i = 0; i <= TOTAL_LIMIT; i += 1) {
    const res = await POST(ask(question));
    await res.text();
    last = res.status;
  }

  assert.equal(last, 429);
  assert.equal(sent.length, TOTAL_LIMIT);
});
