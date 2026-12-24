// Lets `node --test` load the app's own files: resolves the "@/" alias from
// tsconfig, e.g. "@/lib/data" -> "<repo>/lib/data.ts".
import { registerHooks } from "node:module";

const ROOT = new URL("../", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) {
      return next(specifier, context);
    }

    return next(new URL(`${specifier.slice(2)}.ts`, ROOT).href, context);
  },
});
