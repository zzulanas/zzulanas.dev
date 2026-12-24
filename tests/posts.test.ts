import assert from "node:assert/strict";
import { test } from "node:test";
import { getPost } from "@/lib/posts";

test("only reads files in the posts folder", () => {
  // README.md exists one level up, so this would find it.
  assert.equal(getPost("../README"), null);
  assert.equal(getPost("no-such-post"), null);
});
