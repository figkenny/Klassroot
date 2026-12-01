# Klassroot on Firebase (work in progress)

Branch `firebase-migration`. The live app is still the Floot version; nothing here changes it.

Architecture: website and `/_api/*` run as one Cloudflare Worker (`worker/index.ts`); data lives in Firestore (project `klassroot`);
secrets live in Cloudflare. See `docs/FIREBASE_MIGRATION_PLAN.md` and `docs/FIRESTORE_DATA_DESIGN.md`.

## Done (Phase 2)
- `firebase/firestore.ts`: Firestore web-API client (read, query, sums/counts, writes, transactions with retry, service-account sign-in).
- `firebase/session.ts`, `firebase/auth.ts`, `firebase/runEndpoint.ts`: session cookie, sign-in check, endpoint rules ("any", "member", "admin"...).
- `firebase/endpoints/auth.ts`: login (with the 5-wrong-passwords lock), session, logout.
- `worker/index.ts` + `wrangler.toml`: routes `/_api/*` and serves the built website.
- `firestore.rules` (no browser access), `firestore.indexes.json`, `firebase.json`.
- Tests: `firebase/test/auth.test.ts` (12 tests against an in-memory Firestore stand-in).

## Not done yet
- Registration, password reset, and the other ~265 endpoints (routes return 501 "Not ported to Firebase yet").
- Money core (wallets, ledger, deposits, withdrawals), then classes, courses, exams, chat, quizzes, admin.
- Files (Firebase Storage), live updates, background tasks, email, AI.
- Data export from Floot and import into Firestore, with balance checks.

## Secrets needed in Cloudflare (names only; never commit values)
FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, JWT_SECRET, PAYSTACK_SECRET_KEY, FLUTTERWAVE_SECRET_KEY, ADMIN_SETUP_KEY

## Things to know
- Password checking (bcrypt) needs more CPU than Cloudflare's free Workers plan allows (10 ms). Use the Workers Paid plan.
- Turn on Firestore's time-to-live (TTL) for `sessions.expiresAt` (`firebase deploy --only firestore`).
- Sign-in expects each user document to have `emailLower`, `id` (old numeric ID), and a matching `userSecrets/{id}` document with `passwordHash`; the data import will create these.

## Run the tests
The test bundle swaps in small stand-ins for `jose`, `bcryptjs` and `superjson` when the package registry is unreachable:
`esbuild firebase/test/auth.test.ts --bundle --platform=node --format=esm --alias:superjson=./firebase/test/shims/superjson.ts --alias:bcryptjs=./firebase/test/shims/bcryptjs.ts --alias:jose=./firebase/test/shims/jose.ts --outfile=/tmp/t.mjs && node /tmp/t.mjs`
(With the real packages installed, `npx tsx firebase/test/auth.test.ts` works.)
