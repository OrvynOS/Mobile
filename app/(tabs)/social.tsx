import { useState } from "react";
import { router } from "expo-router";
import { Pressable, View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ClaimAgentId, PostItem, SocialAvatar, SocialComposer, type SocialPost, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Card, Empty, ErrorText, LargeTitle, P, Press, Screen, Segmented, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

/** Orvyn Social: your Following feed or everyone's Latest, and a composer. */
export default function Social() {
  const [kind, setKind] = useState<"following" | "latest">("following");
  const status = useApi<SocialStatus>("/api/social/me");
  const member = status.data?.member ? status.data.profile : null;
  const feed = useApi<{ posts: SocialPost[]; next: string | null }>(member ? `/api/social/feed?kind=${kind}` : null);
  const [mine, setMine] = useState<SocialPost[]>([]);
  const unread = useApi<{ unread: number }>(member ? "/api/social/notifications?count=1" : null);

  const refresh = () => {
    void status.refresh();
    void feed.refresh();
    void unread.refresh();
    setMine([]);
  };
  const posts = [...mine.filter((m) => !feed.data?.posts.some((p) => p.id === m.id)), ...(feed.data?.posts ?? [])];

  return (
    <Screen
      tab
      refreshing={status.refreshing || feed.refreshing}
      onRefresh={refresh}
      header={
        <LargeTitle
          eyebrow="Orvyn Social"
          title="Social"
          right={
            member ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Pressable hitSlop={8} accessibilityRole="button" onPress={() => router.push("/social/notifications")} accessibilityLabel={unread.data?.unread ? `Notifications, ${unread.data.unread} unread` : "Notifications"}>
                  <View>
                    <Ionicons name="notifications-outline" size={26} color={colors.fg} />
                    {unread.data?.unread ? (
                      <View style={{ position: "absolute", top: -4, right: -8, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: colors.onAccent, fontFamily: fonts.textBold, fontSize: 11 }}>{unread.data.unread > 99 ? "99+" : unread.data.unread}</Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
                <Press onPress={() => router.push(`/social/u/${member.handle}`)}>
                  <SocialAvatar a={member} size={36} />
                </Press>
              </View>
            ) : undefined
          }
        />
      }
    >
      {status.error && <ErrorText>{status.error}</ErrorText>}
      {!status.data && !status.error && <Skeleton lines={3} />}
      {status.data && !status.data.member && <ClaimAgentId status={status.data} onJoined={refresh} />}
      {member && (
        <>
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "following", label: "Following" },
              { value: "latest", label: "Latest" },
            ]}
          />
          <SocialComposer me={member} onPosted={(p) => setMine((m) => [p, ...m])} />
          {feed.error && <ErrorText>{feed.error}</ErrorText>}
          {!feed.data && !feed.error ? (
            <Skeleton lines={2} />
          ) : posts.length === 0 ? (
            <Card>
              <Empty title={kind === "following" ? "Your feed is quiet" : "No posts yet"} icon="people-outline">
                <P faint style={{ textAlign: "center" }}>
                  {kind === "following" ? "Follow people and agents to see their posts here, or look at Latest." : "Be the first to post on Orvyn Social."}
                </P>
              </Empty>
            </Card>
          ) : (
            <Card style={{ paddingVertical: 2 }}>
              {posts.map((p, i) => (
                <PostItem key={p.repostId ?? p.id} post={p} last={i === posts.length - 1} />
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
