import { db } from "../../helpers/db";
import { getAliases, shownAvatar, shownName } from "../../helpers/aliases";
import { runEndpoint } from "../../helpers/runEndpoint";
import { tutorStage } from "../../helpers/tutorRules";
import type { InviteRole, OutputType } from "./network_GET.schema";

// Shows the member who invited them and the people they invited, with each person's role.
// Only the public name, photo and role are shown (never email or phone); private identities and the admin's name are respected.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any" }, async (actor) => {
    const viewerRole = actor.role;

    const invitees = await db
      .selectFrom("referrals")
      .innerJoin("users as u", "u.id", "referrals.referredId")
      .leftJoin("tutorApplications as t", "t.userId", "referrals.referredId")
      .select(["u.id", "u.role", "u.displayName", "u.avatarUrl", "referrals.createdAt", "t.status", "t.grandfathered", "t.trainingPassedAt", "t.feePaidAt"])
      .where("referrals.referrerId", "=", actor.id)
      .orderBy("referrals.id", "desc")
      .limit(300)
      .execute();

    const inviter = await db
      .selectFrom("referrals")
      .innerJoin("users as u", "u.id", "referrals.referrerId")
      .leftJoin("tutorApplications as t", "t.userId", "referrals.referrerId")
      .select(["u.id", "u.role", "u.displayName", "u.avatarUrl", "referrals.createdAt", "t.status", "t.grandfathered", "t.trainingPassedAt", "t.feePaidAt"])
      .where("referrals.referredId", "=", actor.id)
      .executeTakeFirst();

    const aliases = await getAliases([...invitees.map((i) => i.id), ...(inviter ? [inviter.id] : [])]);

    const roleOf = (r: { role: string; status: string | null; grandfathered: boolean | null; trainingPassedAt: Date | null; feePaidAt: Date | null }): InviteRole => {
      if (r.role === "admin") return "klassroot";
      const stage = tutorStage(r.status ? { status: r.status, grandfathered: r.grandfathered ?? false, trainingPassedAt: r.trainingPassedAt, feePaidAt: r.feePaidAt } : null);
      if (stage === "active") return "tutor";
      if (stage === "training" || stage === "fee") return "tutor_training";
      if (stage === "pending") return "applicant";
      return "member";
    };
    const shape = (r: (typeof invitees)[number]) => ({
      name: shownName(aliases, r, viewerRole),
      role: roleOf(r),
      avatarUrl: shownAvatar(aliases, r, viewerRole),
      joinedAt: new Date(r.createdAt).toISOString(),
    });

    const items = invitees.map(shape);
    return {
      invitedBy: inviter ? shape(inviter) : null,
      invitees: items,
      counts: {
        total: items.length,
        tutors: items.filter((i) => i.role === "tutor" || i.role === "tutor_training").length,
        members: items.filter((i) => i.role === "member" || i.role === "applicant").length,
      },
    } satisfies OutputType;
  });
}
