import type { RealtimeEvent } from "@ros/contracts";

/** Topics: "staff" (admin console), "public" (menu and availability), "order:<id>" (one guest's tracking). */
export interface Publisher {
  publish(
    restaurantId: string,
    topics: string[],
    event: RealtimeEvent,
  ): Promise<void>;
}

export class NullPublisher implements Publisher {
  async publish() {}
}

/** Records events; used by tests and as the fan-out core of the Node runtime. */
export class MemoryPublisher implements Publisher {
  readonly events: { rid: string; topics: string[]; event: RealtimeEvent }[] =
    [];
  private subs = new Set<{
    rid: string;
    topics: Set<string>;
    send: (s: string) => void;
  }>();
  subscribe(rid: string, topics: string[], send: (s: string) => void) {
    const s = { rid, topics: new Set(topics), send };
    this.subs.add(s);
    return () => this.subs.delete(s);
  }
  async publish(rid: string, topics: string[], event: RealtimeEvent) {
    this.events.push({ rid, topics, event });
    const msg = JSON.stringify(event);
    for (const s of this.subs)
      if (s.rid === rid && topics.some((t) => s.topics.has(t))) s.send(msg);
  }
}

/** Cloudflare: one Durable Object per restaurant fans events out to its WebSocket clients. */
export class DurablePublisher implements Publisher {
  constructor(private ns: DurableObjectNamespace) {}
  async publish(rid: string, topics: string[], event: RealtimeEvent) {
    const stub = this.ns.get(this.ns.idFromName(rid));
    await stub.fetch("https://hub/publish", {
      method: "POST",
      body: JSON.stringify({ topics, event }),
    });
  }
}
