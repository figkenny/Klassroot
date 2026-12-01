// Usage (on your computer, with the Firebase secrets in your environment):
//   FIREBASE_PROJECT_ID=klassroot FIREBASE_CLIENT_EMAIL=... FIREBASE_PRIVATE_KEY=... \
//   npx tsx firebase/migrate/cli.ts ./export --dry-run      # reads and checks the files only
//   npx tsx firebase/migrate/cli.ts ./export                # writes to Firestore, then checks every wallet
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Firestore } from "../firestore";
import { buildPlan, verifyImport, writePlan, type Tables } from "./import";

const NAMES = ["users", "userPasswords", "ledgerEntries", "deposits", "withdrawals", "walletTransfers", "bankAccounts", "referrals", "financeTeam", "supportAgents", "tutorApplications", "fraudFlags", "appSettings", "classrooms", "classroomEnrollments", "courses", "courseEnrollments", "courseLessons", "lessonProgress", "certificates", "kpLedger", "kpLocks", "tutorRecruitCommissions", "giftVouchers", "voucherCashouts", "refundRequests", "examAttempts", "inviteTouches", "inviteCommissions", "jobs", "jobBids", "quizCompetitions", "quizEntries", "quizAttempts", "quizQuestions", "quizRounds", "quizMatches", "quizBrackets", "quizRankings", "pqQuestions", "pqAttempts", "pqSubscriptions", "courseQuestions", "courseOutcomes", "lessonOutcomes", "lessonQuizQuestions", "courseReviews", "classroomPosts", "classroomAttachments", "classroomAssessments", "classroomQuestions", "classroomComments", "classroomAttempts", "classroomPostReads", "userProfiles", "reviews", "kpCredibility", "notifications", "newsPosts", "services", "tutorProfiles", "supportTickets", "ticketMessages", "financeCases", "financeCaseMessages", "lessonQuizAttempts", "lessonQuizAnswers", "reviewCards", "staffAliases", "chatGroups", "chatGroupMembers", "groupMessages", "groupMessageReactions", "messages", "messageReactions", "chatReports", "kpDays", "ownerWithdrawals", "invites", "newsPictures", "quizDraws", "quizSponsorships"] as const;

async function main() {
  const dir = process.argv[2];
  const dry = process.argv.includes("--dry-run");
  if (!dir) throw new Error("Give the folder with the exported JSON files, e.g. ./export");
  const tables: Tables = {};
  for (const n of NAMES) {
    const f = join(dir, `${n}.json`);
    if (existsSync(f)) tables[n] = JSON.parse(readFileSync(f, "utf8"));
    else console.warn(`(no ${n}.json, skipped)`);
  }
  const plan = buildPlan(tables);
  console.log("Documents to write:", plan.counts);
  if (plan.problems.length) console.log(`\n${plan.problems.length} problem(s) to look at:\n- ${plan.problems.slice(0, 50).join("\n- ")}`);
  if (dry) return console.log("\nDry run: nothing was written.");
  const env = { FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID!, FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL!, FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, "\n") };
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) throw new Error("Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY first");
  const fs = new Firestore(env);
  await writePlan(fs, plan, { onProgress: (d, t) => process.stdout.write(`\rwritten ${d}/${t}`) });
  console.log("\nChecking every wallet against its history...");
  const v = await verifyImport(fs, plan);
  console.log(v.ok ? `All ${v.walletsChecked} wallets match.` : `MISMATCHES:\n- ${v.mismatches.join("\n- ")}`);
  process.exit(v.ok ? 0 : 1);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
