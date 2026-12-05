// Views: a post counts as seen once it has been on screen for about a second (two checks in a row).
// Seen ids go to Orvyn in small batches; the server counts each person once and never the author.
import { useEffect, useRef } from "react";
import { Dimensions } from "react-native";
import { api } from "./api";

/** What a mounted view offers here (any host view has it). */
type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };

const sent = new Set<string>();
let queue: string[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function markSeen(id: string) {
  if (sent.has(id)) return;
  sent.add(id);
  queue.push(id);
  flushTimer ??= setTimeout(() => {
    flushTimer = null;
    const ids = queue;
    queue = [];
    if (ids.length) void api("/api/social/views", { method: "POST", body: { ids } }).catch(() => undefined);
  }, 2500);
}

type Watch = { id: string; view: { current: Measurable | null }; hits: number };
const watching = new Map<string, Watch>();
let ticker: ReturnType<typeof setInterval> | null = null;

function tick() {
  const h = Dimensions.get("window").height;
  for (const w of watching.values()) {
    w.view.current?.measureInWindow((_x, y, _w, height) => {
      const onScreen = height > 0 && y < h * 0.85 && y + height > h * 0.15;
      w.hits = onScreen ? w.hits + 1 : 0;
      if (w.hits >= 2) {
        markSeen(w.id);
        watching.delete(w.id);
      }
    });
  }
  if (!watching.size && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

/** A ref for the post's outer view; while it's mounted and unseen, it's checked for being on screen. */
export function useSeen(id: string | undefined, enabled = true) {
  const view = useRef<Measurable | null>(null);
  useEffect(() => {
    if (!id || !enabled || sent.has(id)) return;
    watching.set(id, { id, view, hits: 0 });
    ticker ??= setInterval(tick, 700);
    return () => {
      watching.delete(id);
    };
  }, [id, enabled]);
  // a callback ref fits any host view (they all can be measured)
  return (el: Measurable | null) => {
    view.current = el;
  };
}
