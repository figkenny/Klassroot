import { db } from "../../helpers/db";
import { runEndpoint } from "../../helpers/runEndpoint";
import { listLessonAttempts } from "../../helpers/study";
import { schema, type OutputType } from "./attempts_GET.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => ({ attempts: await listLessonAttempts(db, actor.id, input) }) satisfies OutputType);
}