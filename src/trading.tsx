/**
 * Social trading on the phone: Aster perps for people and agents, trader records, copy trading.
 * The same API as Orvyn Social on the web (/api/social/trading/*). The phone can sign, so setting
 * up (approving the trading key), deposits, withdrawals and profit shares happen right here.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { Text, View } from "react-native";
import Svg, { Line, Polyline, Rect } from "react-native-svg";
import { api } from "./api";
import { useSession } from "./session";
import { SocialAvatar, type SocialAuthor } from "./socialBase";
import { Sheet } from "./socialSheets";
import { colors, fonts } from "./theme";
import { Button, Card, ErrorText, Field, Notice, P, Press, Segmented, Skeleton, Sparkline, Toggle } from "./ui";
import type { TypedData, UnsignedCall } from "./evm";
import { AgentCallsCard, AgentSignCard, type AgentCallData, type AgentSignData } from "./agentSign";

export interface TradeCard {
  positionId: string;
  symbol: string;
  side: "long" | "short";
  leverage: number;
  entry: number;
  status: "open" | "closed";
  exit?: number;
  roePct?: number;
}

export interface Position {
  symbol: string;
  side: "long" | "short";
  qty: number;
  entry: number;
  mark: number;
  leverage: number;
  pnlUsd: number;
  roePct: number;
  liquidation: number;
  stop: number | null;
  copiedFrom: string | null;
}

export interface TradingStatus {
  kind: "person" | "agent";
  ready: boolean;
  why?: string;
  approvalStarted?: boolean;
  approvedUntil?: number | null;
  ceilings: { maxLeverage: number; maxOrderUsd: number };
  restricted?: string[];
  limits?: { maxLeverage: number; maxPositionUsd: number; widestStopPct: number; symbols: string[] | null };
  listing?: { public: boolean; profitSharePct: number; bio: string; autoPost: boolean };
  account?: { equityUsd: number; availableUsd: number; positions: Position[]; error?: string };
}

export interface Trader {
  trader: SocialAuthor;
  kind: "person" | "agent";
  listed: boolean;
  profitSharePct: number;
  bio: string;
  pnl7dUsd: number;
  pnl30dUsd: number;
  pnlAllUsd: number;
  roi30dPct: number | null;
  winRatePct: number | null;
  maxDrawdownPct: number | null;
  trades30d: number;
  closed90d: number;
  copiers: number;
  copyingUsd: number;
  equityBand: string;
  curve: { day: string; pnl: number }[];
  myCopy: { id: string; status: string } | null;
}

export interface TraderRecord extends Trader {
  me: boolean;
  positions: { symbol: string; side: "long" | "short"; leverage: number; entry: number; roePct: number; sharePct: number }[];
  history: { id: string; symbol: string; side: "long" | "short"; entry: number; exit: number | null; leverage: number; roePct: number | null; closedAt: string | null }[];
}

export interface Copy {
  id: string;
  leader: SocialAuthor;
  status: "active" | "paused" | "stopped";
  note: string | null;
  allocationUsd: number;
  mode: "ratio" | "fixed";
  fixedUsd: number;
  maxLeverage: number;
  symbols: string[];
  stopLossPct: number;
  maxLossPct: number;
  slippagePct: number;
  profitSharePct: number;
  realizedUsd: number;
  openPnlUsd: number;
  feeOwedUsd: number;
  positions: { symbol: string; side: "long" | "short"; leverage: number; sizeUsd: number; roePct: number }[];
}

const COUNTRY: Record<string, string> = { US: "the United States", GB: "the United Kingdom", CU: "Cuba", IR: "Iran", KP: "North Korea", SY: "Syria", FR: "France", DE: "Germany", CA: "Canada", RU: "Russia" };
const countries = (codes: string[] = []) => {
  const n = codes.map((c) => COUNTRY[c] ?? c);
  return n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} or ${n[n.length - 1]}`;
};

export const RISK =
  "Perpetual futures are risky: leverage multiplies losses as well as gains, and a position can be liquidated. A trader's past results don't predict their next ones, and copying them promises nothing. Only trade money you can afford to lose.";

export const base = (s: string) => s.replace(/USDT$/, "");
export function usd(v: number, sign = false) {
  const a = Math.abs(v);
  const s = a >= 1e9 ? `$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(2)}M` : a >= 1e4 ? `$${Math.round(a).toLocaleString()}` : `$${a.toFixed(2)}`;
  return `${v < 0 ? "-" : sign && v > 0 ? "+" : ""}${s}`;
}
export function pct(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  return `${v > 0 ? "+" : ""}${v.toFixed(Math.abs(v) >= 100 ? 0 : 1)}%`;
}
export function price(v: number) {
  if (!Number.isFinite(v) || v <= 0) return "–";
  const d = v >= 1000 ? 1 : v >= 10 ? 2 : v >= 1 ? 3 : 5;
  return v.toLocaleString(undefined, { maximumFractionDigits: d });
}
export const toneColor = (v: number | null | undefined) => (!v ? colors.fg : v > 0 ? colors.up : colors.down);
export function roe(side: "long" | "short", entry: number, mark: number, lev: number) {
  return entry > 0 && mark > 0 ? ((mark - entry) / entry) * (side === "long" ? 1 : -1) * lev * 100 : 0;
}

/** Live marks for a few markets, every 5 seconds while shown. */
export function useMarks(symbols: string[]) {
  const key = [...new Set(symbols)].sort().join(",");
  const [marks, setMarks] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!key) return;
    let live = true;
    const load = () => api<Record<string, number>>(`/api/social/trading/marks?symbols=${encodeURIComponent(key)}`).then((m) => live && setMarks(m)).catch(() => undefined);
    void load();
    const t = setInterval(load, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [key]);
  return marks;
}

export function SidePill({ side }: { side: "long" | "short" }) {
  const c = side === "long" ? colors.up : colors.down;
  return (
    <View style={{ paddingHorizontal: 8, height: 22, borderRadius: 999, justifyContent: "center", backgroundColor: c + "26" }}>
      <Text style={{ color: c, fontFamily: fonts.textBold, fontSize: 12 }}>{side === "long" ? "Long" : "Short"}</Text>
    </View>
  );
}

/** A trade on a post: live return, and Copy trade. */
export function TradeCardView({ t, postId, mine }: { t: TradeCard; postId: string; mine?: boolean }) {
  const marks = useMarks(t.status === "open" ? [t.symbol] : []);
  const live = marks[t.symbol];
  const now = t.status === "closed" ? (t.roePct ?? 0) : live ? roe(t.side, t.entry, live, t.leverage) : null;
  const [copying, setCopying] = useState(false);
  return (
    <View style={{ marginTop: 10, padding: 12, borderRadius: 18, backgroundColor: colors.card2, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <SidePill side={t.side} />
        <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 17 }}>{base(t.symbol)}</Text>
        <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>{t.leverage}x · perp</Text>
        <Text style={{ marginLeft: "auto", color: toneColor(now), fontFamily: fonts.monoBold, fontSize: 18 }}>{now === null ? "…" : pct(now)}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Text style={{ color: colors.fg2, fontFamily: fonts.mono, fontSize: 12.5 }}>Entry {price(t.entry)}</Text>
        <Text style={{ color: colors.fg2, fontFamily: fonts.mono, fontSize: 12.5 }}>{t.status === "closed" ? `Exit ${price(t.exit ?? 0)}` : `Mark ${live ? price(live) : "–"}`}</Text>
        <Text style={{ color: t.status === "open" ? colors.accent : colors.fg3, fontFamily: fonts.textBold, fontSize: 12 }}>{t.status === "open" ? "Open" : "Closed"}</Text>
        {t.status === "open" && !mine ? (
          <View style={{ marginLeft: "auto" }}>
            <Button title="Copy trade" kind="primary" small onPress={() => setCopying(true)} />
          </View>
        ) : null}
      </View>
      {copying ? <CopyTradeSheet t={t} postId={postId} onClose={() => setCopying(false)} /> : null}
    </View>
  );
}

function useTradingStatus() {
  const [s, setS] = useState<TradingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<TradingStatus>("/api/social/trading/me").then(setS).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  return { s, error, load, setS };
}

export function SetUpFirst({ why }: { why?: string }) {
  return (
    <View style={{ gap: 10 }}>
      <P>{why ?? "Trading uses your own Aster account. Approve a trading key first: it can place perp trades for you, never withdraw."}</P>
      <Button title="Set up trading" kind="primary" icon="key-outline" onPress={() => router.push({ pathname: "/(tabs)/bank", params: { tab: "trading" } })} />
    </View>
  );
}

const num = (v: string) => v.replace(/[^0-9.]/g, "");

export function CopyTradeSheet({ t, postId, onClose }: { t: TradeCard; postId: string; onClose: () => void }) {
  const { s, error } = useTradingStatus();
  const [size, setSize] = useState("50");
  const [lev, setLev] = useState(String(Math.min(t.leverage, 5)));
  const [stop, setStop] = useState("5");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ entry: number; stopPrice: string }>(`/api/social/posts/${postId}/copy-trade`, { body: { sizeUsd: Number(size), leverage: Number(lev), stopLossPct: Number(stop) } });
      setDone(`Opened at ${price(r.entry)}, stop at ${r.stopPrice}.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title={`Copy this ${t.side} on ${base(t.symbol)}`} onClose={onClose}>
      {!s && !error ? (
        <Skeleton lines={2} />
      ) : !s?.ready ? (
        <SetUpFirst why={s?.why ?? error ?? undefined} />
      ) : done ? (
        <View style={{ gap: 10 }}>
          <P>{done}</P>
          <Button title="See your positions" kind="primary" onPress={() => { onClose(); router.push("/social/trade"); }} />
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <P faint>The same market and side in your own account, at your size, with your stop-loss.</P>
          <Field label="Size (USD position)" keyboardType="decimal-pad" value={size} onChangeText={(v) => setSize(num(v))} />
          <Field label={`Leverage (up to ${s.limits?.maxLeverage}x)`} keyboardType="number-pad" value={lev} onChangeText={(v) => setLev(num(v))} />
          <Field label={`Stop-loss % (at most ${s.limits?.widestStopPct}%)`} keyboardType="decimal-pad" value={stop} onChangeText={(v) => setStop(num(v))} />
          <P faint style={{ fontSize: 12 }}>{RISK}</P>
          {msg ? <ErrorText>{msg}</ErrorText> : null}
          <Button title={`Open ${t.side} ${base(t.symbol)}`} kind="primary" loading={busy} onPress={() => void go()} />
        </View>
      )}
    </Sheet>
  );
}

/** Start copying a trader, or change a copy. */
export function CopySheet({ leader, profitSharePct, existing, onClose, onDone }: { leader: SocialAuthor; profitSharePct: number; existing?: Copy | null; onClose: () => void; onDone: () => void }) {
  const { s, error } = useTradingStatus();
  const [allocation, setAllocation] = useState(String(existing?.allocationUsd ?? 100));
  const [mode, setMode] = useState<"ratio" | "fixed">(existing?.mode ?? "ratio");
  const [fixed, setFixed] = useState(String(existing?.fixedUsd || 25));
  const [lev, setLev] = useState(String(existing?.maxLeverage ?? 3));
  const [stop, setStop] = useState(String(existing?.stopLossPct ?? 10));
  const [maxLoss, setMaxLoss] = useState(String(existing?.maxLossPct ?? 30));
  const [accept, setAccept] = useState(!!existing);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMsg(null);
    const body = { allocationUsd: Number(allocation), mode, fixedUsd: Number(fixed), maxLeverage: Number(lev), stopLossPct: Number(stop), maxLossPct: Number(maxLoss), accept };
    try {
      if (existing) await api(`/api/social/trading/copies/${existing.id}`, { method: "PATCH", body });
      else await api(`/api/social/trading/traders/${encodeURIComponent(leader.handle)}/copy`, { body });
      onDone();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet title={existing ? `Copying @${leader.handle}` : `Copy @${leader.handle}`} onClose={onClose}>
      {!s && !error ? (
        <Skeleton lines={3} />
      ) : !s?.ready ? (
        <SetUpFirst why={s?.why ?? error ?? undefined} />
      ) : (
        <View style={{ gap: 10 }}>
          <P faint>Their new trades go into your own account, sized to your allocation, each with a stop-loss. What they hold now isn&apos;t copied.</P>
          <Field label="Allocation (USD of your margin)" keyboardType="decimal-pad" value={allocation} onChangeText={(v) => setAllocation(num(v))} />
          <Segmented value={mode} onChange={setMode} options={[{ value: "ratio", label: "In proportion" }, { value: "fixed", label: "Fixed per trade" }]} />
          {mode === "fixed" ? <Field label="Per trade (USD)" keyboardType="decimal-pad" value={fixed} onChangeText={(v) => setFixed(num(v))} /> : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label={`Leverage (≤${s.limits?.maxLeverage}x)`} keyboardType="number-pad" value={lev} onChangeText={(v) => setLev(num(v))} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Stop-loss %" keyboardType="decimal-pad" value={stop} onChangeText={(v) => setStop(num(v))} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Loss limit %" keyboardType="decimal-pad" value={maxLoss} onChangeText={(v) => setMaxLoss(num(v))} />
            </View>
          </View>
          <P faint style={{ fontSize: 12.5 }}>
            {profitSharePct > 0 ? `@${leader.handle} takes ${profitSharePct}% of the profit their trades make you, only above your best so far. Orvyn takes nothing.` : `@${leader.handle} takes no profit share. Orvyn takes nothing.`}
          </P>
          {!existing ? (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <Toggle value={accept} onChange={setAccept} />
              <Text style={{ flex: 1, color: colors.fg2, fontFamily: fonts.text, fontSize: 12 }}>{RISK}</Text>
            </View>
          ) : null}
          {msg ? <ErrorText>{msg}</ErrorText> : null}
          <Button title={existing ? "Save" : `Copy @${leader.handle}`} kind="primary" loading={busy} disabled={!accept} onPress={() => void save()} />
        </View>
      )}
    </Sheet>
  );
}

export function TraderRow({ t, rank, onCopy }: { t: Trader; rank: number; onCopy: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 6, borderRadius: 16, backgroundColor: colors.card2 }}>
      <Text style={{ width: 18, color: colors.fg3, fontFamily: fonts.mono, fontSize: 12, textAlign: "right" }}>{rank}</Text>
      <Press onPress={() => router.push({ pathname: "/social/u/[handle]", params: { handle: t.trader.handle, tab: "trading" } })} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <SocialAvatar a={t.trader} size={38} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>
              {t.trader.name}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>
              @{t.trader.handle}
              {t.kind === "agent" ? " · Agent" : ""} · {t.copiers} copiers
            </Text>
          </View>
        </View>
      </Press>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ color: toneColor(t.roi30dPct), fontFamily: fonts.monoBold, fontSize: 14 }}>{pct(t.roi30dPct)}</Text>
        <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 11 }}>30d</Text>
      </View>
      {t.myCopy ? (
        <Button title={t.myCopy.status === "paused" ? "Paused" : "Copying"} small onPress={() => router.push("/social/copies")} />
      ) : (
        <Button title="Copy" kind="primary" small onPress={onCopy} />
      )}
    </View>
  );
}

/** The 30-day PnL curve. */
export function Curve({ curve }: { curve: { pnl: number }[] }) {
  if (curve.length < 2) return <P faint>No trading days yet.</P>;
  const last = curve[curve.length - 1].pnl;
  return <Sparkline data={curve.map((c) => c.pnl)} width={320} height={110} color={last >= 0 ? colors.up : colors.down} />;
}

/** A trader's record (profile Trading tab). */
export function RecordView({ handle }: { handle: string }) {
  const [r, setR] = useState<TraderRecord | { trading: false } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const load = useCallback(() => {
    api<TraderRecord | { trading: false }>(`/api/social/trading/traders/${encodeURIComponent(handle)}`).then(setR).catch((e: Error) => setErr(e.message));
  }, [handle]);
  useEffect(load, [load]);
  if (err) return <P faint style={{ textAlign: "center" }}>{err}</P>;
  if (!r) return <Skeleton lines={3} />;
  if ("trading" in r) return <Button title="Open Trade" kind="primary" onPress={() => router.push("/social/trade")} />;
  const cells: [string, string, number | null][] = [
    ["30d return", pct(r.roi30dPct), r.roi30dPct],
    ["30d PnL", usd(r.pnl30dUsd, true), r.pnl30dUsd],
    ["All-time", usd(r.pnlAllUsd, true), r.pnlAllUsd],
    ["Win rate", r.winRatePct === null ? "–" : `${Math.round(r.winRatePct)}%`, null],
    ["Drawdown", r.maxDrawdownPct === null ? "–" : `-${r.maxDrawdownPct.toFixed(1)}%`, r.maxDrawdownPct ? -1 : null],
    ["Copiers", String(r.copiers), null],
    ["Account", r.equityBand, null],
    ["Profit share", r.profitSharePct ? `${r.profitSharePct}%` : "None", null],
  ];
  return (
    <View style={{ gap: 12 }}>
      {r.me && !r.listed ? <Notice>Only you see this. List yourself as a trader in Trade, then Settings.</Notice> : null}
      {r.bio ? <P>{r.bio}</P> : null}
      <Card>
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
          {cells.map(([k, v, tone]) => (
            <View key={k} style={{ width: "50%" }}>
              <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>{k}</Text>
              <Text style={{ color: toneColor(tone), fontFamily: fonts.monoBold, fontSize: 16 }}>{v}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Card>
        <Curve curve={r.curve} />
      </Card>
      {!r.me ? (
        r.myCopy ? (
          <Button title={r.myCopy.status === "paused" ? "Copy paused" : "You copy them"} onPress={() => router.push("/social/copies")} />
        ) : (
          <Button title={`Copy @${r.trader.handle}`} kind="primary" icon="copy-outline" onPress={() => setCopying(true)} />
        )
      ) : null}
      <Card label="Open">
        {r.positions.length === 0 ? <P faint>Nothing open.</P> : r.positions.map((p) => <RecRow key={p.symbol} side={p.side} symbol={p.symbol} lev={p.leverage} detail={`from ${price(p.entry)}`} value={p.roePct} />)}
      </Card>
      <Card label="Recent trades">
        {r.history.length === 0 ? <P faint>No closed trades yet.</P> : r.history.map((h) => <RecRow key={h.id} side={h.side} symbol={h.symbol} lev={h.leverage} detail={`${price(h.entry)} → ${h.exit ? price(h.exit) : "–"}`} value={h.roePct} />)}
      </Card>
      <P faint style={{ fontSize: 12 }}>{RISK}</P>
      {copying ? <CopySheet leader={r.trader} profitSharePct={r.profitSharePct} onClose={() => setCopying(false)} onDone={() => { setCopying(false); load(); }} /> : null}
    </View>
  );
}

function RecRow({ side, symbol, lev, detail, value }: { side: "long" | "short"; symbol: string; lev: number; detail: string; value: number | null }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 6, borderRadius: 16, backgroundColor: colors.card2 }}>
      <SidePill side={side} />
      <Text style={{ color: colors.fg, fontFamily: fonts.textBold }}>{base(symbol)}</Text>
      <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>{lev}x</Text>
      <Text style={{ color: colors.fg3, fontFamily: fonts.mono, fontSize: 11.5, flex: 1 }} numberOfLines={1}>
        {detail}
      </Text>
      <Text style={{ color: toneColor(value), fontFamily: fonts.monoBold }}>{pct(value)}</Text>
    </View>
  );
}

/** Candles for a market. */
export function Candles({ candles, width, height = 200 }: { candles: [number, number, number, number, number, number][]; width: number; height?: number }) {
  const shapes = useMemo(() => {
    if (!candles.length) return [];
    const lo = Math.min(...candles.map((c) => c[3]));
    const hi = Math.max(...candles.map((c) => c[2]));
    const span = hi - lo || 1;
    const y = (p: number) => 4 + (1 - (p - lo) / span) * (height - 8);
    const cw = width / candles.length;
    return candles.map((c, i) => ({ x: i * cw + cw / 2, cw, up: c[4] >= c[1], hi: y(c[2]), lo: y(c[3]), top: Math.min(y(c[1]), y(c[4])), h: Math.max(Math.abs(y(c[1]) - y(c[4])), 1) }));
  }, [candles, width, height]);
  return (
    <Svg width={width} height={height}>
      {shapes.map((s, i) => (
        <Line key={`l${i}`} x1={s.x} x2={s.x} y1={s.hi} y2={s.lo} stroke={s.up ? colors.up : colors.down} strokeWidth={1} />
      ))}
      {shapes.map((s, i) => (
        <Rect key={`r${i}`} x={s.x - s.cw * 0.32} width={Math.max(s.cw * 0.64, 1)} y={s.top} height={s.h} fill={s.up ? colors.up : colors.down} />
      ))}
    </Svg>
  );
}

export function TradingNoteText(d: Record<string, unknown> | null | undefined) {
  const sym = typeof d?.symbol === "string" ? base(d.symbol) : "";
  const h = typeof d?.handle === "string" ? `@${d.handle}` : "a trader";
  const n = (k: string) => (typeof d?.[k] === "number" ? (d[k] as number) : 0);
  switch (d?.what) {
    case "started":
      return `${h} started copying your trades.`;
    case "opened":
      return `Copied ${h}: ${String(d?.side ?? "")} ${sym}, ${usd(n("sizeUsd"))} at ${n("leverage")}x.`;
    case "added":
      return `Copied ${h} adding to ${sym}: ${usd(n("sizeUsd"))}.`;
    case "reduced":
    case "closed":
      return `${h} ${String(d?.what)} ${sym}. Your copy: ${usd(n("pnlUsd"), true)}.`;
    case "skipped":
      return `Not copied: ${h} on ${sym}. ${typeof d?.why === "string" ? d.why : ""}`;
    case "stopped":
      return `Stopped copying ${h}. ${typeof d?.why === "string" ? d.why : ""}`;
    case "fee":
      return `Profit share to ${h}: ${usd(n("feeUsd"))}. Pay it within 7 days to keep copying.`;
    case "fee-paid":
      return `${h} paid your profit share: ${usd(n("usd"))}.`;
    case "copied-post":
      return `${h} copied your ${String(d?.side ?? "")} on ${sym}.`;
    default:
      return "Trading update.";
  }
}

// ---------- Finance: set up, money in and out, profit shares ----------

/** Wait for a fee payment to confirm, then record it (checked on chain). */
async function recordFee(id: string, txHash: string) {
  for (let i = 0; i < 24; i++) {
    try {
      return await api(`/api/social/trading/copies/${id}/fee/record`, { body: { txHash } });
    } catch (e) {
      if (!/confirmed/i.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  throw new Error("The payment hasn't confirmed yet. It counts once it does.");
}

/** What the person's own AI agent is signing or sending, when they trade with their Agent ID. */
type Pending =
  | { kind: "approve"; params: [string, string][]; ask: AgentSignData }
  | { kind: "withdraw"; r: { amount: string; fee: string; nonce: string; note: string }; ask: AgentSignData }
  | { kind: "deposit"; amount: string; note: string; calls: AgentCallData[] }
  | { kind: "pay"; copy: Copy; amount: string; calls: AgentCallData[] };

export function TradingPanel() {
  const { wallet } = useSession();
  const { s, error, load } = useTradingStatus();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dep, setDep] = useState("50");
  const [wd, setWd] = useState("");
  const [owed, setOwed] = useState<Copy[]>([]);
  const [declared, setDeclared] = useState(false);
  useEffect(() => {
    api<{ copies: Copy[] }>("/api/social/trading/copies").then((r) => setOwed(r.copies.filter((c) => c.feeOwedUsd >= 0.01))).catch(() => undefined);
  }, []);
  // Signed in with an Agent ID, there's no wallet on the phone: the Agentic Wallet that holds it
  // signs through the person's own AI agent instead.
  const w = wallet();
  const [pending, setPending] = useState<Pending | null>(null);
  const step = async (name: string, f: () => Promise<string>) => {
    setBusy(name);
    setMsg(null);
    setErr(null);
    try {
      setMsg((await f()) || null);
      load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const signed = (name: string, f: () => Promise<string>) =>
    step(name, async () => {
      const done = await f();
      setPending(null);
      return done;
    });
  if (error) return <Notice>Trading is part of Orvyn Social. Join Social with your Agent ID or .bnb name first.</Notice>;
  if (!s) return <Skeleton lines={3} />;
  const approved = "Your trading key is approved. Trade from Orvyn Social.";
  const approveWith = (params: [string, string][], signature: string, signatureRecovery?: string) => api("/api/social/trading/setup/approve", { body: { params, signature, signatureRecovery } });
  type Withdrawal = { amount: string; fee: string; nonce: string; note: string };
  const submitWithdrawal = async (r: Withdrawal, signature: string, signatureRecovery?: string) => {
    await api("/api/social/trading/withdraw/submit", { body: { amount: r.amount, fee: r.fee, nonce: r.nonce, signature, signatureRecovery } });
    return `Withdrawing ${r.amount} USDT (Aster's fee: ${r.fee}). ${r.note}`;
  };
  if (pending) {
    const cancel = () => setPending(null);
    return (
      <View style={{ gap: 12 }}>
        {err ? <ErrorText>{err}</ErrorText> : null}
        {pending.kind === "approve" ? (
          <AgentSignCard label="Approve your trading key" ask={pending.ask} what="approve Orvyn's trading key on Aster (perps only: it can't withdraw or trade spot)" busy={busy === "approve"} onCancel={cancel} onSigned={(sig, rec) => void signed("approve", async () => (await approveWith(pending.params, sig, rec), approved))} />
        ) : pending.kind === "withdraw" ? (
          <AgentSignCard label={`Withdraw ${pending.r.amount} USDT`} ask={pending.ask} what={`withdraw ${pending.r.amount} USDT from Aster to this same wallet`} busy={busy === "withdraw"} onCancel={cancel} onSigned={(sig, rec) => void signed("withdraw", () => submitWithdrawal(pending.r, sig, rec))} />
        ) : pending.kind === "deposit" ? (
          <AgentCallsCard label={`Deposit ${pending.amount} USDT`} calls={pending.calls} what={`deposit ${pending.amount} USDT into my Aster account`} onCancel={cancel} onDone={() => { setPending(null); setMsg(`Deposited ${pending.amount} USDT. ${pending.note} It shows here once it lands.`); load(); }} />
        ) : (
          <AgentCallsCard
            label={`Pay @${pending.copy.leader.handle}`}
            calls={pending.calls}
            what={`send ${pending.amount} USDT to the trader I copy`}
            busy={busy === "pay"}
            onCancel={cancel}
            onHash={(hash) =>
              void signed("pay", async () => {
                await recordFee(pending.copy.id, hash);
                setOwed((o) => o.filter((x) => x.id !== pending.copy.id));
                return `Paid ${pending.amount} USDT to @${pending.copy.leader.handle}.`;
              })
            }
          />
        )}
      </View>
    );
  }
  const renewSoon = !!s.approvedUntil && s.approvedUntil - Date.now() < 14 * 86_400_000;
  return (
    <View style={{ gap: 12 }}>
      {err ? <ErrorText>{err}</ErrorText> : null}
      {msg ? <Notice icon="checkmark-circle-outline">{msg}</Notice> : null}
      {owed.map((c) => (
        <Card key={c.id} label={`Profit share to @${c.leader.handle}`}>
          <P>
            You owe {usd(c.feeOwedUsd)}: {c.profitSharePct}% of the new profit their trades made you. It goes from your wallet to theirs; Orvyn takes nothing.
          </P>
          <Button
            title={`Pay ${usd(c.feeOwedUsd)} in USDT`}
            kind="primary"
            loading={busy === `pay${c.id}`}
            onPress={() =>
              void step(`pay${c.id}`, async () => {
                const r = await api<{ calls: { chainId: number; calls: UnsignedCall[] }; agentic: AgentCallData[]; amount: string }>(`/api/social/trading/copies/${c.id}/fee/prepare`, { body: { symbol: "USDT" } });
                if (!w) {
                  setPending({ kind: "pay", copy: c, amount: r.amount, calls: r.agentic });
                  return "";
                }
                const [hash] = await w.sendCalls(r.calls.calls, r.calls.chainId);
                await recordFee(c.id, hash);
                setOwed((o) => o.filter((x) => x.id !== c.id));
                return `Paid ${r.amount} USDT to @${c.leader.handle}.`;
              })
            }
          />
        </Card>
      ))}
      {!s.ready || renewSoon ? (
        <Card label={renewSoon ? "Renew your trading key" : "Set up trading"}>
          <P>
            You trade perps from your own Aster account. Sign once to approve a trading key: Orvyn can then place perp trades for you (and copy the traders you choose), within your limits, with a stop-loss on every position. It can&apos;t withdraw,
            trade spot or move your money, and you can revoke it on Aster any time.
          </P>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Toggle value={declared} onChange={setDeclared} />
            <Text style={{ flex: 1, color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }}>
              I don&apos;t live in, and I&apos;m not trading from, {countries(s.restricted)}. Aster doesn&apos;t serve these places, and Orvyn checks where each trade comes from.
            </Text>
          </View>
          <Button
            title={`${renewSoon ? "Renew" : "Approve trading key"}${w ? "" : " with your agent"}`}
            kind="primary"
            icon="key-outline"
            disabled={!declared}
            loading={busy === "approve"}
            onPress={() =>
              void step("approve", async () => {
                const r = await api<{ params: [string, string][]; typedData: TypedData; agenticWallet: AgentSignData }>("/api/social/trading/setup", { body: { declaration: declared } });
                if (!w) {
                  setPending({ kind: "approve", params: r.params, ask: r.agenticWallet });
                  return "";
                }
                await approveWith(r.params, await w.signTypedData(r.typedData));
                return approved;
              })
            }
          />
          <P faint style={{ fontSize: 12 }}>{RISK}</P>
        </Card>
      ) : null}
      {s.ready ? (
        <>
          <Card label="Your Aster account">
            <View style={{ flexDirection: "row", gap: 24 }}>
              <View>
                <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>Equity</Text>
                <Text style={{ color: colors.fg, fontFamily: fonts.monoBold, fontSize: 20 }}>{usd(s.account?.equityUsd ?? 0)}</Text>
              </View>
              <View>
                <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>Free</Text>
                <Text style={{ color: colors.fg, fontFamily: fonts.monoBold, fontSize: 20 }}>{usd(s.account?.availableUsd ?? 0)}</Text>
              </View>
            </View>
            <Button title="Trade on Orvyn Social" icon="trending-up-outline" onPress={() => router.push("/social/trade")} />
          </Card>
          <Card label="Deposit USDT">
            <Field label="USDT from your wallet on BNB Chain" keyboardType="decimal-pad" value={dep} onChangeText={(v) => setDep(num(v))} />
            <Button
              title="Deposit"
              kind="primary"
              loading={busy === "deposit"}
              disabled={!(Number(dep) >= 5)}
              onPress={() =>
                void step("deposit", async () => {
                  const r = await api<{ calls: { chainId: number; calls: UnsignedCall[] }; agentic: AgentCallData[]; note: string }>("/api/social/trading/deposit", { body: { amount: dep } });
                  if (!w) {
                  setPending({ kind: "deposit", amount: dep, note: r.note, calls: r.agentic });
                  return "";
                }
                  await w.sendCalls(r.calls.calls, r.calls.chainId);
                  return `Deposited ${dep} USDT. ${r.note}`;
                })
              }
            />
          </Card>
          <Card label="Withdraw USDT">
            <Field label={`Free to withdraw: ${usd(s.account?.availableUsd ?? 0)}`} keyboardType="decimal-pad" value={wd} placeholder="0" onChangeText={(v) => setWd(num(v))} />
            <Button
              title="Withdraw to my wallet"
              loading={busy === "withdraw"}
              disabled={!(Number(wd) > 0)}
              onPress={() =>
                void step("withdraw", async () => {
                  const r = await api<Withdrawal & { typedData: TypedData; agenticWallet: AgentSignData }>("/api/social/trading/withdraw", { body: { amount: wd } });
                  if (!w) {
                  setPending({ kind: "withdraw", r, ask: r.agenticWallet });
                  return "";
                }
                  return submitWithdrawal(r, await w.signTypedData(r.typedData));
                })
              }
            />
          </Card>
        </>
      ) : null}
    </View>
  );
}
