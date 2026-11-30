import { db } from "../../helpers/db";
import { getInviteBps } from "../../helpers/inviteCommission";
import { runEndpoint } from "../../helpers/runEndpoint";
import type { OutputType } from "./invite_setting_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "admin" }, async () => ({ percent: (await getInviteBps(db)) / 100 }) satisfies OutputType);
}