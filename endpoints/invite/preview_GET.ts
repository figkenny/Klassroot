import superjson from "superjson";
import { db } from "../../helpers/db";
import { getInviteBps, loadInviteItem } from "../../helpers/inviteCommission";
import { parseReferralCode } from "../../helpers/referralCode";
import { schema, type OutputType } from "./preview_GET.schema";

// The public card shown when someone opens an invite link: what they are invited to, its price, and who invited them.
// It does not need a login. It shares only the title, price, organiser and the inviter's first name.
const reply = (data: unknown, status = 200) => new Response(superjson.stringify(data), { status });

export async function handle(request: Request) {
  try {
    const input = schema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const item = await loadInviteItem(db, input.kind, input.id);
    if (!item) return reply({ error: "This invitation is no longer available." }, 404);
    let inviterName: string | null = null;
    const inviterId = input.ref ? parseReferralCode(input.ref) : null;
    if (inviterId) {
      const u = await db.selectFrom("users").select("displayName").where("id", "=", inviterId).executeTakeFirst();
      inviterName = u ? u.displayName.split(" ")[0] : null;
    }
    const bps = await getInviteBps(db);
    return reply({ kind: input.kind, id: item.id, title: item.title, priceKobo: item.priceKobo, by: item.creatorName, open: item.open, inviterName, percent: bps / 100 } satisfies OutputType);
  } catch {
    return reply({ error: "This invitation link isn't valid." }, 400);
  }
}