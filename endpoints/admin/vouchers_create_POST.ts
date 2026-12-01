import { randomInt } from "crypto";
import { db } from "../../helpers/db";
import { expiryFrom, makeCode, validVoucherAmount } from "../../helpers/giftVouchers";
import { HttpError } from "../../helpers/HttpError";
import { logAudit } from "../../helpers/logAudit";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./vouchers_create_POST.schema";

// Admin only. Makes a batch of vouchers to sell or hand out yourself (for schools, companies, promotions).
// Nothing is taken from anyone's wallet; the value is paid into a wallet when a code is redeemed.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (actor, input) => {
    if (!validVoucherAmount(input.amountKobo)) throw new HttpError(400, "Each voucher must be between ₦500 and ₦100,000.");
    const expiresAt = expiryFrom(new Date(), input.validMonths);
    const codes = await db.transaction().execute(async (trx) => {
      const made: string[] = [];
      for (let i = 0; i < input.count; i++) {
        let row = undefined;
        for (let attempt = 0; attempt < 6 && !row; attempt++) {
          row = await trx
            .insertInto("giftVouchers")
            .values({
              code: makeCode((n) => randomInt(n)),
              amountKobo: input.amountKobo,
              purchaserId: null,
              issuedByAdmin: true,
              batchLabel: input.label,
              message: input.message,
              expiresAt,
            })
            .onConflict((oc) => oc.column("code").doNothing())
            .returning("code")
            .executeTakeFirst();
        }
        if (!row) throw new HttpError(500, "Couldn't create the vouchers. Please try again.");
        made.push(row.code);
      }
      await logAudit(trx, {
        actorId: actor.id,
        action: "vouchers_created",
        targetType: "voucher_batch",
        targetId: input.label,
        detail: `${input.count} x ${input.amountKobo / 100} NGN`,
      });
      return made;
    });
    return { label: input.label, amountKobo: input.amountKobo, codes } satisfies OutputType;
  });
}
