# Deploy checklist (Firebase + Cloudflare)

Do this on your own computer. Keep klassroot.com on Floot until step 8.

1. **Firebase**: in the `klassroot` project, create a service account (Project settings → Service accounts → Generate key). Keep the JSON private.
2. **Rules and indexes**: `firebase deploy --only firestore` (deploys `firestore.rules`, `firestore.indexes.json`, and the sessions time-to-live). Wait until every index says "Enabled".
3. **Export the old data**: `DATABASE_URL='<old database address>' ./firebase/migrate/export.sh ./export` (the folder is private and git-ignored).
4. **Check it**: set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, then `npx tsx firebase/migrate/cli.ts ./export --dry-run`. Fix every problem it lists.
5. **Import**: `npx tsx firebase/migrate/cli.ts ./export`. It ends with "All N wallets match". If it prints MISMATCHES, stop and send them to me.
6. **Secrets in Cloudflare** (`wrangler secret put NAME`): FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, JWT_SECRET (a NEW long random value), PAYSTACK_SECRET_KEY (the rotated key), FLUTTERWAVE_SECRET_KEY, ADMIN_SETUP_KEY, RESEND_API_KEY. Use the Workers **Paid** plan.
7. **Build and deploy to a test address**: `npm install && npm run build && npx wrangler deploy`. Test at `klassroot-firebase.<your-name>.workers.dev` with real accounts: sign in, deposit, transfer, withdraw (small amounts).
8. **Switch over only when every endpoint you rely on is ported** (anything not ported answers "Not ported to Firebase yet"). Freeze Floot writes, run the export + import once more, then point klassroot.com at the Worker. Keep Floot untouched for a week as the way back.
9. **Paystack**: set the webhook URL to `https://klassroot.com/_api/paystack/webhook`.

## Before the switch: old "tasks" money
Micro-tasks are switched off, but tasks that were funded earlier may still hold money. Run in the old database:
`select count(*), coalesce(sum(price_kobo * slots_total),0) from tasks where status <> 'closed';`
It must be 0 (close any open task from the old admin first). The new Worker has no task data.

## Quiz and Past Questions
The player side is ported. Running a quiz (rounds, brackets, prizes) and managing the question bank are admin features and arrive with the admin group. Until then, do not run a live competition on the new site.
