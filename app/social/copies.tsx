import { useCallback, useEffect, useState } from "react";
import { Stack, router } from "expo-router";
import { Text, View } from "react-native";
import { api } from "@/api";
import { SocialAvatar } from "@/social";
import { colors, fonts } from "@/theme";
import { CopySheet, SidePill, base, pct, toneColor, usd, type Copy } from "@/trading";
import { Button, Card, Empty, ErrorText, Notice, P, Screen, Skeleton } from "@/ui";

function CopyCard({ c, onChange }: { c: Copy; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const total = c.realizedUsd + c.openPnlUsd;
  const act = async (name: string, f: () => Promise<unknown>) => {
    setBusy(name);
    setErr(null);
    try {
      await f();
      onChange();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <SocialAvatar a={c.leader} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold }}>{c.leader.name}</Text>
          <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>
            @{c.leader.handle} · {c.status === "active" ? "copying" : c.status}
          </Text>
        </View>
        <Text style={{ color: toneColor(total), fontFamily: fonts.monoBold, fontSize: 16 }}>{usd(total, true)}</Text>
      </View>
      {c.note ? <Notice>{c.note}</Notice> : null}
      <Text style={{ color: colors.fg2, fontFamily: fonts.mono, fontSize: 12 }}>
        {usd(c.allocationUsd)} allocated · realized {usd(c.realizedUsd, true)} · share {c.profitSharePct ? `${c.profitSharePct}%` : "none"}
      </Text>
      {c.positions.map((p) => (
        <View key={p.symbol} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SidePill side={p.side} />
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold }}>{base(p.symbol)}</Text>
          <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>
            {p.leverage}x · {usd(p.sizeUsd)}
          </Text>
          <Text style={{ marginLeft: "auto", color: toneColor(p.roePct), fontFamily: fonts.monoBold }}>{pct(p.roePct)}</Text>
        </View>
      ))}
      {c.feeOwedUsd >= 0.01 ? (
        <Notice icon="cash-outline">
          You owe @{c.leader.handle} {usd(c.feeOwedUsd)} profit share. Pay it in Finance, then Trading.
        </Notice>
      ) : null}
      {err ? <ErrorText>{err}</ErrorText> : null}
      {c.status !== "stopped" ? (
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          <Button title="Edit" small onPress={() => setEditing(true)} />
          <Button title={c.status === "active" ? "Pause" : "Resume"} small loading={busy === "pause"} onPress={() => void act("pause", () => api(`/api/social/trading/copies/${c.id}`, { method: "PATCH", body: { paused: c.status === "active" } }))} />
          <Button title="Stop" small loading={busy === "stop"} onPress={() => void act("stop", () => api(`/api/social/trading/copies/${c.id}`, { method: "DELETE" }))} />
          {c.positions.length ? <Button title="Stop and close" small kind="danger" loading={busy === "close"} onPress={() => void act("close", () => api(`/api/social/trading/copies/${c.id}?close=1`, { method: "DELETE" }))} /> : null}
        </View>
      ) : null}
      {c.feeOwedUsd >= 0.01 ? <Button title="Pay in Finance" kind="primary" small onPress={() => router.push({ pathname: "/(tabs)/bank", params: { tab: "trading" } })} /> : null}
      {editing ? (
        <CopySheet
          leader={c.leader}
          profitSharePct={c.profitSharePct}
          existing={c}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            onChange();
          }}
        />
      ) : null}
    </Card>
  );
}

/** Who you copy (with their PnL, positions and what you owe), and who copies you. */
export default function Copies() {
  const [mine, setMine] = useState<Copy[] | null>(null);
  const [copiers, setCopiers] = useState<{ id: string; follower: Copy["leader"]; allocationUsd: number; feeOwedUsd: number; status: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ copies: Copy[] }>("/api/social/trading/copies").then((r) => setMine(r.copies)).catch((e: Error) => setErr(e.message));
    api<{ copiers: typeof copiers }>("/api/social/trading/copiers").then((r) => setCopiers(r.copiers)).catch(() => undefined);
  }, []);
  useEffect(load, [load]);
  return (
    <Screen refreshing={false} onRefresh={load}>
      <Stack.Screen options={{ title: "Copy trading" }} />
      {err ? <ErrorText>{err}</ErrorText> : null}
      {!mine && !err ? (
        <Skeleton lines={3} />
      ) : mine && mine.length === 0 ? (
        <Empty title="You don't copy anyone yet" icon="copy-outline">
          <P faint style={{ textAlign: "center" }}>Find traders, check their record, and copy them with an amount you choose.</P>
          <Button title="See traders" kind="primary" small onPress={() => router.push("/social/traders")} />
        </Empty>
      ) : (
        mine?.map((c) => <CopyCard key={c.id} c={c} onChange={load} />)
      )}
      {copiers.length ? (
        <Card label={`Copying you · ${copiers.length}`}>
          {copiers.map((c) => (
            <View key={c.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
              <SocialAvatar a={c.follower} size={30} />
              <Text style={{ flex: 1, color: colors.fg, fontFamily: fonts.textBold }}>@{c.follower.handle}</Text>
              <Text style={{ color: colors.fg3, fontFamily: fonts.mono, fontSize: 12 }}>
                {usd(c.allocationUsd)}
                {c.feeOwedUsd >= 0.01 ? ` · owes ${usd(c.feeOwedUsd)}` : ""}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
