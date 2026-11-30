import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { canCreateGroups, publishGroupUpdate } from "../../helpers/groups";
import { GROUP_MAX_PER_CREATOR } from "../../helpers/groupTypes";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./create_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const can = await canCreateGroups(actor);
    if (!can.allowed) throw new HttpError(403, "You need Gold credibility to create a group.");

    const made = await db.selectFrom("chatGroups").select(db.fn.countAll<number>().as("n")).where("createdBy", "=", actor.id).executeTakeFirst();
    if (Number(made?.n ?? 0) >= GROUP_MAX_PER_CREATOR) throw new HttpError(409, `You can create up to ${GROUP_MAX_PER_CREATOR} groups.`);

    const wanted = Array.from(new Set(input.memberIds.filter((id) => id !== actor.id)));
    const found = wanted.length ? await db.selectFrom("users").select("id").where("id", "in", wanted).execute() : [];

    const groupId = await db.transaction().execute(async (trx) => {
      const g = await trx.insertInto("chatGroups").values({ name: input.name, createdBy: actor.id }).returning("id").executeTakeFirstOrThrow();
      await trx
        .insertInto("chatGroupMembers")
        .values([
          { groupId: g.id, userId: actor.id, role: "admin", addedBy: actor.id },
          ...found.map((u) => ({ groupId: g.id, userId: u.id, role: "member", addedBy: actor.id })),
        ])
        .execute();
      return g.id;
    });
    await publishGroupUpdate(groupId);
    return { groupId } satisfies OutputType;
  });
}
