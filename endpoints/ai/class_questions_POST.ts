import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { extractJson } from "../../helpers/aiParse";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./class_questions_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    // 1. Check access
    const a = await getClassAccess(input.classId, actor.id, actor.role);
    if (!a.isTutor) throw new HttpError(403, "Only this class's tutor can use the Tutor Assistant here.");
    
    await requireAiAccess(actor);
    
    // 2. Strict prompt matching the UI fields
    const instructions =
      SYSTEM_BASE +
      ` Write exactly ${input.count} multiple-choice questions for a ${input.level} class on the topic "${input.topic}". ` +
      `Each question MUST have exactly 4 options (A, B, C, D), 1 correct answer, and a brief explanation of why it is correct. ` +
      `Keep the text concise to ensure fast generation. ` +
      'Reply with ONLY valid JSON in this exact format: ' +
      '{"questions": [{"question": "What is...?", "options": ["Option A", "Option B", "Option C", "Option D"], "correctIndex": 0, "reason": "Because...", "markingNote": "Tutor note"}]}';
      
    const base = `Topic: ${input.topic}${input.extra ? `\nExtra notes:\n"""${input.extra}"""` : ""}`;

    // 3. Call the AI with limited tokens to prevent timeout
    const { text } = await runAi({ 
      actor, 
      kind: "class_questions", 
      effort: "low", 
      maxOutputTokens: 2500, 
      instructions, 
      input: base 
    });
    
    // 4. Parse and validate
    const raw = extractJson(text) as { questions?: any[] } | null;
    
    if (!raw || !Array.isArray(raw.questions) || raw.questions.length === 0) {
      throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    }

    // Ensure the data matches the UI schema strictly
    const formattedQuestions = raw.questions.map((q: any, index: number) => {
      return {
        question: q.question || `Question ${index + 1}`,
        options: Array.isArray(q.options) && q.options.length === 4 
          ? q.options 
          : ["Option A", "Option B", "Option C", "Option D"],
        correctIndex: typeof q.correctIndex === "number" ? q.correctIndex : 0,
        reason: q.reason || "This is the correct answer.",
        markingNote: q.markingNote || ""
      };
    });
    
    return { questions: formattedQuestions } satisfies OutputType;
  });
}
