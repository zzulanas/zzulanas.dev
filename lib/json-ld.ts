// JSON for an inline <script>. "</script>" inside a string would end the tag
// early, so "<" is written as its JSON escape: same value, no markup.
export function toInlineJson(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
