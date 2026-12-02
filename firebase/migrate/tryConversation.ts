// Opens one chat conversation against the real database and prints what comes back (or the error).
//   KEY='<service account json>' ACTOR=1 WITH=2 npx tsx firebase/migrate/tryConversation.ts   (leave ACTOR/WITH empty to use a real conversation)
import { conversation, markConversationRead } from "../chat";
import { C } from "../collections";
import { makeCtx } from "../context";

async function main() {
  const j = JSON.parse(process.env.KEY ?? "{}");
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused" });
  let a = Number(process.env.ACTOR ?? "0"), w = Number(process.env.WITH ?? "0");
  const sample = await ctx.fs.query<Record<string, unknown>>(C.messages, { limit: 3 });
  console.log(`sample of messages: ${sample.length}`);
  for (const s of sample) console.log("  ", JSON.stringify({ id: s.data.id, senderId: s.data.senderId, recipientId: s.data.recipientId, pair: s.data.pair, hasParticipants: Array.isArray(s.data.participants) }));
  if (!a || !w) { if (!sample[0]) { console.log("no messages at all"); return; } a = Number(sample[0].data.senderId); w = Number(sample[0].data.recipientId); }
  const u = await ctx.fs.get<{ role: string }>(`${C.users}/${a}`);
  console.log(`actor ${a} with ${w}`);
  try {
    const r = await conversation(ctx, { id: a, role: u?.data.role ?? "user" }, w);
    console.log(`conversation: ${r.messages.length} message(s)`);
  } catch (e) { console.log("conversation ERROR", e instanceof Error ? e.message : String(e)); }
  try { await markConversationRead(ctx, { id: a, role: "user" }, w); console.log("markConversationRead ok"); }
  catch (e) { console.log("markConversationRead ERROR", e instanceof Error ? e.message : String(e)); }
}
main().catch((e) => { console.error(e); process.exit(1); });
