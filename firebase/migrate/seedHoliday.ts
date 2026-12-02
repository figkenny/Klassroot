// Copies the 3 holiday programmes from Floot into Firestore (once; does nothing if programmes already exist).
import { C } from "../collections";
import { makeCtx } from "../context";
import { saveProgram } from "../holiday";
const P = [
  { title: "Computer & Typing Skills", description: "Live online lessons on using a computer with confidence: fast typing, files and folders, Microsoft Word, email and staying safe online. Children finish with a typing certificate. Needs a laptop or desktop computer.", ageMin: 7, ageMax: 12, startDate: "2026-12-15", endDate: "2027-01-02", schedule: "Mon, Wed & Fri, 10am–11:30am", priceKobo: 1500000, seats: 25 },
  { title: "Coding with Scratch: Make Your Own Games", description: "Children build animations and simple games in Scratch while learning the ideas behind coding: steps, loops and decisions. Taught live online; each child shows their game on the last day. Needs a laptop or desktop computer.", ageMin: 8, ageMax: 14, startDate: "2026-12-15", endDate: "2027-01-02", schedule: "Tue & Thu, 10am–12pm", priceKobo: 2500000, seats: 20 },
  { title: "Graphic Design with Canva", description: "Design flyers, social media posts and birthday cards with Canva, taught live online. Works on a laptop, tablet or phone.", ageMin: 12, ageMax: 17, startDate: "2026-12-16", endDate: "2026-12-30", schedule: "Tue, Thu & Sat, 4pm–6pm", priceKobo: 2000000, seats: 30 },
];
async function main() {
  const j = JSON.parse(process.env.KEY ?? "{}");
  const ctx = makeCtx({ FIREBASE_PROJECT_ID: j.project_id, FIREBASE_CLIENT_EMAIL: j.client_email, FIREBASE_PRIVATE_KEY: j.private_key, JWT_SECRET: "unused" });
  if ((await ctx.fs.query(C.holidayPrograms, { limit: 1 })).length) return console.log("Holiday programmes already exist; nothing to do.");
  const admin = (await ctx.fs.query<{ id: number }>(C.users, { where: [["role", "==", "admin"]], limit: 1 }))[0];
  if (!admin) throw new Error("No admin account found");
  for (const p of P) {
    const r = await saveProgram(ctx, { id: admin.data.id }, { ...p, description: p.description, mode: "online", venue: "Live online class on Klassroot", whatsappLink: "", classLink: "", active: true });
    console.log("created", r.id, p.title, "channel", r.classroomId);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
