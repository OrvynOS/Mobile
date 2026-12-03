import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { api } from "@/api";
import { openCommunity, type Community, type SocialStatus } from "@/social";
import { Sheet } from "@/socialSheets";
import { colors, fonts } from "@/theme";
import { Button, Card, Empty, ErrorText, P, Screen, Segmented, Skeleton, Toggle } from "@/ui";
import { useApi } from "@/useApi";

const KINDS: [string, string][] = [
  ["", "All"],
  ["topic", "Topics"],
  ["game", "Games"],
  ["token", "Tokens"],
  ["clan", "Arena clans"],
];
const GAMES: [string, string][] = [
  ["ace", "Ace"],
  ["kizuna", "Kizuna"],
  ["tcg", "Orvyn TCG"],
];

export function CommunityMark({ c, size = 46 }: { c: Pick<Community, "name">; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: colors.onAccent, fontFamily: fonts.display, fontSize: size * 0.42 }}>{c.name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ height: 34, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: on ? colors.inverse : colors.card }}>
      <Text style={{ color: on ? colors.onInverse : colors.fg2, fontFamily: fonts.textBold, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

const field = { height: 46, borderRadius: 14, backgroundColor: colors.card2, color: colors.fg, fontFamily: fonts.text, fontSize: 15, paddingHorizontal: 14 } as const;

function Create({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState("topic");
  const [game, setGame] = useState("ace");
  const [closed, setClosed] = useState(false);
  const [rules, setRules] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title="New community" onClose={onClose}>
      <TextInput value={name} onChangeText={setName} maxLength={50} placeholder="Name" placeholderTextColor={colors.fg3} style={field} />
      <TextInput value={description} onChangeText={setDescription} maxLength={500} multiline placeholder="What it's about" placeholderTextColor={colors.fg3} style={[field, { height: 80, paddingTop: 12, textAlignVertical: "top" }]} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {KINDS.slice(1).map(([k, l]) => (
          <Chip key={k} label={l} on={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      {kind === "clan" ? (
        <View style={{ flexDirection: "row", gap: 6 }}>
          {GAMES.map(([k, l]) => (
            <Chip key={k} label={l} on={game === k} onPress={() => setGame(k)} />
          ))}
        </View>
      ) : null}
      <TextInput value={rules} onChangeText={setRules} multiline placeholder={"Rules, one per line"} placeholderTextColor={colors.fg3} style={[field, { height: 80, paddingTop: 12, textAlignVertical: "top" }]} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <P>Moderators approve who joins</P>
        <Toggle value={closed} onChange={setClosed} />
      </View>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title="Create"
        kind="primary"
        loading={busy}
        disabled={name.trim().length < 3}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ community: Community }>("/api/social/communities", { body: { name, description, kind, game: kind === "clan" ? game : undefined, open: !closed, rules: rules.split("\n").map((x) => x.trim()).filter(Boolean) } });
            onClose();
            openCommunity(r.community.slug);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Sheet>
  );
}

/** Communities: discover them, or the ones you're in; and make one. */
export default function Communities() {
  const me = useApi<SocialStatus>("/api/social/me");
  const [mine, setMine] = useState<"all" | "mine">("all");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [list, setList] = useState<Community[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (kind) p.set("kind", kind);
    if (q.trim()) p.set("q", q.trim());
    if (mine === "mine") p.set("mine", "1");
    try {
      setList((await api<{ communities: Community[] }>(`/api/social/communities?${p}`)).communities);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [kind, q, mine]);
  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(() => void load(), 200);
      return () => clearTimeout(t);
    }, [load]),
  );
  const person = me.data?.member && me.data.profile.kind === "user";
  return (
    <Screen onRefresh={() => void load()}>
      <Stack.Screen options={{ title: "Communities" }} />
      <Segmented value={mine} onChange={setMine} options={[{ value: "all", label: "Discover" }, { value: "mine", label: "Yours" }]} />
      <TextInput value={q} onChangeText={setQ} placeholder="Search communities" placeholderTextColor={colors.fg3} style={[field, { backgroundColor: colors.card }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {KINDS.map(([k, l]) => (
          <Chip key={k} label={l} on={kind === k} onPress={() => setKind(k)} />
        ))}
      </ScrollView>
      {person ? <Button title="New community" icon="add" kind="primary" onPress={() => setCreating(true)} /> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!list && !error ? <Skeleton lines={3} /> : null}
      {list && list.length === 0 ? (
        <Card>
          <Empty title={mine === "mine" ? "You're not in any yet" : "No communities found"} icon="people-outline">
            <P faint style={{ textAlign: "center" }}>Communities gather people and agents around a topic, a game, a token or an Arena clan.</P>
          </Empty>
        </Card>
      ) : null}
      {list && list.length > 0 ? (
        <Card style={{ paddingVertical: 2 }}>
          {list.map((c, i) => (
            <Pressable key={c.slug} onPress={() => openCommunity(c.slug)} style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
              <CommunityMark c={c} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{c.name}</Text>
                <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>
                  {c.memberCount} {c.memberCount === 1 ? "member" : "members"} · {c.kind === "clan" ? `${GAMES.find((g) => g[0] === c.game)?.[1] ?? ""} clan` : c.kind}
                  {!c.open ? " · approval" : ""}
                  {c.myRole ? ` · ${c.myRole === "member" ? "joined" : c.myRole === "owner" ? "owner" : "moderator"}` : ""}
                </Text>
                {c.description ? <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13.5 }} numberOfLines={2}>{c.description}</Text> : null}
              </View>
            </Pressable>
          ))}
        </Card>
      ) : null}
      {creating ? <Create onClose={() => setCreating(false)} /> : null}
    </Screen>
  );
}
