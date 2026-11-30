import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { requireAdmin } from "../../helpers/groups";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./link_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    await requireAdmin(input.groupId, actor.id);
    const group = await db.selectFrom("chatGroups").select(["id", "inviteCode"]).where("id", "=", input.groupId).executeTakeFirst();
    if (!group) throw new HttpError(404, "That group was not found");

    if (input.action === "disable") {
      await db.updateTable("chatGroups").set({ inviteCode: null }).where("id", "=", group.id).execute();
      return { code: null } satisfies OutputType;
    }
    // "create" keeps the link people already have; "reset" replaces it (the old link stops working)
    if (input.action === "create" && group.inviteCode) return { code: group.inviteCode } satisfies OutputType;
    const code = crypto.randomUUID().replace(/-/g, "").slice(0, 14);
    await db.updateTable("chatGroups").set({ inviteCode: code }).where("id", "=", group.id).execute();
    return { code } satisfies OutputType;
  });
}
