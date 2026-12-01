// The Durable Object behind the live channel. One hub holds every open browser socket. It uses Cloudflare's "hibernation" mode, so
// idle sockets cost nothing while they sit connected; each socket remembers who it is and what it listens to (its "attachment").
import { HubCore, type HubSocket } from "../firebase/realtimeCore";
import type { RealtimeAuth } from "../firebase/realtime";

type DOState = {
  acceptWebSocket(ws: WebSocket): void;
  getWebSockets(): WebSocket[];
  storage: { get<T>(k: string): Promise<T | undefined>; put(k: string, v: unknown): Promise<void> };
};

export class RealtimeHub {
  private core: HubCore;
  private wrap = new WeakMap<WebSocket, HubSocket>();
  constructor(private state: DOState) {
    this.core = new HubCore(() => this.state.getWebSockets().map((w) => this.sock(w)), this.state.storage);
  }
  private sock(ws: WebSocket): HubSocket {
    let h = this.wrap.get(ws);
    if (!h) {
      h = { send: (t) => { try { ws.send(t); } catch {} }, get att() { return (ws as any).deserializeAttachment(); }, save: (a) => (ws as any).serializeAttachment(a) } as HubSocket;
      this.wrap.set(ws, h);
    }
    return h;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/connect") {
      const auth = JSON.parse(request.headers.get("x-rt-auth") ?? "null") as RealtimeAuth | null;
      if (!auth || request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 400 });
      const pair = new (globalThis as any).WebSocketPair() as { 0: WebSocket; 1: WebSocket };
      (pair[1] as any).serializeAttachment({ userId: auth.userId, grants: auth.channels, subs: [] });
      this.state.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] } as any);
    }
    if (url.pathname === "/publish") {
      const { channel, data } = (await request.json()) as { channel: string; data: unknown };
      return Response.json({ delivered: this.core.publish(channel, data) });
    }
    if (url.pathname === "/lastseen") {
      const { base, userIds } = (await request.json()) as { base: string; userIds: string[] };
      return Response.json({ lastSeen: await this.core.lastSeen(base, userIds) });
    }
    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    let m: { action?: string; channel?: string };
    try { m = JSON.parse(typeof message === "string" ? message : ""); } catch { return; }
    const s = this.sock(ws);
    if (m.action === "ping") return s.send(JSON.stringify({ action: "pong" }));
    if (typeof m.channel !== "string" || m.channel.length > 100) return;
    if (m.action === "subscribe") this.core.subscribe(s, m.channel);
    else if (m.action === "unsubscribe") await this.core.unsubscribe(s, m.channel);
  }
  async webSocketClose(ws: WebSocket) {
    await this.core.close(this.sock(ws));
    try { ws.close(); } catch {}
  }
  async webSocketError(ws: WebSocket) {
    await this.core.close(this.sock(ws));
  }
}
