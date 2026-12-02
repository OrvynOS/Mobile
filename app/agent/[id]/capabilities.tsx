import { useState } from "react";
import { Alert, Text } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { api } from "@/api";
import { num } from "@/format";
import type { AgentDetails } from "@/types";
import { Button, Card, ErrorText, Row, Screen, Section, Skeleton, Toggle, success, t, type IconName } from "@/ui";
import { useApi } from "@/useApi";
import { CapabilityTile } from "@/PlatformLogo";

const GROUPS: { start: "acts" | "asks" | "on"; title: string; text: string; icon: IconName }[] = [
  { start: "acts", title: "Acts in Copilot", text: "Trades, pays, hires, posts and publishes, only in Copilot sessions and inside its limits.", icon: "flash" },
  { start: "asks", title: "Works on its own", text: "Runs without Copilot. Check its settings before you turn it on.", icon: "sparkles" },
  { start: "on", title: "Looks things up", text: "Market data, guides and knowledge. It can't move funds or post.", icon: "analytics" },
];

/** Everything the agent can do: turn each one on or off, or tap it for its settings. */
export default function Capabilities() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, refreshing, refresh } = useApi<AgentDetails>(`/api/agents/${id}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function change(key: string, run: () => Promise<string | null>) {
    setBusy(key);
    setProblem(null);
    try {
      setProblem(await run());
      success();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      await refresh();
      setBusy(null);
    }
  }

  const toggle = (capId: string, enabled: boolean) =>
    change(capId, async () => {
      await api(`/api/agents/${id}/capabilities/${capId}`, { method: "PATCH", body: { enabled } });
      return null;
    });

  const list = data?.capabilities ?? [];
  const off = list.filter((c) => !c.enabled && c.start !== "asks");
  const extra = off.reduce((sum, c) => sum + c.feeSharePct, 0);

  function all() {
    Alert.alert(
      `Turn on ${off.length} ${off.length === 1 ? "capability" : "capabilities"}?`,
      `${off.map((c) => c.name).join(", ")}.\n\nEach keeps its saved limits, or starts with the default ones.${extra > 0 ? ` ${extra}% more of its token income will be set aside for them.` : ""} ${data?.agent.autopilotEnabled ? "Copilot is on, so the agent can use them from its next session." : "Copilot is off, so it won't act with them until you turn it on."} What works on its own stays as it is.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Turn them on",
          onPress: () =>
            void change("all", async () => {
              const r = await api<{ failed: { name: string; error: string }[] }>(`/api/agents/${id}/capabilities/all`, { method: "POST", body: {} });
              return r.failed.length ? `Everything else is on. Couldn't turn on ${r.failed.map((f) => `${f.name} (${f.error})`).join("; ")}` : null;
            }),
        },
      ],
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ title: "Capabilities" }} />
      <Text style={t.hint}>Your agent has everything in the Orvyn agent stack. Turning something off keeps its settings and budget.</Text>
      {(error || problem) && <ErrorText>{error ?? problem}</ErrorText>}
      {!data && !error && <Skeleton lines={3} />}
      {off.length > 0 && <Button kind="primary" title={`Turn on everything (${off.length})`} icon="flash" loading={busy === "all"} onPress={all} />}
      {GROUPS.map((g) => {
        const mine = list.filter((c) => c.start === g.start);
        if (!mine.length) return null;
        return (
          <Section key={g.start} title={`${g.title} · ${mine.filter((c) => c.enabled).length} of ${mine.length} on`}>
            <Text style={t.hint}>{g.text}</Text>
            <Card style={{ paddingVertical: 4 }}>
              {mine.map((c, i) => (
                <Row
                  key={c.id}
                  left={<CapabilityTile id={c.id} on={c.enabled} />}
                  title={c.name}
                  subtitle={c.budgetBnb > 0 || (c.enabled && c.feeSharePct > 0) ? `${c.enabled ? `${c.feeSharePct}% of income · ` : ""}${num(c.budgetBnb, 4)} BNB budget` : c.summary}
                  onPress={() => router.push(`/agent/${id}/capability/${c.id}`)}
                  right={<Toggle value={c.enabled} disabled={busy !== null} onChange={(v) => void toggle(c.id, v)} />}
                  last={i === mine.length - 1}
                />
              ))}
            </Card>
          </Section>
        );
      })}
    </Screen>
  );
}
