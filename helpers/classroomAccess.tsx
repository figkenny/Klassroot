import { db } from "./db";
import { HttpError } from "./HttpError";

// Backend only. Who may see and take part in a classroom's discussion board:
// its tutor, students who have paid to join, and admins (who can view and moderate).
export async function getClassAccess(classId: number, userId: number, role: string) {
  const cls = await db
    .selectFrom("classrooms")
    .select(["id", "tutorId", "title", "status", "subject"])
    .where("id", "=", classId)
    .executeTakeFirst();
  if (!cls) throw new HttpError(404, "Class not found");
  const isTutor = cls.tutorId === userId;
  const isAdmin = role === "admin";
  const isEnrolled =
    !isTutor &&
    !!(await db
      .selectFrom("classroomEnrollments")
      .select("id")
      .where("classroomId", "=", cls.id)
      .where("studentId", "=", userId)
      .executeTakeFirst());
  return { cls, isTutor, isAdmin, isEnrolled, canView: isTutor || isAdmin || isEnrolled, canComment: isTutor || isEnrolled };
}