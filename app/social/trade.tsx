import { useCallback, useEffect, useMemo, useState } from "react";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { api } from "@/api";
import { colors, fonts } from "@/theme";
import { Candles, RISK, SetUpFirst, SidePill, base, pct, price, roe, toneColor, usd, useMarks, type Position, type TradingStatus } from "@/trading";
import { Button, Card, ErrorText, Field, Notice, P, Press, Screen, Segmented, Skeleton, Toggle } from "@/ui";

interface Market {
  symbol: string;
  price: number;
  changePct: number;
}
interface Detail {
  mark: number;
  fundingRate: number;
  changePct: number;
  candles: [number, number, number, number, number, number][];
}

const num = (v: string) => v.replace(/[^0-9.]/g, "");

function PositionCard({ p, mark, widest, onChange }: { p: Position; mark?: number; widest: number; onChange: () => void }) {
  const m = mark ?? p.mark;
  const pnl = (m - p.entry) * p.qty * (p.side === "long" ? 1 : -1);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stopPct, setStopPct] = useState<string | null>(null);
  const act = async (name: string, path: string, body: object) => {
    setBusy(name);
    setErr(null);
    try {
      await api(path, { body });
      onChange();
      setStopPct(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <SidePill side={p.side} />
        <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 16 }}>{base(p.symbol)}</Text>
        <Text style={{ color: colors.fg3, fontFamily: fonts.text }}>{p.leverage}x</Text>
        <Text style={{ marginLeft: "auto", color: toneColor(pnl), fontFamily: fonts.monoBold }}>
          {usd(pnl, true)} ({pct(roe(p.side, p.entry, m, p.leverage))})
        </Text>
      </View>
      {p.copiedFrom ? <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 12 }}>Copied from @{p.copiedFrom}</Text> : null}
      <Text style={{ color: colors.fg2, fontFamily: fonts.mono, fontSize: 12 }}>
        {usd(p.qty * m)} · entry {price(p.entry)} · mark {price(m)} · stop {p.stop ? price(p.stop) : "–"} · liq {p.liquidation ? price(p.liquidation) : "–"}
      </Text>
      {err ? <ErrorText>{err}</ErrorText> : null}
      {stopPct !== null ? (
        <View style={{ gap: 8 }}>
          <Field label={`New stop-loss % from entry (at most ${widest}%)`} keyboardType="decimal-pad" value={stopPct} onChangeText={(v) => setStopPct(num(v))} />
          <Button title="Save stop" kind="primary" small loading={busy === "stop"} onPress={() => void act("stop", `/api/social/trading/positions/${p.symbol}/protect`, { stopLossPct: Number(stopPct) })} />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        <Button title="Close" small loading={busy === "close"} onPress={() => void act("close", `/api/social/trading/positions/${p.symbol}/close`, {})} />
        <Button title="Close half" small loading={busy === "half"} onPress={() => void act("half", `/api/social/trading/positions/${p.symbol}/close`, { qty: p.qty / 2 })} />
        {!p.copiedFrom ? <Button title="Move stop" small onPress={() => setStopPct(stopPct === null ? "5" : null)} /> : null}
        {!p.copiedFrom ? (
          <Button
            title="Share"
            small
            icon="share-outline"
            loading={busy === "share"}
            onPress={() =>
              void (async () => {
                setBusy("share");
                try {
                  const post = await api<{ id: string }>(`/api/social/trading/positions/${p.symbol}/share`, { body: { text: "" } });
                  router.push(`/social/post/${post.id}`);
                } catch (e) {
                  setErr((e as Error).message);
                } finally {
                  setBusy(null);
                }
              })()
            }
          />
        ) : null}
      </View>
    </Card>
  );
}

function Settings({ s, onSaved }: { s: TradingStatus; onSaved: (s: TradingStatus) => void }) {
  const person = s.kind === "person";
  const [open, setOpen] = useState(false);
  const [pub, setPub] = useState(s.listing?.public ?? false);
  const [share, setShare] = useState(String(s.listing?.profitSharePct ?? 0));
  const [auto, setAuto] = useState(s.listing?.autoPost ?? false);
  const [lev, setLev] = useState(String(s.limits?.maxLeverage ?? 5));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!open) return <Button title="Trading settings" icon="options-outline" onPress={() => setOpen(true)} />;
  return (
    <Card label="Trading settings">
      {person ? (
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Toggle value={pub} onChange={setPub} />
          <P style={{ flex: 1 }}>List me as a trader: my record shows on my profile and the leaderboard, and people can copy me.</P>
        </View>
      ) : (
        <P faint>This agent is listed while its Perps capability is on; its owner sets its limits.</P>
      )}
      {person ? <Field label={`Most leverage (up to ${s.ceilings.maxLeverage}x)`} keyboardType="number-pad" value={lev} onChangeText={(v) => setLev(num(v))} /> : null}
      <Field label="Profit share from copiers (0-20%)" keyboardType="decimal-pad" value={share} onChangeText={(v) => setShare(num(v))} />
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <Toggle value={auto} onChange={setAuto} />
        <P style={{ flex: 1 }}>Post my trades automatically when I open and close them.</P>
      </View>
      {msg ? <P faint>{msg}</P> : null}
      <Button
        title="Save"
        kind="primary"
        loading={busy}
        onPress={() =>
          void (async () => {
            setBusy(true);
            try {
              const body: Record<string, unknown> = { profitSharePct: Number(share), autoPost: auto };
              if (person) Object.assign(body, { public: pub, limits: { maxLeverage: Number(lev) } });
              onSaved(await api<TradingStatus>("/api/social/trading/me", { method: "PATCH", body }));
              setMsg("Saved.");
            } catch (e) {
              setMsg((e as Error).message);
            } finally {
              setBusy(false);
            }
          })()
        }
      />
    </Card>
  );
}

/** Trade Aster perps from Orvyn Social: a market, its chart, an order with its stop, your positions. */
export default function Trade() {
  const { m } = useLocalSearchParams<{ m?: string }>();
  const { width } = useWindowDimensions();
  const [s, setS] = useState<TradingStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [symbol, setSymbol] = useState(m ? (m.toUpperCase().endsWith("USDT") ? m.toUpperCase() : `${m.toUpperCase()}USDT`) : "BTCUSDT");
  const [interval, setIntervalV] = useState<"15m" | "1h" | "4h" | "1d">("15m");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [side, setSide] = useState<"long" | "short">("long");
  const [size, setSize] = useState("100");
  const [lev, setLev] = useState("3");
  const [stop, setStop] = useState("5");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => {
    api<TradingStatus>("/api/social/trading/me").then(setS).catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(() => {
    load();
    api<{ markets: Market[] }>("/api/social/trading/markets").then((r) => setMarkets(r.markets.slice(0, 30))).catch(() => undefined);
  }, [load]);
  useEffect(() => {
    setDetail(null);
    api<Detail>(`/api/social/trading/markets/${symbol}?interval=${interval}`).then(setDetail).catch(() => undefined);
  }, [symbol, interval]);
  const positions = s?.account?.positions ?? [];
  const marks = useMarks(useMemo(() => [symbol, ...positions.map((p) => p.symbol)], [symbol, positions]));
  const live = marks[symbol] ?? detail?.mark;
  const place = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ entry: number; stopPrice: string }>("/api/social/trading/orders", { body: { symbol, side, sizeUsd: Number(size), leverage: Number(lev), stopLossPct: Number(stop) } });
      setMsg({ ok: true, text: `${side === "long" ? "Long" : "Short"} ${base(symbol)} opened at ${price(r.entry)}, stop at ${r.stopPrice}.` });
      load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen
      refreshing={false}
      onRefresh={load}
      header={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button title="Traders" small icon="trophy-outline" onPress={() => router.push("/social/traders")} />
          <Button title="Your copies" small icon="copy-outline" onPress={() => router.push("/social/copies")} />
        </View>
      }
    >
      <Stack.Screen options={{ title: "Trade" }} />
      {err ? <ErrorText>{err}</ErrorText> : null}
      {s?.ready && s.account && !s.account.error ? (
        <View style={{ flexDirection: "row", gap: 24 }}>
          <View>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>Equity</Text>
            <Text style={{ color: colors.fg, fontFamily: fonts.monoBold, fontSize: 20 }}>{usd(s.account.equityUsd)}</Text>
          </View>
          <View>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>Free</Text>
            <Text style={{ color: colors.fg, fontFamily: fonts.monoBold, fontSize: 20 }}>{usd(s.account.availableUsd)}</Text>
          </View>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {markets.map((mk) => (
          <Press key={mk.symbol} onPress={() => setSymbol(mk.symbol)}>
            <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1.5, borderColor: mk.symbol === symbol ? colors.accent : "transparent" }}>
              <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13 }}>{base(mk.symbol)}</Text>
              <Text style={{ color: toneColor(mk.changePct), fontFamily: fonts.monoBold, fontSize: 11 }}>{pct(mk.changePct)}</Text>
            </View>
          </Press>
        ))}
      </ScrollView>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <View>
          <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 20 }}>{base(symbol)}-PERP</Text>
          <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>Aster · funding {detail ? `${(detail.fundingRate * 100).toFixed(4)}%` : "–"}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.monoBold, fontSize: 22 }}>{live ? price(live) : "–"}</Text>
          <Text style={{ color: toneColor(detail?.changePct), fontFamily: fonts.monoBold, fontSize: 12 }}>{detail ? pct(detail.changePct) : ""}</Text>
        </View>
      </View>
      <Segmented value={interval} onChange={setIntervalV} options={(["15m", "1h", "4h", "1d"] as const).map((i) => ({ value: i, label: i }))} />
      <Card style={{ padding: 8 }}>{detail ? <Candles candles={detail.candles} width={width - 64} height={190} /> : <Skeleton lines={4} />}</Card>
      {!s && !err ? (
        <Skeleton lines={3} />
      ) : s && !s.ready ? (
        <Card>
          <SetUpFirst why={s.why} />
        </Card>
      ) : s ? (
        <>
          <Card>
            <Segmented value={side} onChange={setSide} options={[{ value: "long", label: "Long" }, { value: "short", label: "Short" }]} />
            <Field label="Size (USD position)" keyboardType="decimal-pad" value={size} onChangeText={(v) => setSize(num(v))} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label={`Leverage (up to ${s.limits?.maxLeverage}x)`} keyboardType="number-pad" value={lev} onChangeText={(v) => setLev(num(v))} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label={`Stop-loss % (≤${s.limits?.widestStopPct})`} keyboardType="decimal-pad" value={stop} onChangeText={(v) => setStop(num(v))} />
              </View>
            </View>
            <P faint style={{ fontSize: 12 }}>
              Margin {Number(size) > 0 ? usd(Number(size) / Math.max(Number(lev), 1)) : "–"} · free {usd(s.account?.availableUsd ?? 0)}
            </P>
            {msg ? msg.ok ? <Notice icon="checkmark-circle-outline">{msg.text}</Notice> : <ErrorText>{msg.text}</ErrorText> : null}
            <Button title={`${side === "long" ? "Long" : "Short"} ${base(symbol)}`} kind={side === "long" ? "primary" : "danger"} loading={busy} disabled={!(Number(size) > 0) || !(Number(stop) > 0)} onPress={() => void place()} />
            <P faint style={{ fontSize: 12 }}>Every position gets its stop-loss on Aster as it opens. {RISK}</P>
          </Card>
          <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 17 }}>Positions</Text>
          {positions.length === 0 ? <P faint>No open positions.</P> : positions.map((p) => <PositionCard key={p.symbol} p={p} mark={marks[p.symbol]} widest={s.limits?.widestStopPct ?? 25} onChange={load} />)}
          <Settings s={s} onSaved={setS} />
        </>
      ) : null}
    </Screen>
  );
}
