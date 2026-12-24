import assert from "node:assert/strict";
import { test } from "node:test";
import { createRateLimiter } from "@/lib/rate-limit";

const WINDOW_MS = 1000;

test("allows the limit, then nothing until the window ends", () => {
  const take = createRateLimiter({ limit: 2, windowMs: WINDOW_MS, maxKeys: 10 });

  assert.equal(take("a", 0), true);
  assert.equal(take("a", 500), true);
  assert.equal(take("a", 999), false);
  assert.equal(take("b", 999), true);
  assert.equal(take("a", WINDOW_MS), true);
});

test("forgets the oldest key instead of growing past maxKeys", () => {
  const take = createRateLimiter({ limit: 1, windowMs: WINDOW_MS, maxKeys: 2 });

  take("a", 0);
  take("b", 1);
  take("c", 2);

  assert.equal(take("c", 3), false);
  assert.equal(take("b", 3), false);
  assert.equal(take("a", 3), true);
});
