import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./owner_withdraw_status_POST.schema";

// Admin: mark a pending owner withdrawal as paid, or cancel it (a cancelled one returns to the available earnings).
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    const res = await db
      .updateTable("ownerWithdrawals")
      .set({ status: input.action === "paid" ? "paid" : "cancelled", processedAt: new Date() })
      .where("id", "=", input.id)
      .where("status", "=", "pending")
      .returning("id")
      .executeTakeFirst();
    if (!res) throw new HttpError(404, "That withdrawal is no longer waiting.");
    await logAudit(db, { actorId: actor.id, action: input.action === "paid" ? "owner_withdrawal_paid" : "owner_withdrawal_cancelled", targetType: "owner_withdrawal", targetId: input.id });
    return { ok: true } satisfies OutputType;
  });
}
