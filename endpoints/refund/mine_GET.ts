import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./mine_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("refundRequests")
      .select(["id", "kind", "title", "amountKobo", "reason", "status", "adminNote", "createdAt"])
      .where("studentId", "=", actor.id)
      .orderBy("id", "desc")
      .limit(30)
      .execute();
    return { items: rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() })) } satisfies OutputType;
  });
}