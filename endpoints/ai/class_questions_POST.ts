import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./class_questions_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    // 1. Check if the user is the tutor of this class
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only this class's tutor can use the Tutor Assistant here.");
    
    // 2. Check AI limits
    await requireAiAccess(actor);
    
    // 3. Strict prompt to ensure fast generation
    const instructions =
      SYSTEM_BASE +
      ` Write exactly ${input.count} multiple-choice questions for a ${input.level} class on the topic "${input.topic}". ` +
      `Each question must have exactly 4 options and 1 correct answer. ` +
      `Keep the questions and options brief to ensure fast generation. ` +
      `Double-check all facts and equations. ` +
      'Reply with ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0}]}';
      
    const base = `Topic: ${input.topic}${input.extra ? `\nExtra notes:\n"""${input.extra}"""` : ""}`;

    // 4. Call the AI with a strict limit
    const { text } = await runAi({ 
      actor, 
      kind: "class_questions", 
      effort: "low", 
      maxOutputTokens: 2500, // Limit tokens to prevent 524 timeouts
      instructions, 
      input: base 
    });
    
    // 5. Parse the response
    const raw = extractJson(text) as { questions?: any[] } | null;
    
    if (!raw || !Array.isArray(raw.questions)) {
      throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    }
    
    return { questions: raw.questions } satisfies OutputType;
  });
}
