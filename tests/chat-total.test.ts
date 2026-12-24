import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { ask, sent } from "@/tests/fake-anthropic";
import { POST } from "@/app/api/chat/route";

const TOTAL_LIMIT = 35;
const WINDOW_MS = 10 * 60 * 1000;
const QUESTION = [{ role: "user", content: "hi" }];

test("caps model calls across all visitors, for ten minutes", async () => {
  mock.timers.enable({ apis: ["Date"] });

  // Every request comes from a new address, so only the total can stop it.
  for (let i = 0; i < TOTAL_LIMIT; i += 1) {
    assert.equal((await POST(ask(QUESTION))).status, 200);
  }

  const refused = await POST(ask(QUESTION));
  assert.equal(refused.status, 429);
  assert.match(await refused.text(), /busy/);
  assert.equal(sent.length, TOTAL_LIMIT);

  mock.timers.tick(WINDOW_MS);
  assert.equal((await POST(ask(QUESTION))).status, 200);
});
