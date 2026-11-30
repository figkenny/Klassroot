import { db } from "../../helpers/db";
import { recordTouch } from "../../helpers/inviteCommission";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./touch_POST.schema";

// A signed-in person opened an invite link. This is what lets their later payment be matched to the inviter.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    const r = await recordTouch(db, actor.id, { code: input.code, kind: input.kind, targetId: input.id });
    return { recorded: r.recorded, reason: "reason" in r ? r.reason : undefined, title: "title" in r ? r.title : undefined } satisfies OutputType;
  });
}