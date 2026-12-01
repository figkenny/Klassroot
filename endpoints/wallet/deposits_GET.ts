import { db } from "../../helpers/db";
import { getWithdrawableKobo } from "../../helpers/getWithdrawableKobo";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./deposits_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const [rows, w] = await Promise.all([
      db
        .selectFrom("deposits")
        .select(["id", "amountKobo", "status", "reference", "createdAt"])
        .where("userId", "=", actor.id)
        .orderBy("id", "desc")
        .limit(10)
        .execute(),
      getWithdrawableKobo(db, actor.id),
    ]);
    return {
      items: rows.map((d) => ({ ...d, createdAt: new Date(d.createdAt).toISOString() })),
      withdrawableKobo: w.withdrawableKobo,
      lockedKobo: w.lockedKobo,
    } satisfies OutputType;
  });
}