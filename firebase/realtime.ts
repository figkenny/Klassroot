// Live "something changed" pushes (a new post on a class board, a new message). The live channel is built in the realtime phase
// (Durable Objects on Cloudflare); until then this does nothing and screens refresh the next time they load or poll.
import type { Ctx } from "./context";

export async function publish(_ctx: Ctx, _channel: string, _payload: unknown): Promise<void> {
  /* realtime phase */
}
export const channels = { classroom: (id: number) => `classroom:${id}`, user: (id: number | string) => `user:${id}` };
