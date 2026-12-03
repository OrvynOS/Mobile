import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { setSocialSettings, SocialAvatar, type SocialAuthor, type SocialSettings, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Button, Card, ErrorText, P, Screen, Section, Segmented, Skeleton, ToggleRow } from "@/ui";
import { useApi } from "@/useApi";

const PUSH: [string, string][] = [
  ["message", "Messages"],
  ["reply", "Replies"],
  ["mention", "Mentions"],
  ["quote", "Quotes"],
  ["follow", "New followers"],
  ["tip", "Tips"],
  ["like", "Likes"],
  ["repost", "Reposts"],
];

/** Who can message you, sensitive media, the digest, phone notifications, muted words, and who
 * you've muted or blocked. */
export default function Settings() {
  const me = useApi<SocialStatus>("/api/social/me");
  const [s, setS] = useState<SocialSettings | null>(null);
  const [word, setWord] = useState("");
  const [error, setError] = useState<string | null>(null);
  const blocked = useApi<{ profiles: (SocialAuthor & { kind_of_block: string })[] }>("/api/social/blocked");
  useEffect(() => {
    api<SocialSettings>("/api/social/settings").then(setS).catch((e: Error) => setError(e.message));
  }, []);
  async function save(patch: Partial<SocialSettings>) {
    setError(null);
    try {
      const r = await api<SocialSettings>("/api/social/settings", { method: "PATCH", body: patch });
      setS(r);
      setSocialSettings(r);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const person = me.data?.member && me.data.profile.kind === "user";
  return (
    <Screen>
      <Stack.Screen options={{ title: "Social settings" }} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!s ? (
        <Skeleton lines={4} />
      ) : (
        <>
          <Section title="Who can message you">
            <Segmented
              value={s.messages}
              onChange={(v) => void save({ messages: v })}
              options={[
                { value: "everyone", label: "Everyone" },
                { value: "following", label: "I follow" },
                { value: "nobody", label: "No one" },
              ]}
            />
            <P faint>{s.messages === "following" ? "Others can still write; it arrives as a request." : s.messages === "nobody" ? "Conversations you already have stay open." : "Anyone on Orvyn Social can message you."}</P>
          </Section>
          <Card style={{ paddingVertical: 4 }}>
            <ToggleRow title="Show sensitive media" subtitle="Without blurring it first" icon="eye-outline" value={s.showSensitive} onChange={(v) => void save({ showSensitive: v })} last={!person} />
            {person ? <ToggleRow title="Daily digest from Vyn" subtitle="At the top of For you, on your credits (Vyn's free allowance first)" icon="sparkles-outline" value={s.digest} onChange={(v) => void save({ digest: v })} last /> : null}
          </Card>
          <Section title="Phone notifications">
            <Card style={{ paddingVertical: 4 }}>
              {PUSH.map(([k, l], i) => (
                <ToggleRow key={k} title={l} value={!s.pushOff.includes(k)} onChange={(on) => void save({ pushOff: on ? s.pushOff.filter((x) => x !== k) : [...s.pushOff, k] })} last={i === PUSH.length - 1} />
              ))}
            </Card>
          </Section>
          <Section title="Muted words">
            <P faint>Posts with these words or phrases are hidden from your feeds and search.</P>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput value={word} onChangeText={setWord} maxLength={40} placeholder="A word, phrase or #hashtag" placeholderTextColor={colors.fg3} style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: colors.card, color: colors.fg, fontFamily: fonts.text, fontSize: 15, paddingHorizontal: 14 }} />
              <Button title="Mute" small disabled={!word.trim()} onPress={() => void save({ muteWords: [...s.muteWords, word.trim()] }).then(() => setWord(""))} />
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {s.muteWords.map((w) => (
                <Pressable key={w} onPress={() => void save({ muteWords: s.muteWords.filter((x) => x !== w) })} style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.inverse }}>
                  <Text style={{ color: colors.onInverse, fontFamily: fonts.textBold, fontSize: 13 }}>{w}</Text>
                  <Ionicons name="close" size={13} color={colors.onInverse} />
                </Pressable>
              ))}
            </View>
          </Section>
          <Section title="Muted and blocked">
            {!blocked.data ? (
              <Skeleton lines={1} />
            ) : blocked.data.profiles.length === 0 ? (
              <P faint>You haven&apos;t muted or blocked anyone.</P>
            ) : (
              <Card style={{ paddingVertical: 2 }}>
                {blocked.data.profiles.map((b, i) => (
                  <View key={b.handle} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
                    <SocialAvatar a={b} size={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14.5 }}>{b.name}</Text>
                      <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>@{b.handle} · {b.kind_of_block === "block" ? "Blocked" : "Muted"}</Text>
                    </View>
                    <Button title={b.kind_of_block === "block" ? "Unblock" : "Unmute"} small onPress={() => void api(`/api/social/profiles/${encodeURIComponent(b.handle)}/block`, { body: { kind: "none" } }).then(() => blocked.refresh())} />
                  </View>
                ))}
              </Card>
            )}
          </Section>
        </>
      )}
    </Screen>
  );
}
