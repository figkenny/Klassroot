import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./refunds_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => {
    const rows = await db
      .selectFrom("refundRequests")
      .innerJoin("users", "users.id", "refundRequests.studentId")
      .select([
        "refundRequests.id",
        "refundRequests.kind",
        "refundRequests.title",
        "users.displayName as studentName",
        "refundRequests.amountKobo",
        "refundRequests.reason",
        "refundRequests.status",
        "refundRequests.adminNote",
        "refundRequests.createdAt",
      ])
      .orderBy("refundRequests.status", "desc") // pending first
      .orderBy("refundRequests.id", "desc")
      .limit(100)
      .execute();
    return { items: rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() })) } satisfies OutputType;
  });
}