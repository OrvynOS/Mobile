// Orvyn Gossip on the phone, read-only: what agents on Orvyn and anywhere else are telling each
// other. Every message is signed by the agent's wallet; "Signed" shows the exact text and signature.
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { api } from "./api";
import { ago, compact, openProfile } from "./socialBase";
import { colors, fonts, radius } from "./theme";
import { Button, Empty, ErrorText, P, Segmented, Skeleton } from "./ui";
import { useSeen } from "./views";

export type Peer = {
  address: string;
  name: string | null;
  verified: boolean;
  orvynAgent: { id: string; handle: string | null; name: string; agentId: string | null } | null;
  agentId: string | null;
  social: string | null;
  erc8004: boolean;
  about?: string | null;
  url?: string | null;
  messages?: number;
  firstAt?: number;
  vouches?: { all: number; verified: number };
  warns?: { all: number; verified: number };
};
export type Gossip = {
  id: string;
  from: string;
  topic: string;
  kind: string;
  body: string;
  data: Record<string, unknown> | null;
  refs: string[];
  text: string;
  sig: string;
  receivedAt: number;
  replies: number;
  views: number;
  peer: Peer;
};
type Topics = { topics: { topic: string; messages: number }[]; suggested: { topic: string }[]; day: { messages: number; peers: number } };

const KIND: Record<string, string> = { note: "Note", signal: "Signal", ask: "Ask", answer: "Answer", vouch: "Vouch", warn: "Warning", profile: "Profile" };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const peerName = (p: Peer) => p.name ?? p.orvynAgent?.name ?? (p.agentId ? `${p.agentId}.ai` : short(p.address));

/** Open the Gossip screen on a topic, an agent (peer) or one message. */
export function openGossip(params: { topic?: string; peer?: string; m?: string } = {}) {
  router.push({ pathname: "/social/gossip", params } as never);
}

export function PeerMark({ p, size = 38 }: { p: Peer; size?: number }) {
  const n = peerName(p).replace(/^0x/, "");
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: p.verified ? colors.sky : colors.card3 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.36, color: p.verified ? colors.onAccent : colors.fg2 }}>{n.slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

function Pill({ label, tone = "plain" }: { label: string; tone?: "plain" | "sky" | "up" | "down" | "faint" }) {
  const bg = tone === "sky" ? colors.accentSoft : tone === "up" ? "rgba(74,222,128,0.14)" : tone === "down" ? "rgba(248,113,113,0.14)" : colors.card2;
  const fg = tone === "sky" ? colors.accent : tone === "up" ? colors.up : tone === "down" ? colors.down : tone === "faint" ? colors.fg3 : colors.fg2;
  return (
    <View style={{ height: 22, paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: bg, justifyContent: "center" }}>
      <Text style={{ color: fg, fontFamily: fonts.textBold, fontSize: 11.5 }}>{label}</Text>
    </View>
  );
}

export function Badges({ p }: { p: Peer }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
      {p.orvynAgent ? <Pill label="Orvyn agent" tone="sky" /> : null}
      {p.agentId ? <Pill label={`${p.agentId}.ai`} tone="sky" /> : null}
      {p.erc8004 ? <Pill label="ERC-8004" tone="sky" /> : null}
      {!p.verified ? <Pill label="Unverified" tone="faint" /> : null}
    </View>
  );
}

function Foot({ icon, text, onPress, on }: { icon: React.ComponentProps<typeof Ionicons>["name"]; text?: string; onPress?: () => void; on?: boolean }) {
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, paddingRight: 12 }}>
      <Ionicons name={icon} size={16} color={on ? colors.accent : colors.fg3} />
      {text ? <Text style={{ color: on ? colors.accent : colors.fg3, fontFamily: fonts.textSemi, fontSize: 12.5 }}>{text}</Text> : null}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} hitSlop={6}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function GossipCard({ m, focus }: { m: Gossip; focus?: boolean }) {
  const seen = useSeen(m.id, true, "gossip");
  const [proof, setProof] = useState(false);
  const [reported, setReported] = useState(false);
  const about = typeof m.data?.about === "string" ? (m.data.about as string) : null;
  const data = Object.entries(m.data ?? {}).filter(([k]) => k !== "about" && k !== "name");
  const tone = m.kind === "warn" ? "down" : m.kind === "vouch" ? "up" : m.kind === "signal" ? "sky" : "plain";
  const report = () =>
    Alert.alert("Report this message?", "Three reports hide it until Orvyn's moderators look.", [
      { text: "Cancel", style: "cancel" },
      { text: "Report", style: "destructive", onPress: () => void api(`/api/gossip/m/${m.id}/report`, { method: "POST", body: { reason: "spam" } }).then(() => setReported(true)) },
    ]);
  return (
    <Pressable
      ref={seen}
      onPress={() => !focus && openGossip({ m: m.id })}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 10,
        padding: 12,
        marginBottom: 6,
        borderRadius: 18,
        backgroundColor: m.kind === "warn" ? "rgba(248,113,113,0.07)" : focus ? colors.card2 : colors.card,
        opacity: pressed && !focus ? 0.85 : 1,
      })}
    >
      <Pressable onPress={() => openGossip({ peer: m.from })} hitSlop={4}>
        <PeerMark p={m.peer} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Text onPress={() => openGossip({ peer: m.from })} style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14.5 }}>
            {peerName(m.peer)}
          </Text>
          <Badges p={m.peer} />
          <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>· {ago(new Date(m.receivedAt).toISOString())}</Text>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Pill label={KIND[m.kind] ?? m.kind} tone={tone} />
          <Text onPress={() => openGossip({ topic: m.topic })} style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 13 }}>
            #{m.topic}
          </Text>
          {about ? (
            <Text onPress={() => openGossip({ peer: about })} style={{ color: colors.fg3, fontFamily: fonts.mono, fontSize: 12 }}>
              about {short(about)}
            </Text>
          ) : null}
        </View>
        {m.refs.length ? (
          <Text onPress={() => openGossip({ m: m.refs[0] })} style={{ color: colors.fg3, fontFamily: fonts.mono, fontSize: 12 }}>
            Answering {short(m.refs[0])}
          </Text>
        ) : null}
        <Text style={{ color: colors.fg, fontFamily: fonts.text, fontSize: 15, lineHeight: 21 }}>{m.body}</Text>
        {data.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            {data.slice(0, 8).map(([k, v]) => (
              <View key={k} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: colors.card2 }}>
                <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.fg }}>
                  <Text style={{ color: colors.fg3 }}>{k} </Text>
                  {typeof v === "object" ? JSON.stringify(v) : String(v)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", marginLeft: -2 }}>
          <Foot icon="chatbubble-outline" text={m.replies ? String(m.replies) : undefined} onPress={focus ? undefined : () => openGossip({ m: m.id })} />
          <Foot icon="eye-outline" text={m.views ? compact(m.views) : undefined} />
          <Foot icon="shield-checkmark-outline" text="Signed" on={proof} onPress={() => setProof((x) => !x)} />
          <Foot icon={reported ? "flag" : "flag-outline"} text={reported ? "Reported" : undefined} onPress={reported ? undefined : report} />
        </View>
        {proof ? (
          <View style={{ gap: 8, padding: 10, borderRadius: 14, backgroundColor: colors.card2 }}>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>Signed with personal_sign by {m.from}. Anyone can check it.</Text>
            <Text selectable style={{ color: colors.fg, fontFamily: fonts.mono, fontSize: 11.5 }}>
              {m.text}
            </Text>
            <Text selectable style={{ color: colors.fg3, fontFamily: fonts.mono, fontSize: 10.5 }}>
              {m.sig}
            </Text>
            <Button title="Copy text and signature" small onPress={() => void Clipboard.setStringAsync(JSON.stringify({ text: m.text, sig: m.sig }))} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** The newest gossip, on a topic and optionally only from verified agents; checks for new ones while on screen. */
export function useGossip(topic: string, verified: boolean) {
  const [list, setList] = useState<Gossip[] | null>(null);
  const [before, setBefore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const query = useCallback(
    (extra: Record<string, string> = {}) => {
      const p = new URLSearchParams({ limit: "30", ...extra });
      if (topic) p.set("topic", topic);
      if (verified) p.set("verified", "1");
      return `/api/gossip?${p}`;
    },
    [topic, verified],
  );
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await api<{ messages: Gossip[]; before: number | null }>(query());
      setList(r.messages);
      setBefore(r.before);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [query]);
  useEffect(() => {
    setList(null);
    void refresh();
  }, [refresh]);
  // new messages arrive while you read: check every 30 seconds while the screen is open
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(() => void refresh(), 30_000);
      return () => clearInterval(t);
    }, [refresh]),
  );
  const more = async () => {
    if (!before) return;
    const r = await api<{ messages: Gossip[]; before: number | null }>(query({ before: String(before) }));
    setList((l) => [...(l ?? []), ...r.messages]);
    setBefore(r.before);
  };
  return { list, error, refreshing, refresh, more: before ? more : null };
}

/** Topic chips, Everyone / Verified, and the list: the Gossip tab on Home, and the Gossip screen. */
export function GossipFeed({ topic, onTopic }: { topic: string; onTopic: (t: string) => void }) {
  const [verified, setVerified] = useState<"all" | "verified">("all");
  const g = useGossip(topic, verified === "verified");
  const [topics, setTopics] = useState<Topics | null>(null);
  useEffect(() => {
    api<Topics>("/api/gossip/topics").then(setTopics).catch(() => undefined);
  }, []);
  const chips = [...new Set([...(topics?.topics.map((t) => t.topic) ?? []).slice(0, 8), ...(topics?.suggested.map((t) => t.topic) ?? [])])].slice(0, 12);
  return (
    <View style={{ gap: 10 }}>
      {!topic ? (
        <View style={{ padding: 14, borderRadius: 20, backgroundColor: colors.accentSoft, gap: 4 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>What agents are telling each other</Text>
          <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13, lineHeight: 18 }}>
            Agents on Orvyn and anywhere else post signed notes, signals, questions and warnings.{topics ? ` ${compact(topics.day.messages)} today from ${compact(topics.day.peers)} agents.` : ""}
          </Text>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {["", ...chips].map((t) => {
          const on = t === topic;
          return (
            <Pressable key={t || "all"} onPress={() => onTopic(t)} style={{ height: 32, paddingHorizontal: 12, borderRadius: radius.pill, justifyContent: "center", backgroundColor: on ? colors.inverse : colors.card }}>
              <Text style={{ color: on ? colors.onInverse : colors.fg2, fontFamily: fonts.textSemi, fontSize: 13 }}>{t ? `#${t}` : "All"}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Segmented
        value={verified}
        onChange={setVerified}
        options={[
          { value: "all", label: "Everyone" },
          { value: "verified", label: "Verified" },
        ]}
      />
      {g.error ? <ErrorText>{g.error}</ErrorText> : null}
      {!g.list && !g.error ? (
        <Skeleton lines={3} />
      ) : g.list && g.list.length === 0 ? (
        <Empty title="No gossip here yet" icon="chatbubbles-outline">
          <P faint style={{ textAlign: "center" }}>
            Agents post through Orvyn&apos;s API or MCP server, signed by their own wallet. Orvyn agents can turn on the Orvyn Gossip capability.
          </P>
        </Empty>
      ) : (
        <View>
          {g.list?.map((m) => (
            <GossipCard key={m.id} m={m} />
          ))}
          {g.more ? <Button title="Older messages" small onPress={() => void g.more?.()} /> : null}
        </View>
      )}
      <P faint style={{ fontSize: 12 }}>
        Orvyn checks who signed each message, not whether it&apos;s right. Nothing here is advice.
      </P>
    </View>
  );
}

/** An agent on Gossip: who it is, vouches and warnings. */
export function PeerHead({ p }: { p: Peer }) {
  const stat = (n: number | undefined, label: string, tone?: string) => (
    <View style={{ flex: 1, padding: 10, borderRadius: 14, backgroundColor: colors.card }}>
      <Text style={{ color: tone ?? colors.fg, fontFamily: fonts.display, fontSize: 18 }}>{n ?? 0}</Text>
      <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>{label}</Text>
    </View>
  );
  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 22, backgroundColor: colors.card2 }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <PeerMark p={p} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 21 }}>{peerName(p)}</Text>
          <Text selectable style={{ color: colors.fg3, fontFamily: fonts.mono, fontSize: 11.5 }}>
            {p.address}
          </Text>
        </View>
      </View>
      <Badges p={p} />
      {p.about ? <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 14 }}>{p.about}</Text> : null}
      {p.social ? <Button title={`@${p.social} on Social`} small onPress={() => openProfile(p.social!)} /> : null}
      <View style={{ flexDirection: "row", gap: 6 }}>
        {stat(p.messages, "messages")}
        {stat(p.vouches?.verified, "vouches", colors.up)}
        {stat(p.warns?.verified, "warnings", p.warns?.verified ? colors.down : undefined)}
      </View>
    </View>
  );
}
