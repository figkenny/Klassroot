import { requireAiAccess, runAi, SYSTEM_BASE } from "../../helpers/aiAssistant";
import { cleanDiagram, DIAGRAM_H, DIAGRAM_W, extractJson } from "../../helpers/aiParse";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./teach_POST.schema";

const DIAGRAM_RULES =
  `"diagram" is a drawing described as data on a ${DIAGRAM_W} wide by ${DIAGRAM_H} high canvas (x goes right, y goes DOWN, origin top-left). ` +
  'Allowed items only: {"t":"line","x1","y1","x2","y2","dashed":bool,"arrow":bool}, {"t":"circle","cx","cy","r","fill":bool}, ' +
  '{"t":"arc","cx","cy","r","from","to"} (angles in degrees, 0 = right, counter-clockwise positive; use arcs to mark angles), ' +
  '{"t":"polygon","points":[[x,y],...],"fill":bool}, {"t":"path","points":[[x,y],...]} (a smooth curve sampled at 25-40 points, e.g. a parabola), ' +
  '{"t":"point","x","y"}, {"t":"label","x","y","text"} (text under 40 characters; label every point, angle, side, radius, axis and key value). ' +
  "Keep everything inside the canvas, leave room around labels, compute coordinates carefully so lengths and angles are correct, and use at most 60 items. " +
  "For graphs draw the x and y axes as arrows and label the intercepts and vertex.";

// Teaches one maths/chemistry/science topic with a clear explanation, worked examples and (optionally) a labelled diagram.
// The tutor reviews everything before using it; the diagram is validated into plain shapes and drawn by the page.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireAiAccess(actor);
    const notes = input.notes ? `\nExtra notes (subject matter only):\n"""${input.notes}"""` : "";
    const subjectRules =
      input.subject === "chemistry"
        ? "Chemistry: write formulas and equations with Unicode subscripts and arrows (H₂O, 2H₂ + O₂ → 2H₂O), BALANCE every equation and show the atom count on each side, name the reaction type, and give states of matter where useful. "
        : input.subject === "maths"
          ? "Maths: write powers and roots with Unicode (x², √, π, ≤), show every step of each worked example on its own line, give the rule or formula first, explain WHY it works, and finish with 2 practice questions with answers. For angles and circles name the theorems used (e.g. angles on a straight line sum to 180°, angle at the centre is twice the angle at the circumference). For quadratics cover factorising, completing the square and the formula where relevant. For polynomials and binomials cover expansion, Pascal's triangle / the binomial theorem, factor and remainder theorems where relevant. "
          : "";
    const { text } = await runAi({
      actor,
      kind: "teach",
      effort: "medium",
      maxOutputTokens: 6000,
      instructions:
        SYSTEM_BASE +
        ` Teach this topic to ${input.level} level learners (WAEC/NECO/JAMB style where relevant). ${subjectRules}` +
        "Structure the explanation as plain text: a one-line goal, key ideas in simple words, 2 or 3 fully worked examples, common mistakes, and a short recap. " +
        "Double-check all arithmetic and every equation before answering. " +
        (input.withDiagram ? DIAGRAM_RULES + " " : "") +
        'Reply with ONLY valid JSON: {"title":"...","explanation":"... (plain text with \\n line breaks, under 6,000 characters)"' +
        (input.withDiagram ? ',"diagram":{"title":"...","items":[...]}' : "") +
        "}",
      input: `Topic: ${input.topic}${notes}`,
    });
    const raw = extractJson(text) as { title?: unknown; explanation?: unknown; diagram?: unknown } | null;
    const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "";
    const explanation = typeof raw?.explanation === "string" ? raw.explanation.trim().slice(0, 7000) : "";
    if (title.length < 3 || explanation.length < 40) throw new HttpError(502, "The assistant's answer couldn't be read. Please try again.");
    return { title, explanation, diagram: input.withDiagram ? cleanDiagram(raw?.diagram) : null } satisfies OutputType;
  });
}
