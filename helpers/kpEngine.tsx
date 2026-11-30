import { sql, type Kysely, type Transaction } from "kysely";
import { db } from "./db";
import type { DB } from "./schema";
import {
  KP_CREDIBILITY_SHARE_PERCENT,
  KP_DEFAULT_DAILY_POOL,
  KP_SUPPLY_CAP,
  NGN_PER_USD,
  addDays,
  allocate,
  clampToCap,
  dailyPool,
  expiryOf,
  lagosDay,
  seasonOf,
  splitPool,
} from "./kpRules";

// Backend only. Klassroot Points: the daily Proof of Learning share-out, lock bonus and season expiry.
// Nothing runs on a timer: finished days are settled the first time anyone opens the points screen (safe to repeat).

type Conn = Kysely<DB> | Transaction<DB>;
const DAY_MS = 24 * 3600_000;
const SETTINGS = { launch: "kp_launch_day", pool: "kp_daily_pool" };

export async function getKpSettings(): Promise<{ launchDay: string; basePool: number }> {
  const rows = await db.selectFrom("appSettings").select(["key", "value"]).where("key", "in", [SETTINGS.launch, SETTINGS.pool]).execute();
  let launch = rows.find((r) => r.key === SETTINGS.launch)?.value;
  if (!launch) {
    launch = lagosDay();
    await db
      .insertInto("appSettings")
      .values({ key: SETTINGS.launch, value: launch })
      .onConflict((oc) => oc.column("key").doNothing())
      .execute();
    const again = await db.selectFrom("appSettings").select("value").where("key", "=", SETTINGS.launch).executeTakeFirst();
    launch = again?.value ?? launch;
  }
  const base = Number(rows.find((r) => r.key === SETTINGS.pool)?.value);
  return { launchDay: launch, basePool: Number.isFinite(base) && base >= 0 ? Math.floor(base) : KP_DEFAULT_DAILY_POOL };
}

// Naira per US dollar used to display points in dollars (admin-editable; display only)
export async function getKpRate(): Promise<number> {
  const r = await db.selectFrom("appSettings").select("value").where("key", "=", "kp_ngn_per_usd").executeTakeFirst();
  const v = Number(r?.value);
  return Number.isFinite(v) && v > 0 ? v : NGN_PER_USD;
}

export async function setKpRate(rate: number): Promise<void> {
  await db
    .insertInto("appSettings")
    .values({ key: "kp_ngn_per_usd", value: String(rate) })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(rate) }))
    .execute();
}

export async function setKpDailyPool(pool: number): Promise<void> {
  await db
    .insertInto("appSettings")
    .values({ key: SETTINGS.pool, value: String(Math.floor(pool)) })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(Math.floor(pool)) }))
    .execute();
}

export async function kpBalances(conn: Conn, userId: number): Promise<{ balance: number; locked: number; available: number }> {
  const b = await sql<{ v: string }>`select coalesce(sum(amount),0)::text as v from kp_ledger where user_id = ${userId}`.execute(conn);
  const l = await sql<{ v: string }>`select coalesce(sum(amount),0)::text as v from kp_locks where user_id = ${userId} and unlock_at > now()`.execute(conn);
  const balance = Number(b.rows[0]?.v ?? 0);
  const locked = Number(l.rows[0]?.v ?? 0);
  return { balance, locked, available: Math.max(0, balance - locked) };
}

// Chatting earns credibility: one point per real message (at least 3 characters), up to 20 a day across private chats and groups.
// A private message only counts once the other person has written back at some point, and a group message only counts when
// someone else in the group also wrote that day, so talking to yourself or to a silent account earns nothing.
// These points always go to credibility, never to spendable points (see freeScoresForDay).
const chatPoints = (start: Date, end: Date) => sql`
  select c.user_id, least(sum(c.pts), 20) as pts from (
    select m.sender_id as user_id, count(*) as pts
      from messages m
      where m.created_at >= ${start} and m.created_at < ${end} and m.deleted_at is null and char_length(btrim(m.body)) >= 3
        and exists (select 1 from messages r where r.sender_id = m.recipient_id and r.recipient_id = m.sender_id and r.deleted_at is null)
      group by m.sender_id
    union all
    select g.sender_id, count(*)
      from group_messages g
      where g.created_at >= ${start} and g.created_at < ${end} and g.deleted_at is null and char_length(btrim(g.body)) >= 3
        and exists (select 1 from group_messages o where o.group_id = g.group_id and o.sender_id <> g.sender_id and o.deleted_at is null
                    and o.created_at >= ${start} and o.created_at < ${end})
      group by g.sender_id
  ) c group by c.user_id`;

// What each member did on one Lagos day, as a score (learning, quizzes, exams, past questions, class posts), with caps per kind.
export async function scoresForDay(day: string): Promise<Map<number, number>> {
  const start = new Date(`${day}T00:00:00+01:00`);
  const end = new Date(start.getTime() + DAY_MS);
  const r = await sql<{ userId: number; pts: string }>`
    select s.user_id as "userId", sum(s.pts)::text as pts from (
      select e.student_id as user_id, least(count(*) * 5, 50) as pts
        from lesson_progress lp join course_enrollments e on e.id = lp.enrollment_id
        where lp.completed_at >= ${start} and lp.completed_at < ${end} group by e.student_id
      union all
      select e.student_id, least(sum(floor(a.score * 10.0 / a.total)), 50)
        from lesson_quiz_attempts a join course_enrollments e on e.id = a.enrollment_id
        where a.submitted_at >= ${start} and a.submitted_at < ${end} and a.total > 0 group by e.student_id
      union all
      select student_id, least(sum(floor(score * 10.0 / total)), 50)
        from classroom_attempts
        where submitted_at >= ${start} and submitted_at < ${end} and total > 0 and score is not null group by student_id
      union all
      select e.student_id, least(count(*) * 30, 60)
        from exam_attempts x join course_enrollments e on e.id = x.enrollment_id
        where x.passed = true and x.submitted_at >= ${start} and x.submitted_at < ${end} group by e.student_id
      union all
      select author_id, least(count(*) * 5, 15)
        from classroom_posts where created_at >= ${start} and created_at < ${end} group by author_id
      union all
      select user_id, least(sum(floor(correct * 10.0 / total)), 50)
        from pq_attempts
        where submitted_at >= ${start} and submitted_at < ${end} and total > 0 and correct is not null group by user_id
      union all
      ${chatPoints(start, end)}
    ) s join users u on u.id = s.user_id and u.role <> 'admin'
    group by s.user_id having sum(s.pts) > 0`.execute(db);
  return new Map(r.rows.map((x) => [x.userId, Number(x.pts)]));
}

// The part of each member's day score that came from FREE courses and classes (same kinds and caps as scoresForDay).
export async function freeScoresForDay(day: string): Promise<Map<number, number>> {
  const start = new Date(`${day}T00:00:00+01:00`);
  const end = new Date(start.getTime() + DAY_MS);
  const r = await sql<{ userId: number; pts: string }>`
    select s.user_id as "userId", sum(s.pts)::text as pts from (
      select e.student_id as user_id, least(count(*) * 5, 50) as pts
        from lesson_progress lp join course_enrollments e on e.id = lp.enrollment_id
        where e.price_kobo = 0 and lp.completed_at >= ${start} and lp.completed_at < ${end} group by e.student_id
      union all
      select e.student_id, least(sum(floor(a.score * 10.0 / a.total)), 50)
        from lesson_quiz_attempts a join course_enrollments e on e.id = a.enrollment_id
        where e.price_kobo = 0 and a.submitted_at >= ${start} and a.submitted_at < ${end} and a.total > 0 group by e.student_id
      union all
      select e.student_id, least(count(*) * 30, 60)
        from exam_attempts x join course_enrollments e on e.id = x.enrollment_id
        where e.price_kobo = 0 and x.passed = true and x.submitted_at >= ${start} and x.submitted_at < ${end} group by e.student_id
      union all
      select a.student_id, least(sum(floor(a.score * 10.0 / a.total)), 50)
        from classroom_attempts a
        join classroom_assessments ca on ca.id = a.assessment_id
        join classroom_posts p on p.id = ca.post_id
        join classroom_enrollments ce on ce.classroom_id = p.classroom_id and ce.student_id = a.student_id
        where ce.price_kobo = 0 and a.submitted_at >= ${start} and a.submitted_at < ${end} and a.total > 0 and a.score is not null group by a.student_id
      union all
      select p.author_id, least(count(*) * 5, 15)
        from classroom_posts p join classroom_enrollments ce on ce.classroom_id = p.classroom_id and ce.student_id = p.author_id
        where ce.price_kobo = 0 and p.created_at >= ${start} and p.created_at < ${end} group by p.author_id
      union all
      ${chatPoints(start, end)}
    ) s group by s.user_id having sum(s.pts) > 0`.execute(db);
  return new Map(r.rows.map((x) => [x.userId, Number(x.pts)]));
}

// Was there a paid sale (class, paid course or paid job) on this Lagos day?
export async function hadPaidSale(conn: Conn, day: string): Promise<boolean> {
  const start = new Date(`${day}T00:00:00+01:00`);
  const end = new Date(start.getTime() + DAY_MS);
  const r = await sql<{ sold: boolean }>`
    select (
      exists (select 1 from classroom_enrollments where price_kobo > 0 and created_at >= ${start} and created_at < ${end})
      or exists (select 1 from course_enrollments where price_kobo > 0 and created_at >= ${start} and created_at < ${end})
      or exists (select 1 from jobs where paid_at >= ${start} and paid_at < ${end})
    ) as sold`.execute(conn);
  return r.rows[0]?.sold === true;
}

export async function credibilityOf(conn: Conn, userId: number): Promise<number> {
  const r = await sql<{ v: string }>`select coalesce(sum(points),0)::text as v from kp_credibility where user_id = ${userId}`.execute(conn);
  return Number(r.rows[0]?.v ?? 0);
}

async function settleDay(day: string, launchDay: string, basePool: number): Promise<void> {
  const { season, isFirstDay } = seasonOf(day, launchDay);
  const start = new Date(`${day}T00:00:00+01:00`);
  const end = new Date(start.getTime() + DAY_MS);

  await db.transaction().execute(async (trx) => {
    const claimed = await sql`insert into kp_days (day, season, pool) values (${day}, ${season}, 0) on conflict (day) do nothing returning day`.execute(trx);
    if (claimed.rows.length === 0) return; // already settled

    // new season: a tenth of everyone's unlocked points expires and goes back into the pool
    let expired = 0;
    if (isFirstDay && season > 0) {
      const holders = await sql<{ userId: number; bal: string; locked: string }>`
        select l.user_id as "userId", sum(l.amount)::text as bal,
          coalesce((select sum(k.amount) from kp_locks k where k.user_id = l.user_id and k.unlock_at > now()), 0)::text as locked
        from kp_ledger l group by l.user_id having sum(l.amount) > 0`.execute(trx);
      const rows = holders.rows
        .map((h) => ({ userId: h.userId, amount: expiryOf(Number(h.bal) - Number(h.locked)) }))
        .filter((x) => x.amount > 0)
        .map((x) => ({ userId: x.userId, kind: "expire", amount: -x.amount, note: `Season ${season + 1} began: unused points expired`, day, season }));
      if (rows.length) await trx.insertInto("kpLedger").values(rows).execute();
      expired = rows.reduce((a, r) => a - r.amount, 0);
    }

    // A day with no paid sale gives nobody spendable points: the day's share-out becomes credibility instead
    if (!(await hadPaidSale(trx, day))) {
      const scoresNoSale = await scoresForDay(day);
      const credit = allocate(splitPool(dailyPool(season, basePool)).activity, scoresNoSale);
      const credRows = [...credit].map(([userId, points]) => ({ userId, day, points }));
      if (credRows.length) await trx.insertInto("kpCredibility").values(credRows).onConflict((oc) => oc.columns(["userId", "day"]).doNothing()).execute();
      await sql`update kp_days set pool = ${expired}, issued = 0, expired = ${expired}, participants = ${credRows.length}, no_sale = true where day = ${day}`.execute(trx);
      return;
    }

    // never issue more than the cap (points recycled from expiry are not new supply)
    const emitted = await sql<{ v: string }>`select coalesce(sum(pool - expired),0)::text as v from kp_days`.execute(trx);
    const fresh = clampToCap(dailyPool(season, basePool), Number(emitted.rows[0]?.v ?? 0));
    const pool = fresh + expired;
    const { activity, lock } = splitPool(pool);

    const scores = await scoresForDay(day);
    const shares = allocate(activity, scores);

    const locks = await sql<{ userId: number; w: string }>`
      select user_id as "userId", sum(amount * case period_days when 1 then 1 when 7 then 2 when 30 then 4 when 90 then 8 else 0 end)::text as w
      from kp_locks where locked_at <= ${start} and unlock_at >= ${end} group by user_id`.execute(trx);
    const bonus = allocate(lock, new Map(locks.rows.map((x) => [x.userId, Number(x.w)])));

    // on sale days, 40% of each member's activity share goes to credibility instead of spendable points
    const credRows: { userId: number; day: string; points: number }[] = [];
    const spendable = new Map<number, number>();
    // points earned from free courses and classes go wholly to credibility
    const free = await freeScoresForDay(day);
    for (const [userId, amount] of shares) {
      const total = scores.get(userId) ?? 0;
      const freeAmt = total > 0 ? Math.floor(amount * Math.min(1, (free.get(userId) ?? 0) / total)) : 0;
      const cred = freeAmt + Math.floor(((amount - freeAmt) * KP_CREDIBILITY_SHARE_PERCENT) / 100);
      if (cred > 0) credRows.push({ userId, day, points: cred });
      if (amount - cred > 0) spendable.set(userId, amount - cred);
    }
    if (credRows.length) await trx.insertInto("kpCredibility").values(credRows).onConflict((oc) => oc.columns(["userId", "day"]).doNothing()).execute();

    const entries = [
      ...[...spendable].map(([userId, amount]) => ({ userId, kind: "earn", amount, note: "Proof of Learning", day, season })),
      ...[...bonus].map(([userId, amount]) => ({ userId, kind: "lock_bonus", amount, note: "Lock bonus", day, season })),
    ];
    if (entries.length) await trx.insertInto("kpLedger").values(entries).execute();
    const issued = entries.reduce((a, e) => a + e.amount, 0);
    await sql`update kp_days set pool = ${pool}, issued = ${issued}, expired = ${expired}, participants = ${new Set(entries.map((e) => e.userId)).size} where day = ${day}`.execute(trx);
  });
}

// Settle every finished day that has not been settled yet (at most 15 per call; the rest on the next call).
export async function settleKpDays(): Promise<void> {
  const { launchDay, basePool } = await getKpSettings();
  const yesterday = addDays(lagosDay(), -1);
  const done = await sql<{ day: string }>`select to_char(day, 'YYYY-MM-DD') as day from kp_days where day >= ${launchDay}`.execute(db);
  const have = new Set(done.rows.map((r) => r.day));
  let n = 0;
  for (let d = launchDay; d <= yesterday && n < 15; d = addDays(d, 1)) {
    if (have.has(d)) continue;
    await settleDay(d, launchDay, basePool);
    n++;
  }
}

export const KP_CAP = KP_SUPPLY_CAP;
