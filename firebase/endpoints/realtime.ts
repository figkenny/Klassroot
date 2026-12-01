import { schema as lastSeenSchema } from "../../endpoints/_realtime/lastseen_POST.schema";
import type { Ctx } from "../context";
import { realtimeLastSeen, realtimeToken } from "../realtime";
import { runEndpoint } from "../runEndpoint";

export const tokenPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any" }, (a) => realtimeToken(ctx, a, r));
export const lastSeenPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "any", schema: lastSeenSchema }, (a, i) => realtimeLastSeen(ctx, a, i));
// Browsers can't publish directly: the server publishes after it has done the work (a chat message, a board post). Left closed, as before.
export const sendPost = async (_r: Request, _ctx: Ctx) => new Response(JSON.stringify({ error: "realtime send is disabled" }), { status: 501, headers: { "Content-Type": "application/json" } });
