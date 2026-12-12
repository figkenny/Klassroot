# Klassroot on Firebase (work in progress)

Branch `firebase-migration`. The live app is still the Floot version; nothing here changes it.

Architecture: website and `/_api/*` run as one Cloudflare Worker (`worker/index.ts`); data lives in Firestore (project `klassroot`);
secrets live in Cloudflare. See `docs/FIREBASE_MIGRATION_PLAN.md` and `docs/FIRESTORE_DATA_DESIGN.md`.

See `docs/PORTING_STATUS.md` for the endpoint-by-endpoint list.

## Done (Phase 2)
- `firebase/firestore.ts`: Firestore web-API client (read, query, sums/counts, writes, transactions with retry, service-account sign-in).
- `firebase/session.ts`, `firebase/auth.ts`, `firebase/runEndpoint.ts`: session cookie, sign-in check, endpoint rules ("any", "member", "admin"...).
- `firebase/endpoints/auth.ts`: login (with the 5-wrong-passwords lock), session, logout.
- `worker/index.ts` + `wrangler.toml`: routes `/_api/*` and serves the built website.
- `firestore.rules` (no browser access), `firestore.indexes.json`, `firebase.json`.
- Tests: `firebase/test/auth.test.ts` (12 tests against an in-memory Firestore stand-in).

## Done (Phase 3: money core)
- `money.ts`: wallet + ledger. Every balance change is one Firestore transaction; a balance can never go below zero; `reconcileWallet` checks a wallet against the full history.
- `deposits.ts` + `paystack.ts`: start a Paystack deposit, confirm it by asking Paystack directly (reference, NGN, amount), credit exactly once (fixed ledger ID `deposit_<reference>`), verify webhook signatures (HMAC-SHA512).
- `withdrawals.ts`: request (payment-day, fraud risk, admin limits, bank name check, earned-money-only rule, new-account limit) and settle (paid / rejected with refund).
- `transfers.ts`: member-to-member transfer, both wallets in one transaction, daily limits.
- Endpoints in `worker/index.ts`: `employer/pay`, `employer/pay_verify`, `paystack/webhook`, `worker/withdraw`, `transfer/send`.
- `notify.ts`, `counters.ts`: notifications as documents; numeric IDs from `counters/{name}`.
- Tests: `firebase/test/money.test.ts` (19 tests, against the in-memory Firestore and a fake Paystack).

## Done (Phase 4a: accounts)
- `endpoints/account.ts`: sign-up check, register (one account per email via `emailKeys/{key}`), forgot/reset password (hashed one-time links, 3 per hour, signs out all devices), `me`, `wallet/deposits`, `transfer/lookup`, `transfer/history`.
- `email.ts`: email through Resend (secret `RESEND_API_KEY`; verify `mail.klassroot.com` in Resend). `crypto.ts`, `signupCheck.ts`: Web Crypto versions of the Node helpers.
- Tests: `firebase/test/account.test.ts` (15 tests).
- Import must create: `emailKeys/{key}` for every user, `counters/users` and `counters/deposits`, and `deposits.id`.

## Done (Phase 4b: paid classes and courses)
- `enrollment.ts`, `rewards.ts`, `endpoints/learning.ts`: `class/enroll`, `course/enroll`, `course/exam_pay`, `course/certificate_pay`. Money, enrollment record, tutor earning, recruiter commission and notifications commit together or not at all. Includes Klassroot Points discounts, the admin-course rule, and the referral reward (also now paid on a first qualifying deposit).
- Tests: `firebase/test/learning.test.ts` (12 tests). The import now also covers classes, courses, lessons, progress, certificates, points and commissions.
- Known small race: a member's available Klassroot Points are read just before the transaction, so two enrollments at the same instant could spend the same points.
- Not ported yet in this group: class/course create, edit, list, lessons, posts, assessments, exams (start/submit), refunds, reviews, uploads.

## Done (Phase 4c: wallet extras)
- `refunds.ts` (request, my refunds, admin decision; reverses tutor earning and recruiter commission exactly; the one place a negative balance is allowed), `vouchers.ts` (buy, cancel, redeem, cash-out, list), `finance.ts` (`finance/pay`), `banks.ts`, `kp/lock`.
- Gift-voucher cash-out limits come from two running totals kept on the wallet (`voucherRedeemedKobo`, `voucherCashedKobo`), updated in the same transaction.
- `counters.ts` fixed: asking for several numbers from one counter in one transaction now gives consecutive numbers.
- Tests: `firebase/test/wallet.test.ts` (11 tests).
- Waiting for the points engine (scheduled job): `kp/summary`.

## Done (Phase 4d: reports)
- `reports.ts`, `aliases.ts`: `income/mine`, `income/spending`, `referrals/mine`, `referrals/network`, `referrals/tutor_recruits` (totals summed by Firestore). Tests: `firebase/test/reports.test.ts`.

## Done (Phase 4e: invitations)
- `invites.ts`: `invite/mine`, `invite/preview` (public), `invite/settle`, `invite/touch`. A commission document's ID is `<kind>_<enrollment number>`, so each paid enrollment earns at most once; refunds take it back. Tests: `firebase/test/invites.test.ts`.
- Quiz invites need quiz entries stored as `quizEntries/<competitionId>_<userId>` (to be ported with the quiz group).

## Done (Phase 5a: data move)
- `migrate/export.sh` (old database → JSON files), `migrate/import.ts` + `migrate/cli.ts` (checks, `--dry-run`, writes, then proves every wallet equals its ledger history). Safe to re-run.
- Tests: `firebase/test/migrate.test.ts` (8 tests). Step-by-step: `docs/DEPLOY_CHECKLIST.md`.
- Only the tables ported so far are imported (users, passwords, ledger, deposits, withdrawals, transfers, bank accounts, referrals, finance/support teams, tutor applications, fraud flags, settings). Classes, courses etc. are added as they are ported.

## Not done in Phase 3 (known gaps)
- Notifications are saved but not pushed live to the phone (comes with the live-updates work).
- `finance/pay` (the finance screen) and `transfer/lookup`, `transfer/history`, wallet/balance read endpoints, `worker/withdraw_alt` (PayPal/USDT) are not ported; `settleWithdrawal` is ready for the finance endpoint.
- `counters/withdrawals` and `counters/walletTransfers` must be created by the data import, set above the biggest existing ID.
- Daily transfer/withdrawal limits are counted just before the transaction, so two requests at the very same instant could slip one extra through.
- New indexes are listed in `firestore.indexes.json` (deploy them before going live).
- Nothing here has run against a real Firebase project or real Paystack yet.

## Not done yet
- Registration, password reset, and the other ~265 endpoints (routes return 501 "Not ported to Firebase yet").
- Classes, courses, exams, chat, quizzes, admin.
- Files (Firebase Storage), live updates, background tasks, email, AI.
- Data export from Floot and import into Firestore, with balance checks.

## Secrets needed in Cloudflare (names only; never commit values)
FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, JWT_SECRET, PAYSTACK_SECRET_KEY, FLUTTERWAVE_SECRET_KEY, ADMIN_SETUP_KEY, RESEND_API_KEY

## Things to know
- Password checking (bcrypt) needs more CPU than Cloudflare's free Workers plan allows (10 ms). Use the Workers Paid plan.
- Expired sessions are deleted by the hourly scheduled job (no Firestore TTL, so no billing plan is needed for this).
- Sign-in expects each user document to have `emailLower`, `id` (old numeric ID), and a matching `userSecrets/{id}` document with `passwordHash`; the data import will create these.

## Run the tests
The test bundle swaps in small stand-ins for `jose`, `bcryptjs` and `superjson` when the package registry is unreachable:
`esbuild firebase/test/<auth|money|account|migrate|learning|wallet|reports|invites|storage|jobs|earning|quiz|pq|courses>.test.ts --bundle --platform=node --format=esm --alias:superjson=./firebase/test/shims/superjson.ts --alias:bcryptjs=./firebase/test/shims/bcryptjs.ts --alias:jose=./firebase/test/shims/jose.ts --outfile=/tmp/t.mjs && node /tmp/t.mjs`
(With the real packages installed, `npx tsx firebase/test/auth.test.ts` works.)

## Done: classes (all 21 endpoints)
- `firebase/classes.ts` (create, list, mine, close/reopen, reschedule, students, remove with refund) and `firebase/classBoard.ts` (board, lessons, comments, private PDF/video files, auto-marked exams with lock order and time limits).
- A class post holds its own files, exam questions and comment summary, so the board loads from one query. Exam attempts are keyed `{assessmentId}_{studentId}` (one try each).
- Live board updates (`firebase/realtime.ts`) are a no-op until the realtime Durable Object is built; clients still see changes on refresh.
- Tests: `firebase/test/classes.test.ts` (7 tests); migrate test covers class posts.

## Done: profile, notifications, news, services, tutor onboarding
- `firebase/profile.ts`, `misc.ts` (notifications, news, services), `tutor.ts`. Tests: `member.test.ts` (6), `tutor.test.ts` (4).
- Notifications carry a numeric `seq` (the id clients see). Services reuse the jobs escrow flow when hired.
- Review endpoints are retired (tasks are gone): they answer 410 or an empty list.
- Until the AI service is connected, a tutor application that waits out the review time goes straight to the admins; if no admin is online for 15 minutes it is approved on their behalf (as before).

## Done: support desk, finance cases and the withdrawal queue
- `firebase/support.ts`. Tests: `support.test.ts` (6). Withdrawal documents now carry `bankCode` (the import fills it for old ones from the saved bank account).

## Done: study (lesson quizzes, spaced review, progress)
- `firebase/study.ts`. Tests: `study.test.ts` (4). One answer is saved at a time; a wrong answer schedules a review card.

## Done: direct chat and chat groups (20 endpoints)
- `firebase/chat.ts`, `chatCommon.ts`, `groups.ts`, `moderateMedia.ts`. Tests: `chat.test.ts` (12).
- Messages are `messages/{id}` and `groupMessages/{id}`. Reactions are stored on the message itself (one per person), so a chat loads without extra reads. A group keeps its member count and last message on its own document for the list screen.
- **Photos and videos are checked for adult content before sending**, as before. The check now calls the Anthropic API, so it needs the Cloudflare secret `ANTHROPIC_API_KEY`. Without it photos and videos are refused (fails closed). `MEDIA_CHECK=off` switches the check off on purpose; do not set it for real use.
- Live pushes (`channels.user`) are still a no-op until the realtime step; the app shows new messages when it next loads or polls.
- Last-seen time reads each person's newest session; searching people by name reads up to 3000 users. Both are fine at today's size and can be tightened later.
- New indexes added to `firestore.indexes.json` (messages by pair/participants/sender/recipient, groupMessages, chatGroupMembers). Deploy them before testing chat.

## Done: Klassroot Points engine, points screen and locking (kp/summary, kp/lock)
- `firebase/kp.ts`. Tests: `kp.test.ts` (5). Finished days are settled the first time anyone opens the points screen, as before. Every payout has a fixed document ID (`{day}_{kind}_{userId}`), so a day that is interrupted half-way is finished on the next visit without paying anyone twice (`kpDays/{day}` is `settling` until done; a claim older than 5 minutes is retried).
- Each day's scoring reads that day's lesson progress, quizzes, exams, class posts, past-question attempts and chat. At season start (every 120 days) it reads the whole points ledger once to expire a tenth of unlocked points.
- The points screen re-computes today's score on each visit (as before); this is the heaviest read in the app, so cache it if Firestore reads become a cost.
- New: `kpDays` is part of the data move (export, import, `kpDays/{day}` with `emitted`), plus two indexes.

## Done: admin (all 77 endpoints)

Quiz competitions (`adminQuizRun.ts`): create, questions, enrolment, qualifying round, bracket, rounds, prizes, cancel/refund, delete. Big steps run in several commits and can be repeated safely (fixed document IDs, fixed ledger IDs for prizes and refunds); if building the bracket or closing a round is interrupted, press the same button again. Old group-format competitions cannot be run (cancel them to refund). Import now also sets counters for pqQuestions, newsPictures, courseOutcomes and the quiz tables, and carries quizDraws.

- `adminStaff.ts` (support and finance teams, private identities, settings, audit log, points overview), `adminMembers.ts` (member list and detail, suspend/lift/remove, reset link, money per member), `adminMoney.ts` (dashboard, owner earnings, deposit/payout lists, owner withdrawals, refund list), `adminOps.ts` (gift vouchers, job disputes, chat reports, bulk invite import, Android key, backup), `adminContent.ts` (news, news pictures, course approval), `adminTutors.ts` (tutor applications, fees, grant/remove, recruits). Tests: `adminStaff`, `adminMembers`, `adminMoney`, `adminOps`, `adminContent`, `adminTutors`.
- New data in the move: `newsPictures`. The Tutor Assistant (AI review) is not connected: a waiting application goes to the admins after the review time, as before when the Assistant was unsure.
- The Android signing key now lives in two Cloudflare secrets (`ANDROID_KEYSTORE_B64`, `ANDROID_KEY_PASSWORD`) instead of the database. The admin page's backup only suits a small database (5,000 rows per collection, in one request); use `migrate/export.sh` for a full copy. Posting tasks stays retired (answers "no longer offered").
- Owner earnings are rebuilt in code from the payment records (13 sources, cached 60 seconds). **Two sources are not rebuilt: offerwall margins and the old task fees** (both services ended), so those past amounts will no longer appear in "earned" totals or in the owner's available balance. Say so if you want them carried over as fixed history rows.
- Manual bank-transfer deposits are no longer offered: the admin screen shows none and approving one answers "not used any more". Imported manual deposits were stored as Paystack deposits.
- Several admin lists read whole collections (earnings, money per member, withdrawable total, points overview). That is fine for an admin who opens them occasionally; do not put them on a page that refreshes itself.
- New data in the move: `ownerWithdrawals` and `invites`.

## Done: AI helper and past-questions admin
- `ai.ts` is the one place that talks to the AI (Anthropic API, secret `ANTHROPIC_API_KEY`, default model `claude-haiku-5-5`, optional `AI_MODEL`). Tutors keep their daily limit (30), admins have none; every call is logged in `aiUsage`. Web search is used only where the old code asked for it.
- `adminPq.ts` (prices, overview, question bank, AI drafts) and `adminQuiz.ts` (quiz questions list, AI drafts). Changing the bank clears `pqCatalog/main`, so the student catalog is rebuilt on the next visit.
- `tutorAssistant.ts` holds the 6 Tutor Assistant endpoints (class questions, class posts, lesson drafts, exam questions, research, teach). Class ones are for that class's tutor only; the rest for approved tutors and admins.
- `claim.ts`: invite links (`/claim`) and the one-time owner setup. `adminVideo.ts`: the Video studio. **Pictures need a separate secret `OPENAI_API_KEY`** (optional `IMAGE_MODEL`, `IMAGE_MODEL_BETTER`), because Anthropic cannot draw pictures. Without it the plan and script steps work and the picture step says the service is unavailable. The old picture size was 1280x720; the new one is 1536x1024 (the closest the picture service offers), so check how the finished video looks.

## Done: live channel (realtime)

Chat messages, class board updates and the green "online" dots use one Durable Object (`RealtimeHub`, binding `REALTIME`, declared in `wrangler.toml`; the first deploy creates it from the migration). The browser connects to `/_realtime/ws?token=...`; the token is signed with JWT_SECRET and lists only the channels that person may use (their inbox, their classes, the online roster). Rules live in `firebase/realtimeCore.ts` (tested); `worker/realtimeHub.ts` only connects real sockets. Notes: one hub for everyone (fine for thousands of connected people; split by channel later if needed); a person removed from a class keeps listening until their socket reconnects (about an hour); online dots send live join/leave instead of the old 30-second batches; last-seen times are kept in the hub's storage; `_realtime/send` stays disabled as before (the server publishes).

## Done: sponsored quizzes (sponsor/mine, sponsor/request, sponsor/logo_upload, admin/sponsor, admin/sponsors)

`firebase/sponsor.ts`, test `sponsor.test.ts`. A member's fund is taken from their wallet when they ask (fixed ledger ID `sponsorhold_{id}`); rejecting returns it once (`sponsorrefund_{id}`); approving or an admin "create" makes a free knockout competition holding the fund (the quiz engine pays 75% to winners, 25% to Klassroot, and refunds the sponsor if it is cancelled). New collection `quizSponsorships` is part of the data move (export, import, counters).

**All 269 endpoints are now ported.** Left to build: scheduled jobs (job auto-release and points settlement already run when screens open), and the "open tasks money = 0" check before cutover.

## Done: scheduled work (Cloudflare cron)

`firebase/scheduled.ts`, run every hour at minute 7 (`[triggers]` in `wrangler.toml`): pays jobs whose poster stayed silent for 3 days (up to 100 per run) and settles finished points days. Both are also done lazily when the screens open, so a missed run only delays things. Tutor applications are still auto-approved when the tutor opens the Teach screen. Before the switch, run the old-database "tasks" money query from `docs/DEPLOY_CHECKLIST.md`.

## Manual drafts (classrooms)
- A verified (approved) tutor can keep private drafts of a lesson, classwork, test or homework inside a classroom they teach: Classroom → Saved drafts. Write with the formatting buttons, paste text (pasted HTML is converted to plain lesson-format text, so scripts and links are dropped), or import a `.txt`, `.md`, `.docx` or `.pdf` (max 5 MB; text is read in the browser). Drafts autosave and can be posted to the class, which creates the real post and removes the draft.
- Backend: `firebase/drafts.ts` (collection `classDrafts`), endpoints `class/draft_list`, `class/draft_save`, `class/draft_delete`, `class/draft_publish`. Every call re-checks that the user is an approved tutor of that classroom and the draft's author; students, unverified tutors and admins are refused.
- Shared rules: `helpers/draftRules.tsx`. Tests: `npx tsx firebase/test/drafts.test.ts`.

## Text live classroom
- Classroom tutors can start and end one text session at a time. Enrolled students can send questions and comments while it is live; ended sessions move to the dated class history shelf, where members can open and close read-only conversations. Manual drafts and Tutor Assistant continue to use their existing workflows.
- The Worker stores sessions and messages under `classLiveRooms/{classId}`; each request checks classroom access. Realtime notifications refresh open classrooms, with periodic refresh as a fallback. Tests: `npx tsx firebase/test/classLive.test.ts`.
- Dashboard sections and open classrooms/lessons use URL query parameters, so refresh and browser navigation restore them. Classroom and lesson APIs still check access; unsaved form contents are not stored in the URL.
