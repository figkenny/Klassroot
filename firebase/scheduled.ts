// Work that should happen on a timer instead of waiting for someone to open a screen. Each step is safe to repeat and is
// also run lazily by the screens, so a missed run only delays things.
import type { Ctx } from "./context";
import { settleDueJobs } from "./jobs";
import { settleKpDays } from "./kp";

export async function runScheduled(ctx: Ctx): Promise<{ failed: string[] }> {
  const failed: string[] = [];
  const step = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { failed.push(name); console.error(`scheduled ${name} failed`, e); }
  };
  // settleDueJobs pays at most 20 per call; a few rounds clear a backlog
  await step("jobs", async () => { for (let i = 0; i < 5; i++) await settleDueJobs(ctx); });
  await step("kp", () => settleKpDays(ctx));
  return { failed };
}
