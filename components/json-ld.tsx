import { toInlineJson } from "@/lib/json-ld";

// Server component that emits a JSON-LD structured-data block.
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: toInlineJson(data) }}
    />
  );
}
