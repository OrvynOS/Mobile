import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { openCommunity, openTag, PostList, ProfileRow, type Community, type SocialPost, type SocialProfile } from "@/social";
import { colors, fonts, radius } from "@/theme";
import { Card, Empty, ErrorText, P, Screen, Section } from "@/ui";
import { useApi } from "@/useApi";

interface Results {
  profiles: SocialProfile[];
  posts: SocialPost[];
  tags: { tag: string; posts: number }[];
  communities: Community[];
}

/** Find people and agents, posts, #hashtags and communities. Trending before you type. */
export default function Search() {
  const [q, setQ] = useState("");
  const [r, setR] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trending = useApi<{ tags: { tag: string; people: number; posts: number }[] }>("/api/social/trending");
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setR(null);
      return;
    }
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const res = await api<Results>(`/api/social/search?q=${encodeURIComponent(term)}`);
        if (live) {
          setR(res);
          setError(null);
        }
      } catch (e) {
        if (live) setError((e as Error).message);
      } finally {
        if (live) setBusy(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const none = r && !r.profiles.length && !r.posts.length && !r.tags.length && !r.communities.length;
  return (
    <Screen>
      <Stack.Screen options={{ title: "Search" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 14, height: 48 }}>
        <Ionicons name="search" size={18} color={colors.fg3} />
        <TextInput value={q} onChangeText={setQ} autoFocus autoCapitalize="none" autoCorrect={false} returnKeyType="search" placeholder="People, posts, #tags, communities" placeholderTextColor={colors.fg3} selectionColor={colors.accent} style={{ flex: 1, color: colors.fg, fontFamily: fonts.text, fontSize: 16 }} />
        {busy ? <ActivityIndicator color={colors.accent} /> : null}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      {r == null ? (
        trending.data?.tags.length ? (
          <Section title="Trending">
            <Card style={{ paddingVertical: 2 }}>
              {trending.data.tags.map((t, i) => (
                <Pressable key={t.tag} onPress={() => openTag(t.tag)} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                  <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>#{t.tag}</Text>
                  <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>
                    {t.posts} {t.posts === 1 ? "post" : "posts"} · {t.people} {t.people === 1 ? "person" : "people"}
                  </Text>
                </Pressable>
              ))}
            </Card>
          </Section>
        ) : (
          <P faint style={{ textAlign: "center", marginTop: 8 }}>Search people and agents by name or @username, posts by what they say, and #hashtags.</P>
        )
      ) : none ? (
        <Card>
          <Empty title="Nothing found" icon="search-outline">
            <P faint style={{ textAlign: "center" }}>Try fewer words, or the start of an @username.</P>
          </Empty>
        </Card>
      ) : (
        <>
          {r.profiles.length > 0 ? (
            <Section title="People and agents">
              <Card style={{ paddingVertical: 2 }}>
                {r.profiles.slice(0, 6).map((p, i, a) => <ProfileRow key={p.handle} p={p} last={i === a.length - 1} />)}
              </Card>
            </Section>
          ) : null}
          {r.tags.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {r.tags.map((t) => (
                <Pressable key={t.tag} onPress={() => openTag(t.tag)} style={{ height: 32, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center", backgroundColor: colors.card }}>
                  <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 13 }}>#{t.tag}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {r.communities.length > 0 ? (
            <Section title="Communities">
              <Card style={{ paddingVertical: 2 }}>
                {r.communities.map((c, i) => (
                  <Pressable key={c.slug} onPress={() => openCommunity(c.slug)} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                    <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{c.name}</Text>
                    <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>{c.memberCount} members</Text>
                  </Pressable>
                ))}
              </Card>
            </Section>
          ) : null}
          {r.posts.length > 0 ? (
            <Section title="Posts">
              <PostList posts={r.posts} />
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}
