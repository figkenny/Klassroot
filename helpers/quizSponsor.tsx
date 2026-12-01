import type { Kysely } from "kysely";
import { getInfo, getUrl } from "@floot/storage";
import type { DB } from "./schema";
import { HttpError } from "./HttpError";
import { getBalanceKobo } from "./getBalanceKobo";

// Backend only. Sponsored quizzes: a sponsor funds the prizes from their wallet, students enter free, and Klassroot keeps
// 25% of the fund (the rest is paid to the winners when the final is closed). Every function runs inside the caller's
// transaction so money and records can never get out of step.
type Db = Kysely<DB>;

// Checks a logo the sponsor uploaded (it must be in their own folder and really be in storage) and returns its public URL.
export async function resolveSponsorLogo(userId: number, logoKey: string | undefined | null): Promise<string | null> {
  if (!logoKey) return null;
  if (!logoKey.startsWith(`sponsors/${userId}/`) || logoKey.includes("..")) throw new HttpError(403, "Invalid picture");
  const info = await getInfo({ visibility: "public", filename: logoKey });
  if (!info.ok || !info.exists) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
  if (info.sizeBytes > 1024 * 1024) throw new HttpError(400, "That picture is too large.");
  const res = await getUrl({ visibility: "public", filename: logoKey });
  if (!res.ok) throw new HttpError(400, "The picture didn't finish uploading. Please try again.");
  return res.url;
}

// Takes the sponsor's money out of their wallet (held until the quiz is approved, or returned if it is not).
export async function holdSponsorFund(trx: Db, sponsorId: number, amountKobo: number, title: string) {
  await trx.selectFrom("users").select("id").where("id", "=", sponsorId).forUpdate().execute();
  if ((await getBalanceKobo(trx, sponsorId)) < amountKobo) throw new HttpError(400, "Insufficient Balance, Add Funds to Your Account");
  await trx
    .insertInto("ledgerEntries")
    .values({ userId: sponsorId, kind: "quiz_entry", amountKobo: -amountKobo, note: `Sponsor fund: ${title}`.slice(0, 120) })
    .execute();
}

export async function refundSponsorFund(trx: Db, sponsorId: number, amountKobo: number, title: string) {
  await trx
    .insertInto("ledgerEntries")
    .values({ userId: sponsorId, kind: "refund", amountKobo, note: `Sponsor fund returned: ${title}`.slice(0, 120) })
    .execute();
}

// Creates the live competition. Entry is free; totalCollectedKobo holds the sponsor's fund, so the normal payout code
// pays 75% of it to the winners and records the other 25% as Klassroot's share.
export async function createSponsoredCompetition(
  trx: Db,
  p: { sponsorId: number; sponsorName: string; title: string; description: string; amountKobo: number; createdBy: number; logoUrl?: string | null }
) {
  const row = await trx
    .insertInto("quizCompetitions")
    .values({
      title: p.title,
      description: p.description,
      entryFeeKobo: 0,
      createdBy: p.createdBy,
      sponsored: true,
      sponsorId: p.sponsorId,
      sponsorName: p.sponsorName,
      sponsorLogoUrl: p.logoUrl ?? null,
      sponsorFundKobo: p.amountKobo,
      totalCollectedKobo: p.amountKobo,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}
