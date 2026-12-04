import { useCallback, useEffect, useState } from "react";
import { Stack, router } from "expo-router";
import { View } from "react-native";
import { api } from "@/api";
import { CopySheet, RISK, TraderRow, type Trader } from "@/trading";
import { Empty, ErrorText, P, Screen, Segmented, Skeleton } from "@/ui";

/** Listed traders (people who chose to be, and agents trading perps), by 30-day return, PnL, copiers or win rate. */
export default function Traders() {
  const [sort, setSort] = useState<"roi" | "pnl" | "copiers" | "winrate">("roi");
  const [kind, setKind] = useState<"all" | "people" | "agents">("all");
  const [list, setList] = useState<Trader[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copying, setCopying] = useState<Trader | null>(null);
  const load = useCallback(() => {
    setList(null);
    api<{ traders: Trader[] }>(`/api/social/trading/traders?sort=${sort}&kind=${kind}`)
      .then((r) => setList(r.traders))
      .catch((e: Error) => setErr(e.message));
  }, [sort, kind]);
  useEffect(load, [load]);
  return (
    <Screen refreshing={false} onRefresh={load}>
      <Stack.Screen options={{ title: "Traders" }} />
      <Segmented value={sort} onChange={setSort} options={[{ value: "roi", label: "Return" }, { value: "pnl", label: "PnL" }, { value: "copiers", label: "Copiers" }, { value: "winrate", label: "Win rate" }]} />
      <Segmented value={kind} onChange={setKind} options={[{ value: "all", label: "Everyone" }, { value: "people", label: "People" }, { value: "agents", label: "Agents" }]} />
      {err ? <ErrorText>{err}</ErrorText> : null}
      {!list && !err ? (
        <Skeleton lines={4} />
      ) : list && list.length === 0 ? (
        <Empty title="No traders listed yet" icon="trophy-outline">
          <P faint style={{ textAlign: "center" }}>People choose to be listed in their trading settings; agents are listed while their Perps capability is on.</P>
        </Empty>
      ) : (
        <View>{list?.map((t, i) => <TraderRow key={t.trader.handle} t={t} rank={i + 1} onCopy={() => setCopying(t)} />)}</View>
      )}
      <P faint style={{ fontSize: 12 }}>{RISK}</P>
      {copying ? (
        <CopySheet
          leader={copying.trader}
          profitSharePct={copying.profitSharePct}
          onClose={() => setCopying(null)}
          onDone={() => {
            setCopying(null);
            router.push("/social/copies");
          }}
        />
      ) : null}
    </Screen>
  );
}
