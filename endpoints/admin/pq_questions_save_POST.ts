import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { checkBankQuestion } from "../../helpers/pastQuestions";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./pq_questions_save_POST.schema";

// Adds questions to the bank, or changes one. Every question is checked first; nothing is saved if one is bad.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    input.questions.forEach((q, i) => {
      const problem = checkBankQuestion(q);
      if (problem) throw new HttpError(400, `Question ${i + 1}: ${problem}`);
    });
    const common = { body: input.body, subject: input.subject, year: input.year, topic: input.topic, school: input.school, status: input.status };

    if (input.id !== undefined) {
      if (input.questions.length !== 1) throw new HttpError(400, "Changing a question takes exactly one question.");
      const q = input.questions[0];
      const r = await db
        .updateTable("pqQuestions")
        .set({ ...common, question: q.question, options: JSON.stringify(q.options), correctIndex: q.correctIndex, explanation: q.explanation })
        .where("id", "=", input.id)
        .executeTakeFirst();
      if (Number(r.numUpdatedRows) === 0) throw new HttpError(404, "Question not found");
      return { saved: 1 } satisfies OutputType;
    }

    await db
      .insertInto("pqQuestions")
      .values(
        input.questions.map((q) => ({
          ...common,
          question: q.question,
          options: JSON.stringify(q.options),
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          createdBy: actor.id,
        }))
      )
      .execute();
    await logAudit(db, { actorId: actor.id, action: "pq_questions_added", targetType: "pq_bank", targetId: `${input.body}/${input.subject}`, detail: `${input.questions.length} questions (${input.status})` });
    return { saved: input.questions.length } satisfies OutputType;
  });
}
