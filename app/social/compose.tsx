import { Stack, router, useLocalSearchParams } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { PostItem, SocialComposer, type SocialPost, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Card, ErrorText, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

interface Draft {
  id: string;
  body: { text?: string; poll?: { options: string[]; minutes: number }; community?: string; sensitive?: boolean };
}

/** Write a post, a comment (?reply=), a quote (?quote=), an edit (?edit=), a post in a community
 * (?community=), or finish a draft (?draft=). */
export default function Compose() {
  const { quote, reply, edit, community, draft } = useLocalSearchParams<{ quote?: string; reply?: string; edit?: string; community?: string; draft?: string }>();
  const me = useApi<SocialStatus>("/api/social/me");
  const about = quote ?? reply ?? edit;
  const other = useApi<{ post: SocialPost }>(about ? `/api/social/posts/${about}` : null);
  const drafts = useApi<{ drafts: Draft[] }>(draft ? "/api/social/drafts" : null);
  const d = drafts.data?.drafts.find((x) => x.id === draft);
  const profile = me.data?.member ? me.data.profile : null;
  const waiting = (edit && !other.data) || (draft && !d);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: edit ? "Edit post" : reply ? "Comment" : quote ? "Quote" : draft ? "Draft" : "New post" }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        {me.error && <ErrorText>{me.error}</ErrorText>}
        {(!me.data && !me.error) || waiting ? <Skeleton lines={1} /> : null}
        {me.data && !profile && <ErrorText>Join Orvyn Social first, from the Social tab.</ErrorText>}
        {reply && other.data ? (
          <View>
            <PostItem post={other.data.post} last />
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginBottom: 6 }}>
              Replying to <Text style={{ color: colors.accent }}>@{other.data.post.author.handle}</Text>
            </Text>
          </View>
        ) : null}
        {profile && !waiting ? (
          <Card>
            <SocialComposer bare autoFocus me={profile} replyTo={reply} quoteOf={quote} edit={edit ? other.data?.post : undefined} community={community} draft={d} onPosted={() => router.back()} />
          </Card>
        ) : null}
        {edit ? <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>Posts can be edited for 10 minutes after posting. The earlier text stays visible to anyone who asks.</Text> : null}
        {quote && other.data ? (
          <Card style={{ paddingVertical: 2, opacity: 0.9 }}>
            <PostItem post={other.data.post} last />
          </Card>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
