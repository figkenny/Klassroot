import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { learningOverview } from "../../helpers/study";
import type { OutputType } from "./overview_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => (await learningOverview(db, actor.id)) satisfies OutputType);
}