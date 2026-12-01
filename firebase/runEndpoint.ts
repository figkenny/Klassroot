import superjson from "superjson";
import { ZodError, type ZodType, type ZodTypeDef } from "zod";
import type { Actor } from "../helpers/Actor";
import { HttpError } from "../helpers/HttpError";
import { getServerUserSession } from "./auth";
import type { Ctx } from "./context";
import { FirestoreError } from "./firestore";
import { NotAuthenticatedError } from "./session";

const fail = (status: number, message: string, code?: string) =>
  new Response(superjson.stringify(code ? { error: message, code } : { error: message }), { status });

// The Worker version of helpers/runEndpoint: same rules ("any", "member", "admin", ...), same replies, but the sign-in check
// and the data come from Firestore through `ctx` instead of the SQL database.
export async function runEndpoint<I, O>(
  request: Request,
  ctx: Ctx,
  opts: { rule: "any" | "worker" | "employer" | "member" | "admin" | "staff"; schema?: ZodType<I, ZodTypeDef, unknown> },
  fn: (actor: Actor, input: I) => Promise<O>
): Promise<Response> {
  try {
    const { user } = await getServerUserSession(request, ctx);
    const actor: Actor = { id: user.id, email: user.email, displayName: user.displayName, role: user.role, accountType: user.accountType };
    const isAdmin = actor.role === "admin";
    const allowed =
      opts.rule === "any" ||
      (opts.rule === "admin" && isAdmin) ||
      (opts.rule === "worker" && !isAdmin && actor.accountType === "worker") ||
      (opts.rule === "employer" && !isAdmin && actor.accountType === "employer") ||
      (opts.rule === "member" && !isAdmin) ||
      (opts.rule === "staff" && (isAdmin || actor.accountType === "employer"));
    if (!allowed) throw new HttpError(403, "You don't have access to this action");

    let input = undefined as I;
    if (opts.schema) {
      const raw = request.method === "GET" ? Object.fromEntries(new URL(request.url).searchParams) : superjson.parse(await request.text());
      input = opts.schema.parse(raw);
    }
    return new Response(superjson.stringify(await fn(actor, input)));
  } catch (e) {
    if (e instanceof NotAuthenticatedError) return fail(401, "Please log in");
    if (e instanceof HttpError) return fail(e.status, e.message, (e as { code?: string }).code);
    if (e instanceof ZodError) return fail(400, e.errors.map((x) => x.message).join(", "));
    if (e instanceof FirestoreError) console.error("Firestore error", e.status, e.code, e.message);
    else console.error(e);
    return fail(500, "Something went wrong");
  }
}
