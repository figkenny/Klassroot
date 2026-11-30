import { sql } from "kysely";
import { db } from "./db";
import { HttpError } from "./HttpError";
import type { Actor } from "./Actor";

// Backend only. Customer service representatives ("agents") are ordinary members the admin has added to the support team.
export async function isSupportAgent(userId: number): Promise<boolean> {
  const row = await db.selectFrom("supportAgents").select("userId").where("userId", "=", userId).executeTakeFirst();
  return !!row;
}

// The agent with the fewest unresolved complaints right now (null when the team is empty).
export async function pickAgent(): Promise<number | null> {
  const row = await db
    .selectFrom("supportAgents")
    .select([
      "userId",
      sql<number>`(select count(*)::int from support_tickets t where t.assigned_to = support_agents.user_id and t.status <> 'resolved')`.as("load"),
    ])
    .orderBy("load")
    .orderBy("userId")
    .limit(1)
    .executeTakeFirst();
  return row?.userId ?? null;
}

// Who is looking: an admin, a support agent, or neither.
export async function getDeskAccess(actor: Actor) {
  const isAdmin = actor.role === "admin";
  const isAgent = !isAdmin && (await isSupportAgent(actor.id));
  return { isAdmin, isAgent, isStaff: isAdmin || isAgent };
}

export async function requireStaff(actor: Actor) {
  const a = await getDeskAccess(actor);
  if (!a.isStaff) throw new HttpError(403, "This area is for the customer support team.");
  return a;
}