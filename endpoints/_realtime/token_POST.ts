import { createToken } from "@floot/realtime";
import superjson from "superjson";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { NotAuthenticatedError } from "../../helpers/getSetServerSession";
import { channels } from "../../helpers/realtimeChannels";

const json = (data: unknown, status = 200) =>
  new Response(superjson.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// Each logged-in user gets:
//  - their own private inbox ("user:<id>") for messages, calls and notifications, and
//  - one channel per classroom they teach or have joined ("classroom:<id>") so the class discussion
//    board updates instantly. Nobody is ever granted a classroom they don't belong to.
export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const userId = String(user.id);

    const [teaching, joined] = await Promise.all([
      db.selectFrom("classrooms").select("id").where("tutorId", "=", user.id).orderBy("id", "desc").limit(100).execute(),
      db
        .selectFrom("classroomEnrollments")
        .select("classroomId")
        .where("studentId", "=", user.id)
        .orderBy("id", "desc")
        .limit(100)
        .execute(),
    ]);
    const classIds = Array.from(new Set([...teaching.map((t) => t.id), ...joined.map((j) => j.classroomId)]));

    const result = await createToken({
      userId,
      channels: [
        channels.user(userId),
        // everyone announces they are online and can see who else is (used for the green dot in chat)
        channels.presenceIn("online"),
        channels.presenceOf("online"),
        ...classIds.map((id) => channels.classroom(id)),
        // live headcount: members of a class announce themselves and watch the count (batched, about every 30s).
        // Only people already in the class get these, and the count channel is the only thing shown to students.
        ...classIds.slice(0, 40).flatMap((id) => [channels.presenceIn(id), channels.presenceOf(id)]),
      ],
      ttlSeconds: 3600,
    });
    if (!result.ok) {
      return json({ error: result.error.message }, 500);
    }
    return json({ token: result.token, wssEndpoint: result.wssEndpoint, userId });
  } catch (e) {
    if (e instanceof NotAuthenticatedError) return json({ error: "Please log in" }, 401);
    console.error(e);
    return json({ error: "Could not start realtime" }, 500);
  }
}
