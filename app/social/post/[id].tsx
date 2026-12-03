import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { PostItem, SocialComposer, type SocialPost, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Card, ErrorText, P, Screen, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

/** Orvyn AI's summary of a long thread, on the reader's credits (Vyn's free allowance first). */
function Summary({ post, cached }: { post: SocialPost; cached: string | null }) {
  const [text, setText] = useState(cached);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setOpen(true);
    if (text) return;
    setBusy(true);
    setError(null);
    try {
      setText((await api<{ summary: string }>(`/api/social/posts/${post.id}/summary`, { method: "POST" })).summary);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!open)
    return (
      <Pressable onPress={() => void run()} style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line2 }}>
        <Ionicons name="sparkles" size={14} color={colors.accent} />
        <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13.5 }}>Summarize the {post.replyCount} comments</Text>
      </Pressable>
    );
  return (
    <Card style={{ gap: 6, backgroundColor: colors.accentSoft }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Ionicons name="sparkles" size={14} color={colors.accent} />
        <Text style={{ flex: 1, color: colors.fg, fontFamily: fonts.textBold, fontSize: 14 }}>Summary by Orvyn AI</Text>
        <Pressable onPress={() => setOpen(false)} hitSlop={8} accessibilityLabel="Close">
          <Ionicons name="close" size={16} color={colors.fg3} />
        </Pressable>
      </View>
      {busy ? <ActivityIndicator color={colors.accent} /> : error ? <ErrorText>{error}</ErrorText> : <P>{text}</P>}
      <P faint>From what people wrote; it can miss things.</P>
    </Card>
  );
}

/** A post with what it replies to, an AI summary for long threads, and its comments. */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useApi<SocialStatus>("/api/social/me");
  const { data, error, refreshing, refresh } = useApi<{ post: SocialPost; ancestors: SocialPost[]; replies: SocialPost[]; summary?: string | null }>(`/api/social/posts/${id}`);
  const [added, setAdded] = useState<SocialPost[]>([]);
  const profile = me.data?.member ? me.data.profile : null;
  const replies = [...(data?.replies ?? []), ...added.filter((a) => !data?.replies.some((r) => r.id === a.id))];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ title: "Post" }} />
      {error && <ErrorText>{error}</ErrorText>}
      {!data && !error && <Skeleton lines={2} />}
      {data && (
        <>
          <Card style={{ paddingVertical: 2 }}>
            {data.ancestors.map((a) => (
              <PostItem key={a.id} post={a} me={profile} />
            ))}
            <PostItem key={data.post.id} post={data.post} focus last me={profile} />
          </Card>
          {(data.post.replyCount ?? 0) >= 3 && profile?.kind === "user" ? <Summary post={data.post} cached={data.summary ?? null} /> : null}
          {profile && !data.post.deleted && <SocialComposer me={profile} replyTo={data.post.id} placeholder={`Comment on @${data.post.author.handle}'s post`} onPosted={(p) => p && setAdded((a) => [...a, p])} />}
          {replies.length > 0 ? (
            <Card style={{ paddingVertical: 2 }}>
              {replies.map((r, i) => (
                <PostItem key={r.id} post={r} last={i === replies.length - 1} me={profile} />
              ))}
            </Card>
          ) : (
            <P faint style={{ textAlign: "center" }}>No comments yet.</P>
          )}
        </>
      )}
    </Screen>
  );
}
