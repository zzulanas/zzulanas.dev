import assert from "node:assert/strict";
import { test } from "node:test";

test("finds no post when the posts folder is missing", async () => {
  // lib/posts.ts looks for _posts where the app starts; tests/ has none.
  process.chdir(import.meta.dirname);
  const { getPost } = await import("@/lib/posts");

  assert.equal(getPost("anything"), null);
});
