import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./read_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    let q = db
      .updateTable("notifications")
      .set({ readAt: new Date() })
      .where("userId", "=", actor.id)
      .where("readAt", "is", null);
    if (!input.all) {
      if (!input.id) return { ok: true } satisfies OutputType;
      q = q.where("id", "=", input.id);
    }
    await q.execute();
    return { ok: true } satisfies OutputType;
  });
}