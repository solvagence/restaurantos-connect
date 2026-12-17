import { DurableObject } from "cloudflare:workers";

/**
 * One instance per restaurant. Clients connect with the topics they are allowed (checked by the
 * Worker before the upgrade). Uses the WebSocket Hibernation API, so idle connections cost nothing.
 */
export class RealtimeHub extends DurableObject {
  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/publish" && req.method === "POST") {
      const { topics, event } = (await req.json()) as {
        topics: string[];
        event: unknown;
      };
      const msg = JSON.stringify(event);
      const seen = new Set<WebSocket>();
      for (const t of topics)
        for (const ws of this.ctx.getWebSockets(t)) {
          if (seen.has(ws)) continue;
          seen.add(ws);
          try {
            ws.send(msg);
          } catch {
            /* closed socket */
          }
        }
      return new Response(null, { status: 204 });
    }
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket")
      return new Response("Expected WebSocket", { status: 426 });
    const topics = (url.searchParams.get("topics") ?? "")
      .split(",")
      .filter(Boolean)
      .slice(0, 5);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], topics);
    pair[1].send(JSON.stringify({ type: "hello", topics }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  override async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    if (msg === "ping") ws.send("pong");
  }
  override async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code, "bye");
    } catch {
      /* already closed */
    }
  }
}
