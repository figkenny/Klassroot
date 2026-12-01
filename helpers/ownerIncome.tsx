import { sql } from "kysely";
import { db } from "./db";
import { getKoboPerUsd } from "./offerwallSettings";
import { cachedStat } from "./cachedStat";

// Backend only. What Klassroot (the owner) earns, worked out from the real payment records (read only).
//   class        the service fee kept from each class enrolment
//   course       the share of each course purchase kept (all of it for courses the admin made)
//   exam / certificate   the same, for exam and certificate fees (the amount the student actually paid)
//   quiz         the 40% admin share of a finished Quiz Arena competition
//   offerwall    the margin on a completed offer: what the provider paid minus the reward given to the member (estimated at today's rate)
//   invite / tutor_recruit   commissions paid to members, shown as negative amounts (they come out of Klassroot's share)
//   task         the old task fees (the task service has ended). Tasks the admin posted are listed but NOT counted, because the admin funded the workers.
// Refunded enrolments are deleted when they are refunded, so they no longer appear here and their fee is no longer counted.
export const SOURCES = ["class", "course", "exam", "certificate", "quiz", "offerwall", "task", "invite", "tutor_fee", "voucher_fee", "withdrawal_fee", "cashout_fee", "pq_subscription", "tutor_recruit", "job"] as const;
export type IncomeSource = (typeof SOURCES)[number];

export type IncomeRow = {
  source: IncomeSource;
  label: string;
  from_name: string;
  from_id: number | null;
  to_name: string | null;
  gross: number;
  share: number;
  at: Date | null;
  counted: boolean;
  note: string;
};

export const incomeRowsSql = (koboPerUsd: number) => sql`
  SELECT 'class'::text AS source, c.title::text AS label, s.display_name::text AS from_name, s.id AS from_id, t.display_name::text AS to_name,
         e.price_kobo::int AS gross, (e.price_kobo - e.tutor_kobo)::int AS share, e.created_at AS at, true AS counted, ''::text AS note
  FROM classroom_enrollments e
  JOIN classrooms c ON c.id = e.classroom_id
  JOIN users s ON s.id = e.student_id
  JOIN users t ON t.id = c.tutor_id
  WHERE e.price_kobo > 0
  UNION ALL
  SELECT 'course', co.title, s.display_name, s.id, cr.display_name,
         ce.price_kobo, (ce.price_kobo - ce.creator_kobo), ce.created_at, true,
         CASE WHEN cr.role = 'admin' THEN 'Your own course: you keep the whole price' ELSE '' END
  FROM course_enrollments ce
  JOIN courses co ON co.id = ce.course_id
  JOIN users s ON s.id = ce.student_id
  JOIN users cr ON cr.id = co.creator_id
  WHERE ce.price_kobo > 0
  UNION ALL
  SELECT 'exam', co.title, s.display_name, s.id, cr.display_name,
         COALESCE(l.gross, co.exam_fee_kobo), COALESCE(l.gross, co.exam_fee_kobo) - ce.exam_creator_kobo, l.at, true, ''
  FROM course_enrollments ce
  JOIN courses co ON co.id = ce.course_id
  JOIN users s ON s.id = ce.student_id
  JOIN users cr ON cr.id = co.creator_id
  LEFT JOIN LATERAL (
    SELECT (-le.amount_kobo)::int AS gross, le.created_at AS at FROM ledger_entries le
    WHERE le.user_id = ce.student_id AND le.kind = 'course_payment' AND le.note = left('Exam fee: ' || co.title, 120)
    ORDER BY le.id DESC LIMIT 1
  ) l ON true
  WHERE ce.exam_paid
  UNION ALL
  SELECT 'certificate', co.title, s.display_name, s.id, cr.display_name,
         COALESCE(l.gross, co.certificate_fee_kobo), COALESCE(l.gross, co.certificate_fee_kobo) - ce.cert_creator_kobo, l.at, true, ''
  FROM course_enrollments ce
  JOIN courses co ON co.id = ce.course_id
  JOIN users s ON s.id = ce.student_id
  JOIN users cr ON cr.id = co.creator_id
  LEFT JOIN LATERAL (
    SELECT (-le.amount_kobo)::int AS gross, le.created_at AS at FROM ledger_entries le
    WHERE le.user_id = ce.student_id AND le.kind = 'course_payment' AND le.note = left('Certificate: ' || co.title, 120)
    ORDER BY le.id DESC LIMIT 1
  ) l ON true
  WHERE ce.certificate_paid
  UNION ALL
  SELECT 'quiz', q.title, 'All participants', NULL::int, 'Prize winners',
         q.total_collected_kobo, q.admin_share_kobo, q.completed_at, true,
         CASE WHEN q.sponsored THEN 'The 25 percent admin share of the sponsor fund (sponsor: ' || COALESCE(q.sponsor_name, '') || ')' ELSE 'The 40 percent admin share of the entry fees' END
  FROM quiz_competitions q
  WHERE q.stage = 'completed' AND q.admin_share_kobo > 0
  UNION ALL
  SELECT 'offerwall', COALESCE(cv.offer_name, cv.provider), cv.provider, NULL::int, u.display_name,
         floor(cv.usd_micro::numeric * ${koboPerUsd} / 1000000)::int,
         floor(cv.usd_micro::numeric * ${koboPerUsd} / 1000000)::int - cv.user_reward_kobo,
         cv.created_at, true, 'Estimated at the current dollar rate. The provider pays you later.'
  FROM conversions cv
  LEFT JOIN users u ON u.id = cv.user_id
  WHERE cv.status = 'credited' AND ${koboPerUsd} > 0
  UNION ALL
  SELECT 'task', t.title, COALESCE(emp.display_name, 'You (admin-posted task)'), emp.id, w.display_name,
         (s.worker_kobo + s.fee_kobo), s.fee_kobo, COALESCE(s.reviewed_at, s.created_at), (t.employer_id IS NOT NULL),
         CASE WHEN t.employer_id IS NULL THEN 'Posted by you, so this fee came from your own funds. Not counted.' ELSE 'Old task service (ended)' END
  FROM submissions s
  JOIN tasks t ON t.id = s.task_id
  JOIN users w ON w.id = s.worker_id
  LEFT JOIN users emp ON emp.id = t.employer_id
  WHERE s.status = 'approved'
  UNION ALL
  SELECT 'invite', ic.title, inv.display_name, ic.invitee_id, inviter.display_name,
         ic.paid_kobo, -ic.commission_kobo, ic.created_at, true,
         'Invite commission paid to the member who invited them'
  FROM invite_commissions ic
  JOIN users inv ON inv.id = ic.invitee_id
  JOIN users inviter ON inviter.id = ic.inviter_id
  WHERE ic.status = 'paid'
  UNION ALL
  SELECT 'tutor_fee', 'Tutor platform fee', u.display_name, u.id, NULL::text,
         ta.fee_kobo, ta.fee_kobo, ta.fee_paid_at, true,
         'One-time fee paid before a tutor can create courses and paid classes'
  FROM tutor_applications ta
  JOIN users u ON u.id = ta.user_id
  WHERE ta.fee_paid_at IS NOT NULL AND ta.fee_kobo > 0
  UNION ALL
  SELECT 'voucher_fee', 'Gift voucher fee', u.display_name, u.id, NULL::text,
         (gv.amount_kobo + gv.fee_kobo), gv.fee_kobo, gv.created_at, true,
         'Gifting fee charged on top of the voucher value'
  FROM gift_vouchers gv
  JOIN users u ON u.id = gv.purchaser_id
  WHERE gv.fee_kobo > 0
  UNION ALL
  SELECT 'withdrawal_fee', 'Withdrawal fee', u.display_name, u.id, NULL::text,
         w.amount_kobo, w.fee_kobo, w.processed_at, true,
         'Fee kept from a withdrawal once it is paid'
  FROM withdrawals w
  JOIN users u ON u.id = w.user_id
  WHERE w.status = 'paid' AND w.fee_kobo > 0
  UNION ALL
  SELECT 'cashout_fee', 'Gift money cash-out fee', u.display_name, u.id, NULL::text,
         vc.amount_kobo, vc.fee_kobo, vc.created_at, true,
         'Share of gift voucher money given up to make the rest withdrawable'
  FROM voucher_cashouts vc
  JOIN users u ON u.id = vc.user_id
  UNION ALL
  SELECT 'pq_subscription', 'Past Questions ' || ps.months || '-month plan', u.display_name, u.id, NULL::text,
         ps.price_kobo, ps.price_kobo, ps.created_at, true,
         'Past Questions and Mock Exams subscription'
  FROM pq_subscriptions ps
  JOIN users u ON u.id = ps.user_id
  UNION ALL
  SELECT 'job', j.title, p.display_name, p.id, w.display_name,
         j.price_kobo, j.fee_kobo, j.paid_at, true,
         'Service fee kept from a paid job'
  FROM jobs j
  JOIN users p ON p.id = j.poster_id
  JOIN users w ON w.id = j.worker_id
  WHERE j.status = 'paid' AND j.fee_kobo > 0
  UNION ALL
  SELECT 'tutor_recruit', rc.title, t.display_name, rc.tutor_id, r.display_name,
         rc.earned_kobo, CASE WHEN rc.source = 'fee' THEN -rc.commission_kobo ELSE 0 END, rc.created_at, true,
         CASE WHEN rc.source = 'fee'
              THEN 'Commission paid to the member who invited this tutor. It comes out of your fee, not the tutor''s.'
              ELSE 'Commission paid to the member who invited this tutor. It is taken from the tutor''s earning, so your income is not reduced.' END
  FROM tutor_recruit_commissions rc
  JOIN users t ON t.id = rc.tutor_id
  JOIN users r ON r.id = rc.recruiter_id
  WHERE rc.status = 'paid'
`;

// All income that counts, ever (the number on the admin dashboard card).
// Worked out over every payment ever made, so it is kept for 60 seconds instead of being recomputed on each request.
export async function getTotalIncomeKobo(): Promise<number> {
  return cachedStat("total_income", 60_000, getFreshIncomeKobo);
}

// The same total, worked out right now (not kept for 60 seconds). Used before money is set aside for the owner.
export async function getFreshIncomeKobo(): Promise<number> {
  const rate = await getKoboPerUsd();
  const r = await sql<{ total: number }>`WITH rows AS (${incomeRowsSql(rate)}) SELECT coalesce(sum(share) FILTER (WHERE counted), 0)::int AS total FROM rows`.execute(db);
  return r.rows[0]?.total ?? 0;
}