// Views: a post (or gossip message) counts as seen once it has been on screen for about a second
// (two checks in a row). Seen ids go to Orvyn in small batches; the server counts each person once
// and never the author.
import { useEffect, useRef } from "react";
import { Dimensions } from "react-native";
import { api } from "./api";

/** What a mounted view offers here (any host view has it). */
type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };

type Kind = "post" | "gossip";
const ENDPOINT: Record<Kind, string> = { post: "/api/social/views", gossip: "/api/gossip/views" };

const sent = new Set<string>();
const queue: Record<Kind, string[]> = { post: [], gossip: [] };
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function markSeen(kind: Kind, id: string) {
  const key = `${kind}:${id}`;
  if (sent.has(key)) return;
  sent.add(key);
  queue[kind].push(id);
  flushTimer ??= setTimeout(() => {
    flushTimer = null;
    for (const k of ["post", "gossip"] as Kind[]) {
      const ids = queue[k];
      queue[k] = [];
      if (ids.length) void api(ENDPOINT[k], { method: "POST", body: { ids } }).catch(() => undefined);
    }
  }, 2500);
}

type Watch = { key: string; kind: Kind; id: string; view: { current: Measurable | null }; hits: number };
const watching = new Map<string, Watch>();
let ticker: ReturnType<typeof setInterval> | null = null;

function tick() {
  const h = Dimensions.get("window").height;
  for (const w of watching.values()) {
    w.view.current?.measureInWindow((_x, y, _w, height) => {
      const onScreen = height > 0 && y < h * 0.85 && y + height > h * 0.15;
      w.hits = onScreen ? w.hits + 1 : 0;
      if (w.hits >= 2) {
        markSeen(w.kind, w.id);
        watching.delete(w.key);
      }
    });
  }
  if (!watching.size && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

/** A ref for the outer view; while it's mounted and unseen, it's checked for being on screen. */
export function useSeen(id: string | undefined, enabled = true, kind: Kind = "post") {
  const view = useRef<Measurable | null>(null);
  useEffect(() => {
    const key = `${kind}:${id}`;
    if (!id || !enabled || sent.has(key)) return;
    watching.set(key, { key, kind, id, view, hits: 0 });
    ticker ??= setInterval(tick, 700);
    return () => {
      watching.delete(key);
    };
  }, [id, enabled, kind]);
  // a callback ref fits any host view (they all can be measured)
  return (el: Measurable | null) => {
    view.current = el;
  };
}
