# Deploy checklist (Firebase + Cloudflare)

All 269 endpoints are ported. Do this on your own computer. Keep klassroot.com on Floot until step 10.
Suggested split for the 2 days: **Day 1 = steps 1 to 8** (everything works on a test address), **Day 2 = steps 9 to 11** (switch over).

**Day 1: get everything ready**

1. **Firebase**: in the `klassroot` project, create a service account (Project settings → Service accounts → Generate key). Keep the JSON private. Also turn Firestore on in production mode if it isn't already.
2. **Rules and indexes**: `firebase deploy --only firestore` (deploys `firestore.rules` and `firestore.indexes.json`; no billing plan is needed for this). Wait until every index says "Enabled" (can take several minutes).
3. **Cloudflare**: use the Workers **Paid** plan (needed for the live-channel Durable Object). Create the file bucket once: `npx wrangler r2 bucket create klassroot-files`.
4. **Export the old data**: `DATABASE_URL='<old database address>' ./firebase/migrate/export.sh ./export` (the folder is private and git-ignored). Run the "open tasks money" query below first.
5. **Check it**: set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, then `npx tsx firebase/migrate/cli.ts ./export --dry-run`. Fix every problem it lists.
6. **Import**: `npx tsx firebase/migrate/cli.ts ./export`. It ends with "All N wallets match". If it prints MISMATCHES, stop and send them to me.
7. **Secrets in Cloudflare** (`npx wrangler secret put NAME`, one by one):
   - Required: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `JWT_SECRET` (a NEW long random value; everyone is signed out once), `PAYSTACK_SECRET_KEY` (the rotated key), `ADMIN_SETUP_KEY`, `RESEND_API_KEY`.
   - Needed for the AI features (Tutor Assistant, photo/video checks, quiz question drafting): `ANTHROPIC_API_KEY`. Without it, photos and videos are refused.
   - Optional: `FLUTTERWAVE_SECRET_KEY`, `OPENAI_API_KEY` (video pictures), `ANDROID_KEYSTORE_B64` and `ANDROID_KEY_PASSWORD` (the Android key download), `AI_MODEL`.
8. **Build and deploy to a test address**: `npm install && npm run build && npx wrangler deploy`. (Or connect the GitHub repo in Cloudflare: Workers & Pages → Create → Import a repository, branch `main`, build command `npm run build`, deploy command `npx wrangler deploy`.) Test at `klassroot.klassroot.workers.dev` with real accounts: sign in, deposit, transfer, withdraw (small amounts), open chat in two browsers (live messages), run a small test quiz.

**Day 2: switch over**

9. **Last sync**: freeze Floot (tell users, or switch it to maintenance), export and import once more so the new database has the latest data. Check "All N wallets match" again.
10. **Move the domain**: klassroot.com must use Cloudflare's name servers (Cloudflare dashboard → Add a site → follow the steps at your domain registrar). Then Workers → klassroot → Settings → Domains & Routes → Add custom domain `klassroot.com` (and `www.klassroot.com`). Keep your Resend / email DNS records when Cloudflare copies the old ones.
11. **Paystack**: set the webhook URL to `https://klassroot.com/_api/paystack/webhook`. Make one small test deposit.

Keep Floot untouched for a week as the way back (point the domain back if needed).

## Before the switch: old "tasks" money
Micro-tasks are switched off, but tasks that were funded earlier may still hold money. Run in the old database:
`select count(*), coalesce(sum(price_kobo * slots_total),0) from tasks where status <> 'closed';`
It must be 0 (close any open task from the old admin first). The new Worker has no task data.

## Known differences from Floot
- Large admin backups: the admin Backup button exports up to 5,000 rows per table; use `export.sh` for a complete copy.
- Live chat/online dots run through one Durable Object; no setup beyond the Paid plan.
- Realtime, scheduled jobs (hourly) and everything else are ready in code but have only been tested against an in-memory test database, never real Firebase/Paystack/R2/AI. Expect to fix small things during the Day 1 tests; send me any error text.

## Sign-in on the free Cloudflare plan (no payment needed)
The free plan only allows ~10 ms of work per request; checking an old-style (bcrypt) password takes ~100 ms, so login would fail. So passwords are checked by Firebase Auth instead.
1. Firebase console → Build → Authentication → Get started → Sign-in method → turn on **Email/Password**.
2. Firebase console → Project settings → General → copy the **Web API key** (it is not secret).
3. In Cloudflare add the variable `FIREBASE_API_KEY` with that key.
4. GitHub → Actions → **Move passwords to Firebase Auth** → run "check", then "move". Everybody keeps their current password.
Until step 3 is done the app keeps using the old way (works on a paid plan only).

## Tutor Assistant and chat photo check (AI)
Use **Google Gemini** (free tier): get a key at aistudio.google.com/apikey and save it as the GitHub secret `GEMINI_API_KEY`, then run "Deploy to Cloudflare". (Or `ANTHROPIC_API_KEY` for Claude. If both are set, Gemini is used.)
