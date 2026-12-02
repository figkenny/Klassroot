// Work that should happen on a timer instead of waiting for someone to open a screen. Each step is safe to repeat and is
// also run lazily by the screens, so a missed run only delays things.
import { C } from "./collections";
import type { Ctx } from "./context";
import { settleDueJobs } from "./jobs";
import { settleKpDays } from "./kp";
import { sweepTutorApplications } from "./tutor";
import { dailyChannelPost } from "./telegram";

export async function runScheduled(ctx: Ctx): Promise<{ failed: string[] }> {
  const failed: string[] = [];
  const step = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { failed.push(name); console.error(`scheduled ${name} failed`, e); }
  };
  // settleDueJobs pays at most 20 per call; a few rounds clear a backlog
  await step("jobs", async () => { for (let i = 0; i < 5; i++) await settleDueJobs(ctx); });
  await step("kp", () => settleKpDays(ctx));
  // expired login sessions (Firestore's own automatic deletion needs a billing plan, so we clear them here)
  await step("sessions", async () => {
    for (let i = 0; i < 5; i++) {
      const old = await ctx.fs.query(C.sessions, { where: [["expiresAt", "<", new Date()]], limit: 400 });
      if (old.length === 0) break;
      await ctx.fs.commit(old.map((d) => ({ type: "delete" as const, path: d.path })));
    }
  });
  await step("tutors", () => sweepTutorApplications(ctx));
  // the Telegram channel's daily Klassroot post (only acts once a day, at about 9am Nigeria time)
  await step("telegram", async () => { await dailyChannelPost(ctx); });
  return { failed };
}

// the every-few-minutes timer: only the tutor review / auto-approval step
export async function runFrequent(ctx: Ctx): Promise<{ failed: string[] }> {
  try { await sweepTutorApplications(ctx); return { failed: [] }; } catch (e) { console.error("scheduled tutors failed", e); return { failed: ["tutors"] }; }
}
