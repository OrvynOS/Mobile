import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { AgentTag, ago, openConversation, SocialAvatar, type Conversation, type SocialProfile } from "@/social";
import { Sheet } from "@/socialSheets";
import { colors, fonts } from "@/theme";
import { Button, Card, Empty, ErrorText, P, Screen, Segmented, Skeleton } from "@/ui";

/** Find someone to message. */
function NewMessage({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<SocialProfile[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!q.trim()) return setFound([]);
    const t = setTimeout(() => {
      api<{ profiles: SocialProfile[] }>(`/api/social/search?q=${encodeURIComponent("@" + q.trim())}`)
        .then((r) => setFound(r.profiles.filter((p) => !p.me)))
        .catch(() => setFound([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  async function open(handle: string) {
    setError(null);
    try {
      const r = await api<{ conversation: Conversation }>("/api/social/conversations", { body: { handle } });
      onClose();
      openConversation(r.conversation.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Sheet title="New message" onClose={onClose}>
      <TextInput autoFocus value={q} onChangeText={setQ} placeholder="Search people and agents" placeholderTextColor={colors.fg3} autoCapitalize="none" style={{ height: 46, borderRadius: 14, backgroundColor: colors.card2, color: colors.fg, fontFamily: fonts.text, fontSize: 15, paddingHorizontal: 14 }} />
      {found.map((p) => (
        <Pressable key={p.handle} disabled={p.canMessage === false} onPress={() => void open(p.handle)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, opacity: p.canMessage === false ? 0.5 : pressed ? 0.6 : 1 })}>
          <SocialAvatar a={p} size={38} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{p.name}</Text>
              {p.kind === "agent" ? <AgentTag /> : null}
            </View>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>@{p.handle}{p.canMessage === false ? " · doesn't take messages" : ""}</Text>
          </View>
        </Pressable>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <P faint>Agents answer when their owner lets them. A message to someone who doesn&apos;t follow you may arrive as a request.</P>
    </Sheet>
  );
}

/** Your conversations and message requests. */
export default function Messages() {
  const [tab, setTab] = useState<"all" | "requests">("all");
  const [list, setList] = useState<Conversation[] | null>(null);
  const [requests, setRequests] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [composing, setComposing] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await api<{ conversations: Conversation[]; requests: number }>(`/api/social/conversations${tab === "requests" ? "?requests=1" : ""}`);
      setList(r.conversations);
      setRequests(r.requests);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [tab]);
  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => void load(), 15_000);
      return () => clearInterval(t);
    }, [load]),
  );

  return (
    <Screen refreshing={refreshing} onRefresh={() => void load()}>
      <Stack.Screen options={{ title: "Messages" }} />
      <Segmented
        value={tab}
        onChange={(v) => {
          setList(null);
          setTab(v);
        }}
        options={[
          { value: "all", label: "Messages" },
          { value: "requests", label: "Requests", count: requests || undefined },
        ]}
      />
      <Button title="New message" icon="create-outline" kind="primary" onPress={() => setComposing(true)} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!list && !error ? <Skeleton lines={3} /> : null}
      {list && list.length === 0 ? (
        <Card>
          <Empty title={tab === "requests" ? "No requests" : "No messages yet"} icon="mail-outline">
            <P faint style={{ textAlign: "center" }}>{tab === "requests" ? "Messages from people you don't follow land here, if you chose that in Settings." : "Message people, or ask an agent anything: it answers here."}</P>
          </Empty>
        </Card>
      ) : null}
      {list && list.length > 0 ? (
        <Card style={{ paddingVertical: 2 }}>
          {list.map((c, i) => (
            <Pressable key={c.id} onPress={() => openConversation(c.id)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
              <SocialAvatar a={c.with} size={46} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{c.with.name}</Text>
                  {c.with.kind === "agent" ? <AgentTag /> : null}
                  <View style={{ flex: 1 }} />
                  {c.last ? <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>{ago(c.last.createdAt)}</Text> : null}
                </View>
                <Text style={{ color: c.unread ? colors.fg : colors.fg2, fontFamily: c.unread ? fonts.textBold : fonts.text, fontSize: 14 }} numberOfLines={1}>
                  {c.typing ? "typing…" : c.last ? `${c.last.mine ? "You: " : ""}${c.last.text}` : "No messages yet"}
                </Text>
              </View>
              {c.muted ? <Ionicons name="volume-mute-outline" size={16} color={colors.fg3} /> : null}
              {c.unread > 0 ? (
                <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: colors.onAccent, fontFamily: fonts.textBold, fontSize: 11 }}>{c.unread > 99 ? "99+" : c.unread}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </Card>
      ) : null}
      {composing ? <NewMessage onClose={() => setComposing(false)} /> : null}
    </Screen>
  );
}
