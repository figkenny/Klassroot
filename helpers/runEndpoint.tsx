import superjson from "superjson";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";
import { db } from "./db";
import { getServerUserSession } from "./getServerUserSession";
import { NotAuthenticatedError } from "./getSetServerSession";
import { HttpError } from "./HttpError";
import type { Actor } from "./Actor";

const fail = (status: number, message: string, code?: string) =>
  new Response(superjson.stringify(code ? { error: message, code } : { error: message }), { status });

export async function runEndpoint<I, O>(
  request: Request,
  opts: {
    rule: "any" | "worker" | "employer" | "member" | "admin" | "staff";
    schema?: ZodType<I, ZodTypeDef, unknown>;
  },
  fn: (actor: Actor, input: I) => Promise<O>
): Promise<Response> {
  try {
    const { user } = await getServerUserSession(request);
    const row = await db
      .selectFrom("users")
      .select("accountType")
      .where("id", "=", user.id)
      .executeTakeFirstOrThrow();
    const actor: Actor = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      accountType: row.accountType,
    };

    const isAdmin = actor.role === "admin";
    const allowed =
      opts.rule === "any" ||
      (opts.rule === "admin" && isAdmin) ||
      (opts.rule === "worker" && !isAdmin && actor.accountType === "worker") ||
      (opts.rule === "employer" && !isAdmin && actor.accountType === "employer") ||
      // every ordinary member, whichever account type (admins have their own pages)
      (opts.rule === "member" && !isAdmin) ||
      (opts.rule === "staff" && (isAdmin || actor.accountType === "employer"));
    if (!allowed) throw new HttpError(403, "You don't have access to this action");

    let input = undefined as I;
    if (opts.schema) {
      const raw =
        request.method === "GET"
          ? Object.fromEntries(new URL(request.url).searchParams)
          : superjson.parse(await request.text());
      input = opts.schema.parse(raw);
    }

    const output = await fn(actor, input);
    return new Response(superjson.stringify(output));
  } catch (e) {
    if (e instanceof NotAuthenticatedError) return fail(401, "Please log in");
    if (e instanceof HttpError) return fail(e.status, e.message, (e as { code?: string }).code);
    if (e instanceof ZodError) return fail(400, e.errors.map((x) => x.message).join(", "));
    console.error(e);
    return fail(500, "Something went wrong");
  }
}