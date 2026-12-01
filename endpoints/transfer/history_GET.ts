import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { maskedName } from "../../helpers/transferRules";
import type { OutputType, TransferItem } from "./history_GET.schema";

// My latest transfers, sent and received.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const rows = await db
      .selectFrom("walletTransfers as t")
      .innerJoin("users as s", "s.id", "t.senderId")
      .innerJoin("users as r", "r.id", "t.recipientId")
      .select(["t.id", "t.senderId", "t.amountKobo", "t.note", "t.createdAt", "s.displayName as senderName", "r.displayName as recipientName"])
      .where((eb) => eb.or([eb("t.senderId", "=", actor.id), eb("t.recipientId", "=", actor.id)]))
      .orderBy("t.id", "desc")
      .limit(30)
      .execute();
    const items: TransferItem[] = rows.map((t) => {
      const sent = t.senderId === actor.id;
      return {
        id: t.id,
        direction: sent ? "sent" : "received",
        amountKobo: t.amountKobo,
        otherName: maskedName(sent ? t.recipientName : t.senderName),
        note: t.note,
        createdAt: new Date(t.createdAt).toISOString(),
      };
    });
    return { items } satisfies OutputType;
  });
}
