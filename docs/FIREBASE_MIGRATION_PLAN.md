# Klassroot: Floot to Firebase migration plan

Prepared 1 December 2026 from the exported source code. Nothing in the live app has been changed. Time and cost figures are rough estimates, not quotes.

## 1. Goal and the one decision that matters

Move Klassroot off Floot onto Firebase. Klassroot handles money (wallets, deposits, withdrawals, commissions, exam fees), so the database choice decides how risky this is.

| Option | What it means | Risk to balances | Effort (rough) |
|---|---|---|---|
| A. Firebase + SQL database (recommended) | Hosting and Cloud Functions on Firebase; keep Postgres (Cloud SQL via Firebase Data Connect, or an outside Postgres) | Low: queries and transactions keep working | 1 to 3 weeks |
| B. Firebase + Firestore | Rewrite all data access for Firestore | High: no joins, different transaction rules, 47 row locks and 69 transactions to redesign | Several weeks |

Recommendation: Option A.

## 2. What the app uses today

- 269 server endpoints (admin 78, class 22, course 20, tutor 10, group 10, chat 10, support 8, study 8, jobs 8, and 20 smaller groups)
- 100 database tables on Postgres; 69 places use transactions, 47 lock rows, 82 use hand-written SQL
- Floot services: file storage (24 files), live updates (14), AI (4), background tasks (3), email (2)
- Background tasks: `autoApproveTutorApplication`, `reviewTutorApplication`. No recurring schedules are configured.
- Login uses the app's own sign-in (JWT), not a Floot-only login

## 3. Mapping

| Today (Floot) | Firebase / replacement | Notes |
|---|---|---|
| Web pages (React) | Firebase Hosting | Build with Vite and deploy `dist` |
| 269 endpoints | Cloud Functions (2nd gen) | Simplest: one HTTPS function running all routes behind `/_api/*`, keeping the existing handler code |
| Postgres | Cloud SQL (Postgres) or outside Postgres | Keep the existing query code; change only the connection |
| `@floot/storage` | Firebase Storage | Public and private files; replace upload and signed-URL helpers |
| `@floot/realtime` | Firestore listeners or Realtime Database | Small message channel only; data stays in SQL |
| `@floot/queueTask` | Cloud Tasks | Only 2 tasks to move |
| `@floot/email` | SendGrid or Resend | Firebase has no email service |
| `@floot/ai` (assistant, video studio) | Gemini through Vertex AI, or another provider's API key | Image and text calls need a new client; costs change |
| Environment secrets | Secret Manager | Never stored in the repository |

## 4. Order of work

1. **Prepare.** Create the Firebase project (Blaze plan) and a separate staging project. Set up Secret Manager. Create a staging database.
2. **Abstract Floot services.** Replace each `@floot/*` import with a small local module (`storage`, `realtime`, `queue`, `email`, `ai`) so the rest of the code does not change.
3. **Port the server.** Run the endpoints in one Cloud Function. Point the code at the new database.
4. **Port services.** Storage, live updates, queues, email, AI, in that order.
5. **Move the data.** Export the Floot database, load it into staging, and compare row counts and every user's wallet balance.
6. **Test on staging.** Sign-up, sign-in, deposits, withdrawals, class and course payments, exams, certificates, referrals and commissions, tutor applications, news and the Video studio.
7. **Cut over.** Announce a short pause. Freeze Floot, take a final data copy, load it, switch the domain (klassroot.com) to Firebase Hosting, then re-test.
8. **Keep a fallback.** Leave the Floot app and its final backup in place for a few weeks.

## 5. Risks and how to reduce them

- **Wrong balances.** Compare totals before and after; keep the final Floot backup.
- **Payments.** Move the Paystack webhook address only at cutover; test with small amounts on staging first.
- **Downtime.** A short announced pause keeps deposits and withdrawals consistent.
- **Cost.** Firebase Functions requires the pay-as-you-go plan; a managed Postgres has a monthly cost even with no users. Compare against the current Floot bill before committing.
- **Secrets.** The exported source included a real `env.json`. Rotate the database, login, Paystack, Flutterwave and admin setup keys after the move.
- **AI behaviour.** Prompts may need small changes on a different model.

## 6. What I need to start

1. A Firebase project with the Blaze plan.
2. The database decision (Option A recommended).
3. A safe way to provide secrets (Secret Manager, not chat).
4. Confirmation that a short pause during cutover is acceptable.

Work would be committed to a branch of the private GitHub repository `figkenny/Klassroot`; deployment to Firebase would be run by you or a helper with access to the Firebase project.
