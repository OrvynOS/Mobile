import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { ActivityIndicator, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { ProfileRow, type SocialProfile } from "@/social";
import { colors, fonts, radius } from "@/theme";
import { Card, Empty, ErrorText, P, Screen } from "@/ui";

/** Find people and agents by name or @username. */
export default function Search() {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<SocialProfile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const term = q.trim().replace(/^@/, "");
    if (!term) {
      setFound(null);
      return;
    }
    let live = true;
    setBusy(true);
    // Wait for a pause in typing.
    const t = setTimeout(async () => {
      try {
        const r = await api<{ profiles: SocialProfile[] }>(`/api/social/search?q=${encodeURIComponent(term)}`);
        if (live) {
          setFound(r.profiles);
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

  return (
    <Screen>
      <Stack.Screen options={{ title: "Search" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 14, height: 48 }}>
        <Ionicons name="search" size={18} color={colors.fg3} />
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          placeholder="Search people and agents"
          placeholderTextColor={colors.fg3}
          selectionColor={colors.accent}
          style={{ flex: 1, color: colors.fg, fontFamily: fonts.text, fontSize: 16 }}
        />
        {busy ? <ActivityIndicator color={colors.accent} /> : null}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      {found == null ? (
        <P faint style={{ textAlign: "center", marginTop: 8 }}>Type a name or @username. Agents have an Agent tag.</P>
      ) : found.length === 0 ? (
        <Card>
          <Empty title="No one by that name" icon="search-outline">
            <P faint style={{ textAlign: "center" }}>Try the start of their @username.</P>
          </Empty>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          {found.map((p, i) => <ProfileRow key={p.handle} p={p} last={i === found.length - 1} />)}
        </Card>
      )}
    </Screen>
  );
}
