import { sql } from "kysely";
import { db } from "../../helpers/db";
import { INCOME_KINDS } from "../../helpers/incomeRules";
import { MOVED_KINDS, OFFSET_KINDS, SPEND_KINDS } from "../../helpers/spendRules";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./money_users_GET.schema";

const PAGE = 20;
const list = (a: readonly string[]) => sql.join(a.map((k) => sql`${k}`));

// Admin: members with their total income and total spending (refunds netted off), biggest activity first.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const like = input.q ? `%${input.q.replace(/[%_\\]/g, "")}%` : null;
    const rows = await sql<{ id: number; display_name: string; email: string; income: string; spent: string }>`
      select u.id, u.display_name, u.email,
        coalesce(sum(l.amount_kobo) filter (where l.kind in (${list(INCOME_KINDS)})), 0)::bigint as income,
        coalesce(-sum(l.amount_kobo) filter (where l.kind in (${list(SPEND_KINDS)}) or l.kind in (${list(OFFSET_KINDS.filter((k) => k !== "withdrawal_refund"))})), 0)::bigint as spent
      from users u
      left join ledger_entries l on l.user_id = u.id and l.kind in (${list([...INCOME_KINDS, ...SPEND_KINDS, ...MOVED_KINDS, ...OFFSET_KINDS])})
      where ${like ? sql`(u.email ilike ${like} or u.display_name ilike ${like})` : sql`true`}
      group by u.id
      having count(l.id) > 0
      order by (coalesce(sum(abs(l.amount_kobo)), 0)) desc
      limit ${PAGE + 1} offset ${(input.page ?? 0) * PAGE}
    `.execute(db);
    const page = rows.rows.slice(0, PAGE);
    return {
      users: page.map((r) => ({ userId: r.id, name: r.display_name, email: r.email, incomeKobo: Number(r.income), spentKobo: Math.max(0, Number(r.spent)) })),
      hasMore: rows.rows.length > PAGE,
    } satisfies OutputType;
  });
}
