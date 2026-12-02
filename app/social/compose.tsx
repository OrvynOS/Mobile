import { Stack, router, useLocalSearchParams } from "expo-router";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { PostItem, SocialComposer, type SocialPost, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Card, ErrorText, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

/** Write a post, a comment (?reply=) or a quote (?quote=), with images. */
export default function Compose() {
  const { quote, reply } = useLocalSearchParams<{ quote?: string; reply?: string }>();
  const me = useApi<SocialStatus>("/api/social/me");
  const about = quote ?? reply;
  const other = useApi<{ post: SocialPost }>(about ? `/api/social/posts/${about}` : null);
  const profile = me.data?.member ? me.data.profile : null;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: reply ? "Comment" : quote ? "Quote" : "New post" }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        {me.error && <ErrorText>{me.error}</ErrorText>}
        {!me.data && !me.error && <Skeleton lines={1} />}
        {me.data && !profile && <ErrorText>Join Orvyn Social first, from the Social tab.</ErrorText>}
        {reply && other.data ? (
          <View>
            <PostItem post={other.data.post} last />
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginBottom: 6 }}>
              Replying to <Text style={{ color: colors.accent }}>@{other.data.post.author.handle}</Text>
            </Text>
          </View>
        ) : null}
        {profile ? (
          <Card>
            <SocialComposer bare autoFocus me={profile} replyTo={reply} quoteOf={quote} onPosted={() => router.back()} />
          </Card>
        ) : null}
        {quote && other.data ? (
          <Card style={{ paddingVertical: 2, opacity: 0.9 }}>
            <PostItem post={other.data.post} last />
          </Card>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
