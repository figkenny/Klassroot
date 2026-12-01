import { sql, type SelectQueryBuilder } from "kysely";
import { db } from "../../helpers/db";
import { accountState } from "../../helpers/accountStatus";
import { cachedStat } from "../../helpers/cachedStat";
import type { DB } from "../../helpers/schema";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./users_GET.schema";

const PAGE = 50;

// Every member of the app, newest first, with search and filters. Admin only.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin", schema }, async (_actor, input) => {
    const like = `%${input.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const applyFilters = (qb: SelectQueryBuilder<DB, "users", object>): SelectQueryBuilder<DB, "users", object> => {
      let x = qb;
      if (input.q) x = x.where(sql<boolean>`(users.display_name ilike ${like} or users.email ilike ${like})`);
      if (input.filter === "admin") x = x.where("users.role", "=", "admin");
      else if (input.filter === "worker" || input.filter === "employer") x = x.where("users.accountType", "=", input.filter).where("users.role", "<>", "admin");
      else if (input.filter === "tutor") x = x.where(sql<boolean>`exists (select 1 from tutor_applications t where t.user_id = users.id and t.status = 'approved')`);
      else if (input.filter === "agent") x = x.where(sql<boolean>`exists (select 1 from support_agents a where a.user_id = users.id)`);
      return x;
    };

    const [rows, matching, counts] = await Promise.all([
      applyFilters(db.selectFrom("users"))
        .select(["users.id", "users.displayName", "users.email", "users.role", "users.accountType", "users.avatarUrl", "users.createdAt", "users.suspendedUntil", "users.removedAt"])
        .orderBy("users.id", "desc")
        .limit(PAGE)
        .offset((input.page - 1) * PAGE)
        .execute(),
      // an unfiltered, unsearched list is counted by the shared tab counts below instead of a second full count
      input.q || input.filter !== "all"
        ? applyFilters(db.selectFrom("users")).select(sql<number>`count(*)::int`.as("n")).executeTakeFirstOrThrow()
        : Promise.resolve(null),
      // tab counts scan the whole members table, so they are shared for 60 seconds
      cachedStat("admin_user_counts", 60_000, () =>
        db
          .selectFrom("users")
          .select([
            sql<number>`count(*)::int`.as("all"),
            sql<number>`count(*) filter (where role <> 'admin' and account_type = 'worker')::int`.as("worker"),
            sql<number>`count(*) filter (where role <> 'admin' and account_type = 'employer')::int`.as("employer"),
            sql<number>`count(*) filter (where role = 'admin')::int`.as("admin"),
            sql<number>`(select count(*)::int from tutor_applications where status = 'approved')`.as("tutor"),
            sql<number>`(select count(*)::int from support_agents)`.as("agent"),
          ])
          .executeTakeFirstOrThrow()
      ),
    ]);

    const ids = rows.map((r) => r.id);
    const [balances, tutors, agents] = ids.length
      ? await Promise.all([
          db.selectFrom("ledgerEntries").select(["userId", sql<number>`coalesce(sum(amount_kobo), 0)::int`.as("bal")]).where("userId", "in", ids).groupBy("userId").execute(),
          db.selectFrom("tutorApplications").select("userId").where("userId", "in", ids).where("status", "=", "approved").execute(),
          db.selectFrom("supportAgents").select("userId").where("userId", "in", ids).execute(),
        ])
      : [[], [], []];
    const bal = new Map(balances.map((b) => [b.userId, b.bal]));
    const tutorSet = new Set(tutors.map((t) => t.userId));
    const agentSet = new Set(agents.map((a) => a.userId));

    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.displayName,
        email: r.email,
        role: r.role,
        accountType: r.accountType,
        avatarUrl: r.avatarUrl,
        joinedAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
        balanceKobo: bal.get(r.id) ?? 0,
        isTutor: tutorSet.has(r.id),
        isAgent: agentSet.has(r.id),
        state: accountState(r),
        suspendedUntil: r.suspendedUntil ? new Date(r.suspendedUntil).toISOString() : null,
      })),
      total: matching ? matching.n : counts.all,
      page: input.page,
      pageSize: PAGE,
      counts,
    } satisfies OutputType;
  });
}