// The rules of the live channel, kept apart from Cloudflare so they can be tested. The Durable Object (worker/realtimeHub.ts)
// only connects real sockets to this. Channel kinds:
//   "user:5", "classroom:9"  plain: get every message published to it
//   "__presence_in:X"        "I'm here in X" (announce only, receives nothing)
//   "__presence_of:X"        watch who is in X (snapshot, then join/leave); the roster is not visible to members
//   "__presence_batch_of:X"  same as presence_of (allowed by a presence_of grant)
//   "__presence:X"           everyone sees everyone (also counts as being in X)
export type HubSocket = {
  send(text: string): void;
  att: { userId: string; grants: string[]; subs: string[] };
  save(att: HubSocket["att"]): void;
};
export type HubStore = { get<T>(key: string): Promise<T | undefined>; put(key: string, v: unknown): Promise<void> };

const PRES = /^__presence(_in|_of|_batch_of)?:(.+)$/;
const parse = (ch: string) => {
  const m = PRES.exec(ch);
  return m ? { kind: (m[1] ?? "") as "" | "_in" | "_of" | "_batch_of", base: m[2] } : null;
};
const isMemberKind = (k: string) => k === "" || k === "_in";
const isObserverKind = (k: string) => k === "" || k === "_of" || k === "_batch_of";

export class HubCore {
  constructor(private sockets: () => HubSocket[], private store: HubStore, private now: () => number = () => Date.now()) {}

  private allowed(s: HubSocket, ch: string): boolean {
    if (s.att.grants.includes(ch)) return true;
    const p = parse(ch);
    return !!p && p.kind === "_batch_of" && s.att.grants.includes(`__presence_of:${p.base}`);
  }
  private members(base: string, skip?: HubSocket): string[] {
    const out = new Set<string>();
    for (const s of this.sockets()) if (s !== skip && (s.att.subs.includes(`__presence:${base}`) || s.att.subs.includes(`__presence_in:${base}`))) out.add(s.att.userId);
    return [...out];
  }
  private observers(base: string, skip?: HubSocket): HubSocket[] {
    return this.sockets().filter((s) => s !== skip && [`__presence:${base}`, `__presence_of:${base}`, `__presence_batch_of:${base}`].some((c) => s.att.subs.includes(c)));
  }
  private tell(s: HubSocket, channel: string, presence: Record<string, unknown>) {
    s.send(JSON.stringify({ channel, presence }));
  }
  private announce(base: string, change: "join" | "leave", userId: string, skip?: HubSocket) {
    const count = this.members(base, change === "leave" ? skip : undefined).length;
    for (const o of this.observers(base, skip)) {
      for (const ch of [`__presence:${base}`, `__presence_of:${base}`, `__presence_batch_of:${base}`]) {
        if (!o.att.subs.includes(ch)) continue;
        this.tell(o, ch, { type: change, userId, ...(ch.startsWith("__presence_batch_of") ? { count } : {}) });
      }
    }
  }

  subscribe(s: HubSocket, ch: string) {
    if (!this.allowed(s, ch)) return;
    const p = parse(ch);
    const was = p && isMemberKind(p.kind) ? this.members(p.base).includes(s.att.userId) : true;
    if (!s.att.subs.includes(ch)) s.save({ ...s.att, subs: [...s.att.subs, ch] });
    if (!p) return;
    if (isObserverKind(p.kind)) {
      const members = this.members(p.base);
      this.tell(s, ch, { type: "snapshot", members, ...(p.kind === "_batch_of" ? { count: members.length } : {}) });
    }
    if (isMemberKind(p.kind) && !was) this.announce(p.base, "join", s.att.userId, s);
  }

  async unsubscribe(s: HubSocket, ch: string) {
    if (!s.att.subs.includes(ch)) return;
    s.save({ ...s.att, subs: s.att.subs.filter((c) => c !== ch) });
    await this.afterLeaving(s, [ch], false);
  }
  // A socket closed: it no longer counts anywhere.
  async close(s: HubSocket) {
    await this.afterLeaving(s, s.att.subs, true);
  }
  private async afterLeaving(s: HubSocket, left: string[], closing: boolean) {
    const bases = new Set<string>();
    for (const ch of left) { const p = parse(ch); if (p && isMemberKind(p.kind)) bases.add(p.base); }
    const inBase = (o: HubSocket, base: string) => o.att.subs.includes(`__presence:${base}`) || o.att.subs.includes(`__presence_in:${base}`);
    for (const base of bases) {
      // still here through another connection, or through another channel on this one?
      if (this.sockets().some((o) => o !== s && o.att.userId === s.att.userId && inBase(o, base)) || (!closing && inBase(s, base))) continue;
      await this.store.put(`ls:${base}:${s.att.userId}`, Math.floor(this.now() / 1000));
      this.announce(base, "leave", s.att.userId, s);
    }
  }

  publish(ch: string, data: unknown): number {
    let n = 0;
    const text = JSON.stringify({ channel: ch, data });
    for (const s of this.sockets()) if (s.att.subs.includes(ch) && !PRES.test(ch)) { s.send(text); n++; }
    return n;
  }

  async lastSeen(base: string, userIds: string[]): Promise<Record<string, number>> {
    const here = new Set(this.members(base));
    const out: Record<string, number> = {};
    for (const id of userIds) {
      if (here.has(id)) continue;
      const t = await this.store.get<number>(`ls:${base}:${id}`);
      if (t) out[id] = t;
    }
    return out;
  }
}
