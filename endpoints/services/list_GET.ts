import { db } from "../../helpers/db";
import { publicName } from "../../helpers/publicName";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./list_GET.schema";

const PAGE = 20;

// Active services anyone can hire, or (scope "mine") everything the caller has offered.
export async function handle(request: Request) {
  return runEndpoint(request, { rule: "member", schema }, async (actor, input) => {
    let q = db.selectFrom("services").selectAll();
    if (input.scope === "mine") q = q.where("providerId", "=", actor.id);
    else q = q.where("active", "=", true);
    if (input.category) q = q.where("category", "=", input.category);
    if (input.q) {
      const like = `%${input.q.replace(/[%_\\]/g, "")}%`;
      q = q.where((eb) => eb.or([eb("title", "ilike", like), eb("description", "ilike", like)]));
    }
    const rows = await q
      .orderBy("id", "desc")
      .limit(PAGE + 1)
      .offset((input.page ?? 0) * PAGE)
      .execute();
    const page = rows.slice(0, PAGE);
    const ids = Array.from(new Set(page.map((s) => s.providerId)));
    const users = ids.length ? await db.selectFrom("users").select(["id", "displayName", "role"]).where("id", "in", ids).execute() : [];
    const services = page.map((s) => {
      const u = users.find((x) => x.id === s.providerId);
      return {
        id: s.id,
        title: s.title,
        description: s.description,
        category: s.category,
        priceKobo: s.priceKobo,
        deliveryHours: s.deliveryHours,
        active: s.active,
        providerId: s.providerId,
        providerName: u ? publicName(u, actor.role) : "Member",
        isMine: s.providerId === actor.id,
      };
    });
    return { services, hasMore: rows.length > PAGE } satisfies OutputType;
  });
}
