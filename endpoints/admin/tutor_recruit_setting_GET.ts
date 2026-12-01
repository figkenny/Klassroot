import { db } from "../../helpers/db";
import { getRecruitBps } from "../../helpers/tutorRecruit";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./tutor_recruit_setting_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => ({ percent: (await getRecruitBps(db)) / 100 }) satisfies OutputType);
}
