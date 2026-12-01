import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { canonicalSubject } from "../../helpers/classSubjects";
import { requireApprovedTutor } from "../../helpers/tutorAccess";
import { schema, type OutputType } from "./create_POST.schema";

// Only admin-approved tutors can open a paid classroom.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "worker", schema }, async (actor, input) => {
    await requireApprovedTutor(actor.id);
    // secondary classes must use the official subject list; higher-institution classes use a course code like "MAT 101"
    let subject: string;
    if (input.level === "higher") {
      subject = input.subject.replace(/\s+/g, " ");
      if (subject.length < 3 || !/[A-Za-z]/.test(subject) || !/\d/.test(subject)) {
        throw new HttpError(400, "Enter the course code and title, e.g. MAT 101: Elementary Mathematics I");
      }
    } else {
      const known = canonicalSubject(input.subject);
      if (!known) throw new HttpError(400, "Choose a senior secondary school subject from the list");
      subject = known;
    }
    // no start time = an open class that is always available (stored with length 0)
    const scheduled = !!input.startsAt;
    const startsAt = scheduled ? new Date(input.startsAt as string) : new Date();
    if (scheduled && !(startsAt.getTime() > Date.now() + 10 * 60 * 1000)) {
      throw new HttpError(400, "The class must start at least 10 minutes from now.");
    }
    if (scheduled && !input.durationMinutes) throw new HttpError(400, "Enter how many minutes the class lasts, or leave the start time empty.");
    const open = await db
      .selectFrom("classrooms")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("tutorId", "=", actor.id)
      .where("status", "=", "published")
      .where("startsAt", ">", new Date())
      .executeTakeFirstOrThrow();
    if (Number(open.n) >= 20) throw new HttpError(429, "You already have 20 upcoming classes. Close one first.");

    const row = await db
      .insertInto("classrooms")
      .values({
        tutorId: actor.id,
        title: input.title,
        description: input.description,
        subject,
        priceKobo: input.priceKobo,
        capacity: input.capacity,
        startsAt,
        durationMinutes: scheduled ? (input.durationMinutes as number) : 0,
        joinLink: input.joinLink || null,
        enrollUntil: input.enrollUntil ? new Date(input.enrollUntil) : null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { id: row.id } satisfies OutputType;
  });
}