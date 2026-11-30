import { db } from "../../helpers/db";
import { HttpError } from "../../helpers/HttpError";
import { runEndpoint } from "../../helpers/runEndpoint";
import { schema, type OutputType } from "./update_POST.schema";

export async function handle(request: Request) {
  return runEndpoint(request, { rule: "any", schema }, async (actor, input) => {
    if (input.username) {
      const taken = await db
        .selectFrom("userProfiles")
        .select("userId")
        .where((eb) => eb.fn("lower", ["username"]), "=", input.username)
        .where("userId", "<>", actor.id)
        .executeTakeFirst();
      if (taken) throw new HttpError(409, "That username is already taken");
    }

    const values = {
      username: input.username || null,
      phone: input.phone || null,
      state: input.state || null,
      location: input.location || null,
      bio: input.bio || null,
      occupation: input.occupation || null,
      experience: input.experience || null,
      skills: input.skills || null,
      languages: input.languages || null,
      showLocation: input.showLocation,
      showSkills: input.showSkills,
      showPhone: input.showPhone,
      updatedAt: new Date(),
    };

    try {
      await db.transaction().execute(async (trx) => {
        await trx
          .insertInto("userProfiles")
          .values({ userId: actor.id, ...values })
          .onConflict((oc) => oc.column("userId").doUpdateSet(values))
          .execute();
        await trx
          .updateTable("users")
          .set({ displayName: input.displayName, updatedAt: new Date() })
          .where("id", "=", actor.id)
          .execute();
      });
    } catch (e) {
      // race on the unique username index
      if (e instanceof Error && e.message.includes("user_profiles_username_uidx")) {
        throw new HttpError(409, "That username is already taken");
      }
      throw e;
    }
    return { ok: true } satisfies OutputType;
  });
}
