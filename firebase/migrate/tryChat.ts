// Runs the chat people list/search for one member against the real database and prints what comes back (or the error).
//   KEY='<service account json>' ACTOR=2 Q=ada npx tsx firebase/migrate/tryChat.ts
import { chatPeople } from "../chat";
import { C } from "../collections";
import { makeCtx } from "../context";

async function main() {
  const j = JSON.parse(process.env.KEY ?? "{}");
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused" });
  const id = Number(process.env.ACTOR ?? "0");
  const u = await ctx.fs.get<{ role: string; displayName: string }>(`${C.users}/${id}`);
  if (!u) throw new Error("No such member id");
  for (const q of ["", process.env.Q ?? "a"]) {
    const t = Date.now();
    try {
      const r = await chatPeople(ctx, { id, role: u.data.role }, q);
      console.log(`q="${q}": ${r.people.length} people, total members ${r.totalMembers}, unread ${r.totalUnread}, ${Date.now() - t} ms`);
      console.log("  first:", r.people.slice(0, 5).map((p) => p.displayName).join(", "));
    } catch (e) {
      console.log(`q="${q}": ERROR ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
