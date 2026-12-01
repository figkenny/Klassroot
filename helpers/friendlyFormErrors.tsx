import { ZodError } from "zod";

// A form that is checked before it is sent used to show members the raw technical text ("code: too_small, path: ...").
// This makes every such error read as plain sentences instead: the messages written next to each field's rule.
// Imported once at start-up; it only changes how the error's text is built.
let installed = false;
export function installFriendlyFormErrors(): void {
  if (installed) return;
  installed = true;
  Object.defineProperty(ZodError.prototype, "message", {
    configurable: true,
    get(this: ZodError) {
      const seen = new Set<string>();
      for (const i of this.issues) {
        const m = (i.message || "").trim();
        if (m && !/^(required|invalid input|expected )/i.test(m)) seen.add(m);
      }
      return seen.size > 0 ? Array.from(seen).join(". ") : "Something in the form isn't filled in correctly. Please check every field.";
    },
  });
}

installFriendlyFormErrors();
