import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./avatar_remove_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    await db.updateTable("users").set({ avatarUrl: null }).where("id", "=", actor.id).execute();
    return { ok: true } satisfies OutputType;
  });
}