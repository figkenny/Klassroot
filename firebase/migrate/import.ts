// Moves the data out of the old SQL database into Firestore, and proves the money still adds up afterwards.
//
//   1. firebase/migrate/export.sh   writes one JSON file per table (needs the old database address; run on your computer)
//   2. firebase/migrate/cli.ts      reads those files, checks them, writes to Firestore (--dry-run first!)
//
// Safe to run again: every document is written under a fixed ID, so a second run overwrites with the same data.
import { C, id as docId } from "../collections";
import type { Firestore, WriteOp } from "../firestore";
import { DEPOSIT_KINDS, SPENT_KINDS, reconcileWallet, type WalletDoc } from "../money";
import type { LedgerKind } from "../../helpers/schema";

export type Row = Record<string, unknown>;
export type Tables = Partial<Record<
  "users" | "userPasswords" | "ledgerEntries" | "deposits" | "withdrawals" | "walletTransfers" | "bankAccounts" | "referrals" | "financeTeam" | "supportAgents" | "tutorApplications" | "fraudFlags" | "appSettings" | "classrooms" | "classroomEnrollments" | "courses" | "courseEnrollments" | "courseLessons" | "lessonProgress" | "certificates" | "kpLedger" | "kpLocks" | "tutorRecruitCommissions" | "giftVouchers" | "voucherCashouts" | "refundRequests" | "examAttempts" | "inviteTouches" | "inviteCommissions" | "jobs" | "jobBids" | "quizCompetitions" | "quizEntries" | "quizAttempts" | "quizQuestions" | "quizRounds" | "quizMatches" | "quizBrackets" | "quizRankings" | "pqQuestions" | "pqAttempts" | "pqSubscriptions" | "courseQuestions" | "courseOutcomes" | "lessonOutcomes" | "lessonQuizQuestions" | "courseReviews" | "classroomPosts" | "classroomAttachments" | "classroomAssessments" | "classroomQuestions" | "classroomComments" | "classroomAttempts" | "classroomPostReads" | "userProfiles" | "reviews" | "kpCredibility" | "notifications" | "newsPosts" | "services" | "tutorProfiles" | "supportTickets" | "ticketMessages" | "financeCases" | "financeCaseMessages" | "lessonQuizAttempts" | "lessonQuizAnswers" | "reviewCards" | "staffAliases" | "chatGroups" | "chatGroupMembers" | "groupMessages" | "groupMessageReactions" | "messages" | "messageReactions" | "chatReports" | "kpDays" | "ownerWithdrawals" | "invites" | "newsPictures" | "quizDraws" | "quizSponsorships",
  Row[]
>>;

const camel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const DATE_KEY = /(At|Until|Date|neededBy)$/;
// Rows from the export have snake_case names and text dates; the app expects camelCase names and real dates.
export const normalizeRow = (r: Row): Row =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), DATE_KEY.test(camel(k)) && typeof v === "string" ? new Date(v) : v]));
const rows = (t: Tables, name: keyof Tables): Row[] => (t[name] ?? []).map(normalizeRow);
const num = (v: unknown) => Number(v);
const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

export type Planned = { path: string; data: Record<string, unknown> };
export type Plan = { docs: Planned[]; counts: Record<string, number>; wallets: Map<number, WalletDoc>; problems: string[] };

export function buildPlan(tables: Tables): Plan {
  const docs: Planned[] = [];
  const counts: Record<string, number> = {};
  const problems: string[] = [];
  const add = (path: string, data: Record<string, unknown>) => {
    docs.push({ path, data });
    const seg = path.split("/");
    if (seg.length > 2) return; // subcollection documents (notifications) can't be counted with a collection-level check
    counts[seg[0]] = (counts[seg[0]] ?? 0) + 1;
  };
  const maxId = (rs: Row[]) => rs.reduce((m, r) => Math.max(m, num(r.id)), 0);

  const users = rows(tables, "users");
  const userIds = new Set(users.map((u) => num(u.id)));
  const seenEmails = new Map<string, number>();
  for (const u of users) {
    const email = String(u.email).trim().toLowerCase();
    if (seenEmails.has(email)) problems.push(`Two users share the email ${email} (ids ${seenEmails.get(email)} and ${u.id})`);
    seenEmails.set(email, num(u.id));
    add(`${C.users}/${u.id}`, { id: num(u.id), email: String(u.email), emailLower: email, displayName: u.displayName, avatarUrl: u.avatarUrl ?? null, role: u.role ?? "user", accountType: u.accountType ?? "worker", suspendedUntil: u.suspendedUntil ?? null, suspensionReason: u.suspensionReason ?? null, removedAt: u.removedAt ?? null, removalReason: u.removalReason ?? null, createdAt: u.createdAt ?? null });
    add(`${C.emailKeys}/${docId.emailKey(email)}`, { userId: num(u.id) });
  }
  const hashed = new Set<number>();
  for (const p of rows(tables, "userPasswords")) {
    hashed.add(num(p.userId));
    add(`${C.userSecrets}/${p.userId}`, { passwordHash: p.passwordHash });
  }
  for (const u of users) if (!hashed.has(num(u.id))) problems.push(`User ${u.id} has no password hash (they will need "Forgot password")`);

  // the wallet totals are worked out from the full ledger, exactly like the live code keeps them
  const wallets = new Map<number, WalletDoc>();
  const ledger = rows(tables, "ledgerEntries");
  for (const e of ledger) {
    const uid = num(e.userId);
    if (!userIds.has(uid)) problems.push(`Ledger entry ${e.id} belongs to unknown user ${uid}`);
    const kind = e.kind as LedgerKind;
    const amt = num(e.amountKobo);
    const w = wallets.get(uid) ?? { userId: uid, balanceKobo: 0, depositsKobo: 0, spentKobo: 0, updatedAt: new Date() };
    w.balanceKobo += amt;
    if (DEPOSIT_KINDS.includes(kind)) w.depositsKobo += amt;
    if (SPENT_KINDS.includes(kind)) w.spentKobo -= amt;
    if (kind === "voucher_redeem") w.voucherRedeemedKobo = (w.voucherRedeemedKobo ?? 0) + amt;
    if (kind === "voucher_cashout") w.voucherCashedKobo = (w.voucherCashedKobo ?? 0) - amt;
    wallets.set(uid, w);
    add(`${C.ledger}/L${e.id}`, { userId: uid, kind, amountKobo: amt, note: e.note ?? null, externalTxId: e.externalTxId ?? null, provider: e.provider ?? null, createdAt: e.createdAt });
  }
  for (const w of wallets.values()) {
    if (w.balanceKobo < 0) problems.push(`User ${w.userId} has a NEGATIVE balance (${w.balanceKobo} kobo) in the old data`);
    add(`${C.wallets}/${w.userId}`, { ...w });
  }

  const deposits = rows(tables, "deposits");
  for (const d of deposits) add(`${C.deposits}/${d.reference}`, { id: num(d.id), userId: num(d.userId), amountKobo: num(d.amountKobo), reference: d.reference, provider: d.provider ?? "paystack", status: d.status, createdAt: d.createdAt, processedAt: d.processedAt ?? null, providerTxId: d.providerTxId ?? null });
  const withdrawals = rows(tables, "withdrawals");
  // the finance queue needs each payout's bank code, so it is copied onto the withdrawal from the saved bank account
  const bankCodeOf = new Map(rows(tables, "bankAccounts").filter((b) => b.bankCode && b.bankCode !== "manual").map((b) => [`${b.userId}_${b.accountNumber}`, String(b.bankCode)]));
  for (const w of withdrawals) add(`${C.withdrawals}/${w.id}`, { ...w, bankCode: w.bankCode ?? bankCodeOf.get(`${w.userId}_${w.accountNumber}`) ?? null, id: num(w.id), userId: num(w.userId), amountKobo: num(w.amountKobo), feeKobo: num(w.feeKobo ?? 0) });
  const transfers = rows(tables, "walletTransfers");
  for (const t of transfers) add(`${C.walletTransfers}/${t.id}`, { ...t, id: num(t.id) });
  for (const b of rows(tables, "bankAccounts")) add(`${C.bankAccounts}/${b.userId}_${b.bankCode}_${b.accountNumber}`, { ...b });
  for (const r of rows(tables, "referrals")) add(`${C.referrals}/${r.referredId}`, { ...r });
  for (const f of rows(tables, "financeTeam")) add(`${C.financeTeam}/${f.userId}`, { ...f, userId: num(f.userId) });
  for (const s of rows(tables, "supportAgents")) add(`${C.supportAgents}/${s.userId}`, { ...s });
  for (const a of rows(tables, "tutorApplications")) add(`${C.tutorApplications}/${a.userId}`, { ...a });
  for (const f of rows(tables, "fraudFlags")) add(`${C.fraudFlags}/${f.id}`, { ...f, id: num(f.id) });
  for (const s of rows(tables, "appSettings")) add(`${C.appSettings}/${s.key}`, { value: s.value });

  // classes and courses (the paid parts); `enrolledCount` is kept on the class so capacity can be checked inside a transaction
  const classEnrolls = rows(tables, "classroomEnrollments");
  const seats = new Map<number, number>();
  for (const e of classEnrolls) seats.set(num(e.classroomId), (seats.get(num(e.classroomId)) ?? 0) + 1);
  for (const c of rows(tables, "classrooms")) add(`${C.classrooms}/${c.id}`, { ...c, id: num(c.id), tutorId: num(c.tutorId), enrolledCount: seats.get(num(c.id)) ?? 0 });
  for (const e of classEnrolls) add(`${C.classEnrollments}/${e.classroomId}_${e.studentId}`, { ...e, id: num(e.id) });
  const courseEnrolls = rows(tables, "courseEnrollments");
  const courseLessonRows = rows(tables, "courseLessons");
  const courseSeats = new Map<number, number>();
  for (const e of courseEnrolls) courseSeats.set(num(e.courseId), (courseSeats.get(num(e.courseId)) ?? 0) + 1);
  const lessonCounts = new Map<number, number>();
  for (const l of courseLessonRows) lessonCounts.set(num(l.courseId), (lessonCounts.get(num(l.courseId)) ?? 0) + 1);
  // a course's learning outcomes (and which lessons teach them) are kept inside the course document
  const outcomeLinks = rows(tables, "lessonOutcomes");
  const outcomesOf = new Map<number, { id: number; text: string; position: number; lessonIds: number[] }[]>();
  for (const o of rows(tables, "courseOutcomes")) {
    const list = outcomesOf.get(num(o.courseId)) ?? [];
    list.push({ id: num(o.id), text: String(o.text), position: num(o.position), lessonIds: outcomeLinks.filter((l) => num(l.outcomeId) === num(o.id)).map((l) => num(l.lessonId)) });
    outcomesOf.set(num(o.courseId), list);
  }
  const courseRows = rows(tables, "courses");
  for (const c of courseRows) add(`${C.courses}/${c.id}`, { ...c, id: num(c.id), creatorId: num(c.creatorId), enrolledCount: courseSeats.get(num(c.id)) ?? 0, lessonCount: lessonCounts.get(num(c.id)) ?? 0, outcomes: (outcomesOf.get(num(c.id)) ?? []).sort((a, b) => a.position - b.position).map(({ id, text, lessonIds }) => ({ id, text, lessonIds })) });
  const enrollById = new Map(courseEnrolls.map((e) => [num(e.id), e]));
  for (const e of courseEnrolls) add(`${C.courseEnrollments}/${e.courseId}_${e.studentId}`, { ...e, id: num(e.id) });
  for (const l of courseLessonRows) add(`${C.courseLessons}/${l.id}`, { ...l, id: num(l.id), courseId: num(l.courseId) });
  for (const q of rows(tables, "courseQuestions")) add(`${C.courseQuestions}/${q.id}`, { ...q, id: num(q.id), courseId: num(q.courseId), options: json(q.options) });
  for (const q of rows(tables, "lessonQuizQuestions")) add(`${C.lessonQuizQuestions}/${q.id}`, { ...q, id: num(q.id), courseId: num(q.courseId), lessonId: num(q.lessonId), options: json(q.options) });
  for (const r of rows(tables, "courseReviews")) add(`${C.courseReviews}/${r.enrollmentId}`, { ...r, id: num(r.enrollmentId), enrollmentId: num(r.enrollmentId), courseId: num(r.courseId), studentId: num(r.studentId) });
  for (const p of rows(tables, "lessonProgress")) add(`${C.lessonProgress}/${p.enrollmentId}_${p.lessonId}`, { ...p, enrollmentId: num(p.enrollmentId), lessonId: num(p.lessonId) });
  for (const c of rows(tables, "certificates")) add(`${C.certificates}/${c.enrollmentId}`, { ...c, enrollmentId: num(c.enrollmentId) });
  for (const k of rows(tables, "kpLedger")) add(`${C.kpLedger}/${k.id}`, { ...k, userId: num(k.userId), amount: num(k.amount) });
  for (const k of rows(tables, "kpLocks")) add(`${C.kpLocks}/${k.id}`, { ...k, userId: num(k.userId), amount: num(k.amount) });
  for (const r of rows(tables, "tutorRecruitCommissions")) add(`${C.recruitCommissions}/${r.source}_${r.enrollmentId}_${r.part}`, { ...r });

  const vouchers = rows(tables, "giftVouchers");
  for (const v of vouchers) add(`${C.giftVouchers}/${v.code}`, { ...v, id: num(v.id) });
  const cashouts = rows(tables, "voucherCashouts");
  for (const c of cashouts) add(`${C.voucherCashouts}/${c.id}`, { ...c, id: num(c.id) });
  const refunds = rows(tables, "refundRequests");
  for (const r of refunds) {
    add(`${C.refundRequests}/${r.id}`, { ...r, id: num(r.id) });
    if (r.status === "pending") add(`${C.refundPending}/${r.studentId}_${r.kind}_${r.targetId}`, { requestId: num(r.id) });
  }
  for (const a of rows(tables, "examAttempts")) add(`${C.examAttempts}/${a.id}`, { ...a, id: num(a.id), enrollmentId: num(a.enrollmentId), courseId: num(enrollById.get(num(a.enrollmentId))?.courseId), studentId: num(enrollById.get(num(a.enrollmentId))?.studentId), questionIds: json(a.questionIds) });
  const kpLocks = rows(tables, "kpLocks");
  for (const t of rows(tables, "inviteTouches")) add(`${C.inviteTouches}/${t.id}`, { ...t, inviteeId: num(t.inviteeId), inviterId: num(t.inviterId), targetId: num(t.targetId) });
  // an invite commission's document ID is "<kind>_<enrollment number>", which is what makes each enrollment earn only once
  for (const c of rows(tables, "inviteCommissions")) add(`${C.inviteCommissions}/${c.kind}_${c.enrollmentRef}`, { ...c });

  const jobs = rows(tables, "jobs");
  for (const j of jobs) add(`${C.jobs}/${j.id}`, { ...j, id: num(j.id), posterId: num(j.posterId), workerId: j.workerId == null ? null : num(j.workerId), revisions: num(j.revisions ?? 0) });
  const jobBids = rows(tables, "jobBids");
  for (const b of jobBids) add(`${C.jobBids}/${b.jobId}_${b.workerId}`, { ...b, id: num(b.id), jobId: num(b.jobId), workerId: num(b.workerId), hours: num(b.hours) });

  const quizComps = rows(tables, "quizCompetitions");
  for (const c of quizComps) add(`${C.quizCompetitions}/${c.id}`, { ...c, id: num(c.id) });
  const quizEntries = rows(tables, "quizEntries");
  for (const e of quizEntries) add(`${C.quizEntries}/${e.competitionId}_${e.userId}`, { ...e, id: num(e.id), competitionId: num(e.competitionId), userId: num(e.userId) });
  for (const a of rows(tables, "quizAttempts")) add(`${C.quizAttempts}/${a.competitionId}_${a.userId}_${a.stage}`, { ...a, id: num(a.id), competitionId: num(a.competitionId), userId: num(a.userId) });
  for (const q of rows(tables, "quizQuestions")) add(`${C.quizQuestions}/${q.id}`, { ...q, id: num(q.id), competitionId: num(q.competitionId), options: json(q.options) });
  for (const r of rows(tables, "quizRounds")) add(`${C.quizRounds}/${r.id}`, { ...r, id: num(r.id), competitionId: num(r.competitionId) });
  for (const m of rows(tables, "quizMatches")) add(`${C.quizMatches}/${m.id}`, { ...m, id: num(m.id), competitionId: num(m.competitionId), roundId: num(m.roundId) });
  for (const b of rows(tables, "quizBrackets")) add(`${C.quizBrackets}/${b.competitionId}`, { ...b, competitionId: num(b.competitionId) });
  for (const d of rows(tables, "quizDraws")) add(`quizDraws/${d.id}`, { ...d, id: num(d.id), competitionId: num(d.competitionId), entryIds: json(d.entryIds), result: json(d.result) });
  for (const r of rows(tables, "quizRankings")) add(`${C.quizRankings}/${r.competitionId}_${r.entryId}`, { ...r, competitionId: num(r.competitionId), entryId: num(r.entryId) });
  // each past question gets a random number, which is how random questions are picked without reading the whole bank
  const pqQuestions = rows(tables, "pqQuestions");
  for (const q of pqQuestions) add(`pqQuestions/${q.id}`, { ...q, id: num(q.id), options: json(q.options), rnd: Math.random() });
  const pqAttempts = rows(tables, "pqAttempts");
  for (const a of pqAttempts) add(`pqAttempts/${a.id}`, { ...a, id: num(a.id), userId: num(a.userId), subjects: json(a.subjects), questionIds: json(a.questionIds), answers: json(a.answers), result: json(a.result) });
  const pqSubs = rows(tables, "pqSubscriptions");
  for (const x of pqSubs) add(`pqSubscriptions/${x.id}`, { ...x, id: num(x.id), userId: num(x.userId) });


  // a class post carries its own files, exam and comment summary, so the board loads from one read
  const cPosts = rows(tables, "classroomPosts"), cAtt = rows(tables, "classroomAttachments"), cAss = rows(tables, "classroomAssessments"), cQs = rows(tables, "classroomQuestions"), cCom = rows(tables, "classroomComments");
  const assessByPost = new Map(cAss.map((a) => [num(a.postId), a]));
  const postOfAssessment = new Map(cAss.map((a) => [num(a.id), num(a.postId)]));
  const classOfPost = new Map(cPosts.map((p) => [num(p.id), num(p.classroomId)]));
  for (const p of cPosts) {
    const pid = num(p.id);
    const atts = cAtt.filter((a) => num(a.postId) === pid).sort((x, y) => num(x.id) - num(y.id)).map((a) => ({ id: num(a.id), kind: a.kind, storageKey: a.storageKey, fileName: a.fileName, sizeBytes: num(a.sizeBytes) }));
    const as = assessByPost.get(pid);
    const qs = as ? cQs.filter((q) => num(q.assessmentId) === num(as.id)).sort((x, y) => num(x.position) - num(y.position)).map((q) => ({ id: num(q.id), position: num(q.position), question: q.question, options: json(q.options), correctIndex: num(q.correctIndex), marks: num(q.marks ?? 1), note: q.note ?? "", explanation: q.explanation ?? "" })) : [];
    const comments = cCom.filter((c) => num(c.postId) === pid).sort((x, y) => num(y.id) - num(x.id));
    add(`${C.classroomPosts}/${pid}`, { id: pid, classroomId: num(p.classroomId), authorId: num(p.authorId), body: p.body, kind: p.kind ?? "other", title: p.title ?? null, subject: p.subject ?? null, topic: p.topic ?? null, diagram: p.diagram == null ? null : json(p.diagram), createdAt: p.createdAt,
      attachments: atts, attachmentIds: atts.map((a) => a.id), assessment: as ? { id: num(as.id), timeLimitMinutes: as.timeLimitMinutes == null ? null : num(as.timeLimitMinutes), questions: qs } : null,
      commentCount: comments.length, recentCommenterIds: Array.from(new Set(comments.map((c) => num(c.authorId)))).slice(0, 3) });
  }
  for (const c of cCom) add(`${C.classroomComments}/${c.id}`, { id: num(c.id), postId: num(c.postId), classroomId: classOfPost.get(num(c.postId)) ?? 0, authorId: num(c.authorId), body: c.body, createdAt: c.createdAt });
  for (const a of rows(tables, "classroomAttempts")) {
    const postId = postOfAssessment.get(num(a.assessmentId)) ?? 0;
    add(`${C.classroomAttempts}/${a.assessmentId}_${a.studentId}`, { id: num(a.id), assessmentId: num(a.assessmentId), postId, classroomId: classOfPost.get(postId) ?? 0, studentId: num(a.studentId), startedAt: a.startedAt, submittedAt: a.submittedAt ?? null, score: a.score == null ? null : num(a.score), total: a.total == null ? null : num(a.total), answers: json(a.answers) ?? {} });
  }
  for (const r of rows(tables, "classroomPostReads")) add(`${C.classroomPostReads}/${r.postId}_${r.studentId}`, { postId: num(r.postId), classroomId: classOfPost.get(num(r.postId)) ?? 0, studentId: num(r.studentId), createdAt: r.readAt });

  // profiles (a username claim document keeps names unique), ratings, credibility points, notifications, news and services
  const profiles = rows(tables, "userProfiles");
  for (const p of profiles) {
    add(`userProfiles/${p.userId}`, { ...p, userId: num(p.userId) });
    if (p.username) add(`usernames/${String(p.username).toLowerCase()}`, { userId: num(p.userId) });
  }
  const reviewRows = rows(tables, "reviews");
  for (const r of reviewRows) add(`reviews/${r.id}`, { ...r, id: num(r.id), reviewerId: num(r.reviewerId), revieweeId: num(r.revieweeId), rating: num(r.rating) });
  for (const c of rows(tables, "kpCredibility")) add(`kpCredibility/${c.userId}_${String(c.day).slice(0, 10)}`, { userId: num(c.userId), day: c.day, points: num(c.points) });
  for (const n of rows(tables, "notifications")) add(`${C.users}/${n.userId}/notifications/n${n.id}`, { userId: num(n.userId), seq: num(n.id), type: n.type, title: n.title, body: n.body ?? "", link: n.link ?? null, createdAt: n.createdAt, readAt: n.readAt ?? null });
  for (const s of rows(tables, "quizSponsorships")) add(`quizSponsorships/${s.id}`, { ...s, id: num(s.id), sponsorId: num(s.sponsorId), amountKobo: num(s.amountKobo), competitionId: s.competitionId == null ? null : num(s.competitionId) });
  for (const n of rows(tables, "newsPictures")) add(`newsPictures/${n.id}`, { ...n, id: num(n.id) });
  const newsRows = rows(tables, "newsPosts");
  for (const n of newsRows) add(`${C.newsPosts}/${n.id}`, { ...n, id: num(n.id) });
  for (const t of rows(tables, "tutorProfiles")) add(`${C.tutorProfiles}/${t.userId}`, { ...t, userId: num(t.userId) });
  const serviceRows = rows(tables, "services");
  for (const x of serviceRows) add(`${C.services}/${x.id}`, { ...x, id: num(x.id), providerId: num(x.providerId), priceKobo: num(x.priceKobo), deliveryHours: num(x.deliveryHours) });

  // support complaints and the payment complaints passed to Finance
  const tickets = rows(tables, "supportTickets"), ticketMsgs = rows(tables, "ticketMessages"), fCases = rows(tables, "financeCases"), fMsgs = rows(tables, "financeCaseMessages");
  for (const t of tickets) add(`${C.supportTickets}/${t.id}`, { ...t, id: num(t.id), userId: num(t.userId), assignedTo: t.assignedTo == null ? null : num(t.assignedTo), resolvedBy: t.resolvedBy == null ? null : num(t.resolvedBy), submissionId: null, resolvedAt: t.resolvedAt ?? null });
  for (const m of ticketMsgs) add(`${C.ticketMessages}/${m.id}`, { ...m, id: num(m.id), ticketId: num(m.ticketId), authorId: num(m.authorId) });
  const lastMsg = new Map<number, string>();
  for (const m of [...fMsgs].sort((a, b) => num(a.id) - num(b.id))) lastMsg.set(num(m.caseId), String(m.body).slice(0, 140));
  for (const c of fCases) add(`${C.financeCases}/${c.id}`, { ...c, id: num(c.id), openedBy: num(c.openedBy), withdrawalId: c.withdrawalId == null ? null : num(c.withdrawalId), memberEmail: c.memberEmail ?? null, lastMessage: lastMsg.get(num(c.id)) ?? "" });
  for (const m of fMsgs) add(`${C.financeCaseMessages}/${m.id}`, { ...m, id: num(m.id), caseId: num(m.caseId), senderId: num(m.senderId) });

  // lesson quizzes and spaced review: the old rows only know the enrolment, so the course and learner are looked up from it
  const quizQById = new Map(rows(tables, "lessonQuizQuestions").map((q) => [num(q.id), q]));
  const qAttempts = rows(tables, "lessonQuizAttempts"), qAnswers = rows(tables, "lessonQuizAnswers"), cards = rows(tables, "reviewCards");
  for (const a of qAttempts) {
    const e = enrollById.get(num(a.enrollmentId));
    add(`lessonQuizAttempts/${a.id}`, { id: num(a.id), enrollmentId: num(a.enrollmentId), courseId: num(e?.courseId ?? 0), studentId: num(e?.studentId ?? 0), lessonId: num(a.lessonId), total: num(a.total ?? 0), score: a.submittedAt ? num(a.score ?? 0) : null, startedAt: a.startedAt, submittedAt: a.submittedAt ?? null });
  }
  for (const a of qAnswers) add(`lessonQuizAnswers/${a.attemptId}_${a.questionId ?? `x${a.id}`}`, { ...a, id: num(a.id), attemptId: num(a.attemptId), questionId: a.questionId == null ? 0 : num(a.questionId), choice: num(a.choice) });
  for (const c of cards) {
    const e = enrollById.get(num(c.enrollmentId)), q = quizQById.get(num(c.questionId));
    add(`reviewCards/${c.enrollmentId}_${c.questionId}`, { id: num(c.id), enrollmentId: num(c.enrollmentId), courseId: num(e?.courseId ?? 0), studentId: num(e?.studentId ?? 0), questionId: num(c.questionId), lessonId: num(q?.lessonId ?? 0), box: num(c.box ?? 0), dueAt: c.dueAt, masteredAt: c.masteredAt ?? null, lastAnsweredAt: c.lastAnsweredAt ?? null, timesSeen: num(c.timesSeen ?? 0), timesCorrect: num(c.timesCorrect ?? 0) });
  }


  // chat: reactions are folded into each message; direct messages carry `pair` and `participants` so a conversation can be found
  const reactionsOf = (rs: Row[]) => {
    const m = new Map<number, { userId: number; emoji: string; at: unknown }[]>();
    for (const r of rs) m.set(num(r.messageId), [...(m.get(num(r.messageId)) ?? []), { userId: num(r.userId), emoji: String(r.emoji), at: r.createdAt }]);
    return m;
  };
  const dmReactions = reactionsOf(rows(tables, "messageReactions")), gmReactions = reactionsOf(rows(tables, "groupMessageReactions"));
  const dms = rows(tables, "messages"), gms = rows(tables, "groupMessages");
  for (const m of dms) add(`messages/${m.id}`, { id: num(m.id), senderId: num(m.senderId), recipientId: num(m.recipientId), pair: `${Math.min(num(m.senderId), num(m.recipientId))}_${Math.max(num(m.senderId), num(m.recipientId))}`, participants: [num(m.senderId), num(m.recipientId)], body: m.body ?? "", photoKey: m.photoKey ?? null, videoKey: m.videoKey ?? null, replyToId: m.replyToId == null ? null : num(m.replyToId), reactions: dmReactions.get(num(m.id)) ?? [], createdAt: m.createdAt, editedAt: m.editedAt ?? null, deletedAt: m.deletedAt ?? null, readAt: m.readAt ?? null });
  const groupRows = rows(tables, "chatGroups"), memberRows = rows(tables, "chatGroupMembers");
  const lastOf = new Map<number, Row>();
  for (const m of gms) if (!lastOf.has(num(m.groupId)) || num(lastOf.get(num(m.groupId))!.id) < num(m.id)) lastOf.set(num(m.groupId), m);
  for (const g of groupRows) {
    const l = lastOf.get(num(g.id));
    add(`chatGroups/${g.id}`, { id: num(g.id), name: g.name, createdBy: num(g.createdBy), inviteCode: g.inviteCode ?? null, createdAt: g.createdAt, memberCount: memberRows.filter((x) => num(x.groupId) === num(g.id)).length, lastMessage: l ? { id: num(l.id), body: String(l.body || (l.videoKey ? "🎬 Video" : l.photoKey ? "📷 Photo" : "")), senderId: num(l.senderId), createdAt: l.createdAt, deleted: l.deletedAt != null } : null });
  }
  for (const m of memberRows) add(`chatGroupMembers/${m.groupId}_${m.userId}`, { groupId: num(m.groupId), userId: num(m.userId), role: m.role === "admin" ? "admin" : "member", addedBy: m.addedBy == null ? null : num(m.addedBy), joinedAt: m.joinedAt });
  for (const m of gms) add(`groupMessages/${m.id}`, { id: num(m.id), groupId: num(m.groupId), senderId: num(m.senderId), body: m.body ?? "", photoKey: m.photoKey ?? null, videoKey: m.videoKey ?? null, replyToId: m.replyToId == null ? null : num(m.replyToId), reactions: gmReactions.get(num(m.id)) ?? [], createdAt: m.createdAt, editedAt: m.editedAt ?? null, deletedAt: m.deletedAt ?? null });
  const reports = rows(tables, "chatReports");
  for (const r of reports) add(`chatReports/${r.reporterId}_${r.kind}_${r.messageId}`, { id: num(r.id), reporterId: num(r.reporterId), kind: r.kind, messageId: num(r.messageId), reason: r.reason ?? "", status: r.status ?? "open", createdAt: r.createdAt, resolvedAt: r.resolvedAt ?? null, resolvedBy: r.resolvedBy == null ? null : num(r.resolvedBy) });
  for (const d of rows(tables, "kpDays")) { const day = String(d.day).slice(0, 10); add(`kpDays/${day}`, { day, season: num(d.season), pool: num(d.pool), issued: num(d.issued), expired: num(d.expired), emitted: num(d.pool) - num(d.expired), participants: num(d.participants ?? 0), noSale: d.noSale === true, status: "done", settledAt: d.settledAt ?? null }); }
  const ownerWds = rows(tables, "ownerWithdrawals");
  for (const w of ownerWds) add(`ownerWithdrawals/${w.id}`, { id: num(w.id), adminId: num(w.adminId), amountKobo: num(w.amountKobo), bankName: w.bankName, accountNumber: w.accountNumber, accountName: w.accountName, status: w.status, createdAt: w.createdAt, processedAt: w.processedAt ?? null });
  const inviteRows = rows(tables, "invites");
  for (const i of inviteRows) add(`invites/${i.id}`, { id: num(i.id), email: i.email, displayName: i.displayName, token: i.token, claimedUserId: i.claimedUserId == null ? null : num(i.claimedUserId), claimedAt: i.claimedAt ?? null, createdAt: i.createdAt });
  for (const a of rows(tables, "staffAliases")) add(`staffAliases/${a.userId}`, { userId: num(a.userId), alias: a.alias });

  // next free number for each kind of record that gets numeric IDs
  for (const [name, rs] of [["users", users], ["deposits", deposits], ["withdrawals", withdrawals], ["walletTransfers", transfers], ["classEnrollments", classEnrolls], ["courseEnrollments", courseEnrolls], ["giftVouchers", vouchers], ["voucherCashouts", cashouts], ["refundRequests", refunds], ["kpLocks", kpLocks], ["jobs", jobs], ["jobBids", jobBids], ["quizEntries", quizEntries], ["pqAttempts", pqAttempts], ["pqSubscriptions", pqSubs], ["courses", courseRows], ["courseLessons", courseLessonRows], ["courseQuestions", rows(tables, "courseQuestions")], ["lessonQuizQuestions", rows(tables, "lessonQuizQuestions")], ["examAttempts", rows(tables, "examAttempts")], ["classrooms", rows(tables, "classrooms")], ["classroomPosts", cPosts], ["classroomAttachments", cAtt], ["classroomAssessments", cAss], ["classroomQuestions", cQs], ["classroomComments", cCom], ["classroomAttempts", rows(tables, "classroomAttempts")], ["newsPosts", newsRows], ["services", serviceRows], ["tutorApplications", rows(tables, "tutorApplications")], ["supportTickets", tickets], ["ticketMessages", ticketMsgs], ["financeCases", fCases], ["financeCaseMessages", fMsgs], ["lessonQuizAttempts", qAttempts], ["lessonQuizAnswers", qAnswers], ["reviewCards", cards], ["messages", dms], ["groupMessages", gms], ["chatGroups", groupRows], ["chatReports", reports], ["ownerWithdrawals", ownerWds], ["invites", inviteRows], ["pqQuestions", pqQuestions], ["newsPictures", rows(tables, "newsPictures")], ["courseOutcomes", rows(tables, "courseOutcomes")], ["quizCompetitions", quizComps], ["quizRounds", rows(tables, "quizRounds")], ["quizMatches", rows(tables, "quizMatches")], ["quizSponsorships", rows(tables, "quizSponsorships")]] as const) {
    add(`counters/${name}`, { next: maxId(rs) + 1 });
  }
  return { docs, counts, wallets, problems };
}

// Writes the plan to Firestore in batches (a commit holds at most 500 writes).
export async function writePlan(fs: Firestore, plan: Plan, opts: { batchSize?: number; onProgress?: (done: number, total: number) => void } = {}) {
  const size = Math.min(opts.batchSize ?? 400, 500);
  for (let i = 0; i < plan.docs.length; i += size) {
    const ops: WriteOp[] = plan.docs.slice(i, i + size).map((d) => ({ type: "set", path: d.path, data: d.data }));
    await fs.commit(ops);
    opts.onProgress?.(Math.min(i + size, plan.docs.length), plan.docs.length);
  }
}

export type Verification = { ok: boolean; mismatches: string[]; walletsChecked: number };
// After writing: every wallet must match the SQL totals AND the ledger documents that are now in Firestore.
export async function verifyImport(fs: Firestore, plan: Plan): Promise<Verification> {
  const mismatches: string[] = [];
  for (const expected of plan.wallets.values()) {
    const r = await reconcileWallet(fs, expected.userId);
    if (!r.ok) mismatches.push(`Wallet ${expected.userId} does not match its ledger: ${JSON.stringify({ wallet: r.wallet, fromLedger: r.fromLedger })}`);
    if (r.wallet.balanceKobo !== expected.balanceKobo) mismatches.push(`Wallet ${expected.userId} balance ${r.wallet.balanceKobo} differs from the old database's ${expected.balanceKobo}`);
  }
  for (const [name, n] of Object.entries(plan.counts)) {
    const got = (await fs.aggregate(name, {}, [{ alias: "n", count: true }])).n;
    if (got < n) mismatches.push(`${name}: expected at least ${n} documents, found ${got}`);
  }
  return { ok: mismatches.length === 0, mismatches, walletsChecked: plan.wallets.size };
}
