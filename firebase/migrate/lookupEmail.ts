// Shows the saved email and role of one member, and which accounts are admins (to debug where reset emails go).
import { C } from "../collections";
import { makeCtx } from "../context";
async function main() {
  const j = JSON.parse(process.env.KEY ?? "{}");
  const email = (process.env.EMAIL ?? "").trim().toLowerCase();
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused" });
  const users = await ctx.fs.query<{ id: number; email: string; emailLower: string; role: string; displayName: string }>(C.users, { where: [["emailLower", "==", email]], limit: 5 });
  console.log(`${users.length} user(s) with emailLower=${email}`);
  for (const u of users) console.log("  ", u.data.id, u.data.displayName, "role=", u.data.role, "saved email=", u.data.email);
  const admins = await ctx.fs.query<{ id: number; email: string; displayName: string }>(C.users, { where: [["role", "==", "admin"]], limit: 10 });
  console.log(`${admins.length} admin(s):`);
  for (const a of admins) console.log("  ", a.data.id, a.data.displayName, a.data.email);
}
main().catch((e) => { console.error(e); process.exit(1); });
