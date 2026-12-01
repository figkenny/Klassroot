import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { publishGroupUpdate } from "../../helpers/groups";
import { GROUP_MAX_MEMBERS } from "../../helpers/groupTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./join_POST.schema";

// Someone opens a group link and joins as a regular member.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (actor.role === "admin") throw new HttpError(403, "Admin accounts can't join groups.");
    const g = await db.selectFrom("chatGroups").select(["id"]).where("inviteCode", "=", input.code).executeTakeFirst();
    if (!g) throw new HttpError(404, "This group link is no longer valid.");

    const mine = await db.selectFrom("chatGroupMembers").select("userId").where("groupId", "=", g.id).where("userId", "=", actor.id).executeTakeFirst();
    if (mine) return { groupId: g.id, alreadyMember: true } satisfies OutputType;

    const count = await db.selectFrom("chatGroupMembers").select((eb) => eb.fn.countAll<string>().as("n")).where("groupId", "=", g.id).executeTakeFirstOrThrow();
    if (Number(count.n) >= GROUP_MAX_MEMBERS) throw new HttpError(409, `This group is full (${GROUP_MAX_MEMBERS} members).`);

    await db.insertInto("chatGroupMembers").values({ groupId: g.id, userId: actor.id, role: "member" }).onConflict((oc) => oc.doNothing()).execute();
    await publishGroupUpdate(g.id);
    return { groupId: g.id, alreadyMember: false } satisfies OutputType;
  });
}
