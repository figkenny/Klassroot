import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./questions_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    
    const instructions =
      SYSTEM_BASE +
      ` Create exactly ${input.count} multiple-choice questions based on this material. ` +
      `Difficulty: ${input.difficulty}. ` +
      `Each question must have 4 options and 1 correct answer. ` +
      `Keep the questions and options brief to ensure fast generation. ` +
      'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0}]}';
      
    const base = `Material:\n"""${input.material}"""\n\nAvoid these questions: ${JSON.stringify(input.avoid || [])}`;

    const { text } = await runAi({ 
      actor, 
      kind: "exam_questions", 
      effort: "low", 
      maxOutputTokens: 2500, // Reduced from 4000+
      instructions, 
      input: base 
    });
    
    const raw = extractJson(text) as { questions?: any[] } | null;
    
    if (!raw || !Array.isArray(raw.questions)) {
      throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    }
    
    // Return the questions, ensuring they match the schema
    return { questions: raw.questions } satisfies OutputType;
  });
}
