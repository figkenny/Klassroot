import superjson from "superjson";
import { db } from "../helpers/db";
import type { OutputType } from "./claim_GET.schema";

export async function handle(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const invite = token
    ? await db
        .selectFrom("invites")
        .select(["displayName", "email"])
        .where("token", "=", token)
        .where("claimedUserId", "is", null)
        .executeTakeFirst()
    : undefined;
  if (!invite) {
    return new Response(superjson.stringify({ error: "This invite link is invalid or already used" }), { status: 404 });
  }
  return new Response(superjson.stringify(invite satisfies OutputType));
}