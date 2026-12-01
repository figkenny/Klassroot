import { publish } from "@floot/realtime";
import { db } from "../../helpers/db";
import { getClassAccess } from "../../helpers/classroomAccess";
import { HttpError } from "../../helpers/HttpError";
import { notify } from "../../helpers/notify";
import { channels } from "../../helpers/realtimeChannels";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./assessment_reset_POST.schema";

// The tutor lets one student take the exam again (their old result is removed).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const row = await db
      .selectFrom("classroomAttempts")
      .innerJoin("classroomAssessments", "classroomAssessments.id", "classroomAttempts.assessmentId")
      .innerJoin("classroomPosts", "classroomPosts.id", "classroomAssessments.postId")
      .select(["classroomAttempts.id", "classroomAttempts.studentId", "classroomPosts.classroomId", "classroomPosts.title"])
      .where("classroomAttempts.id", "=", input.attemptId)
      .executeTakeFirst();
    if (!row) throw new HttpError(404, "Result not found");
    const a = await getClassAccess(row.classroomId, actor.id, actor.role);
    if (!(a.isTutor || a.isAdmin)) throw new HttpError(403, "Only the tutor can allow a retake.");
    await db.deleteFrom("classroomAttempts").where("id", "=", row.id).execute();
    await notify(row.studentId, {
      type: "class_exam",
      title: "You can retake an exam",
      body: `${a.cls.title}: ${row.title || "exam"}`.slice(0, 120),
      link: "/dashboard",
    });
    const pushed = await publish(channels.classroom(a.cls.id), { kind: "board" });
    if (!pushed.ok) console.error("board publish failed", pushed.error);
    return { ok: true } satisfies OutputType;
  });
}
