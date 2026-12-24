import assert from "node:assert/strict";
import { test } from "node:test";
import { toInlineJson } from "@/lib/json-ld";

test("a string value cannot close the script tag", () => {
  const data = { headline: "</script><script>alert(1)</script>" };
  const json = toInlineJson(data);

  assert.doesNotMatch(json, /</);
  assert.deepEqual(JSON.parse(json), data);
});
