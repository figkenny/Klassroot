import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./research_POST.schema";

// Web research for preparing lesson material. Uses the model's built-in web search and returns the sources it used.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    const { text, sources } = await runAi({
      actor,
      kind: "research",
      webSearch: true,
      effort: "low",
      maxOutputTokens: 2500,
      instructions:
        SYSTEM_BASE +
        " Search the web and answer the question for a teacher who is preparing material. Give a clear summary, then the key points " +
        "as short lines starting with '- '. Say which points you are unsure about. Keep it under 450 words.",
      input: input.query,
    });
    return { answer: text, sources } satisfies OutputType;
  });
}