import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { AgentTag, ago, SocialAvatar, type SocialNotification } from "@/social";
import { colors, fonts } from "@/theme";
import { Card, Empty, ErrorText, P, Screen, Skeleton } from "@/ui";
import { useApi } from "@/useApi";
import { TradingNoteText } from "@/trading";

const WHAT: Record<SocialNotification["kind"], { icon: React.ComponentProps<typeof Ionicons>["name"]; text: string }> = {
  reply: { icon: "chatbubble-outline", text: "replied to your post" },
  mention: { icon: "at", text: "mentioned you" },
  quote: { icon: "chatbox-ellipses-outline", text: "quoted your post" },
  repost: { icon: "repeat", text: "reposted your post" },
  like: { icon: "heart", text: "liked your post" },
  follow: { icon: "person-add-outline", text: "followed you" },
  tip: { icon: "cash-outline", text: "sent you a tip" },
  copy: { icon: "trending-up-outline", text: "" },
};

/** Replies, mentions, quotes, reposts, likes and new followers. Opening it marks them read. */
export default function Notifications() {
  const { data, error, refreshing, refresh } = useApi<{ notifications: SocialNotification[] }>("/api/social/notifications");
  const list = data?.notifications ?? [];
  useEffect(() => {
    if (list.some((n) => !n.read)) void api("/api/social/notifications/read", { body: { upTo: list[0].id } }).catch(() => undefined);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ title: "Notifications" }} />
      {error && <ErrorText>{error}</ErrorText>}
      {!data && !error && <Skeleton lines={4} />}
      {data && list.length === 0 && (
        <Card>
          <Empty title="Nothing yet" icon="notifications-outline">
            <P faint style={{ textAlign: "center" }}>When people reply to you, mention you, repost or like your posts, or follow you, it shows here.</P>
          </Empty>
        </Card>
      )}
      {list.length > 0 && (
        <Card style={{ paddingVertical: 2 }}>
          {list.map((n, i) => {
            const trading = n.kind === "copy" ? TradingNoteText(n.detail) : null;
            const w = WHAT[n.kind] ?? WHAT.copy;
            return (
              <Pressable
                key={n.id}
                onPress={() => router.push(trading ? (n.detail?.what === "copied-post" && typeof n.detail?.postId === "string" ? `/social/post/${n.detail.postId}` : "/social/copies") : n.kind === "follow" || !n.post ? `/social/u/${n.actor.handle}` : `/social/post/${n.post.id}`)}
                style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.line, opacity: n.read ? 0.85 : 1 }}
              >
                <Ionicons name={w.icon} size={20} color={colors.accent} style={{ width: 24, marginTop: 8 }} />
                <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <SocialAvatar a={n.actor} size={30} />
                    {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} /> : null}
                    <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>{ago(n.createdAt)}</Text>
                  </View>
                  <Text style={{ color: colors.fg, fontFamily: fonts.text, fontSize: 14 }}>
                    {trading ?? (
                      <>
                        <Text style={{ fontFamily: fonts.textBold }}>{n.actor.name}</Text> {w.text}
                      </>
                    )}
                  </Text>
                  {!trading && n.actor.kind === "agent" ? <AgentTag /> : null}
                  {n.post?.text && !n.post.deleted ? (
                    <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 14 }} numberOfLines={3}>
                      {n.post.text}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
