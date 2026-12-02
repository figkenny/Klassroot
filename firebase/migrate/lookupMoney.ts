// Prints one person's wallet, deposits and latest ledger rows (no secrets), to find out why money is missing.
//   KEY='<service account json>' EMAIL=someone@example.com npx tsx firebase/migrate/lookupMoney.ts
import { C } from "../collections";
import { makeCtx } from "../context";

async function main() {
  const j = JSON.parse(process.env.KEY ?? "{}");
  const email = (process.env.EMAIL ?? "").trim().toLowerCase();
  if (!j.project_id || !email) throw new Error("Set KEY and EMAIL");
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused" });
  const users = await ctx.fs.query<{ id: number; email: string; displayName: string }>(C.users, { where: [["emailLower", "==", email]], limit: 1 });
  if (!users.length) { console.log("No user with that email."); return; }
  const u = users[0].data;
  console.log(`user ${u.id} ${u.displayName}`);
  console.log("wallet:", JSON.stringify((await ctx.fs.get(`${C.wallets}/${u.id}`))?.data ?? null));
  const deps = await ctx.fs.query<Record<string, unknown>>(C.deposits, { where: [["userId", "==", u.id]], limit: 50 });
  console.log(`${deps.length} deposit(s):`);
  for (const d of deps) console.log("  ", d.data.reference, d.data.status, d.data.amountKobo, d.data.provider, String(d.data.createdAt));
  const led = await ctx.fs.query<Record<string, unknown>>(C.ledger, { where: [["userId", "==", u.id]], orderBy: [["createdAt", "desc"]], limit: 10 });
  console.log(`latest ${led.length} ledger row(s):`);
  for (const l of led) console.log("  ", l.data.kind, l.data.amountKobo, String(l.data.createdAt), l.data.note);
}
main().catch((e) => { console.error(e); process.exit(1); });
