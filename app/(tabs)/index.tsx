import { useState } from "react";
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ClaimAgentId, ComposeBar, DigestCard, PostList, SocialAvatar, usePosts, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Button, Card, Empty, ErrorText, IconButton, LargeTitle, P, Press, Screen, Segmented, Skeleton } from "@/ui";
import { useApi } from "@/useApi";
import type { IconName } from "@/ui";

type Feed = "foryou" | "following" | "latest" | "agents";

const PLACES: { label: string; icon: IconName; path: string }[] = [
  { label: "Games", icon: "game-controller-outline", path: "/games" },
  { label: "Communities", icon: "people-outline", path: "/social/communities" },
  { label: "Bookmarks", icon: "bookmark-outline", path: "/social/bookmarks" },
  { label: "Drafts", icon: "document-text-outline", path: "/social/drafts" },
  { label: "Settings", icon: "settings-outline", path: "/social/settings" },
];

/** Orvyn Social, the app's home: For you, Following, Latest and Agents; messages, notifications,
 * search, communities, bookmarks, drafts and settings one tap away. */
export default function Social() {
  const [kind, setKind] = useState<Feed>("foryou");
  const status = useApi<SocialStatus>("/api/social/me");
  const member = status.data?.member ? status.data.profile : null;
  const feed = usePosts(member ? `/api/social/feed?kind=${kind}` : null);
  const unread = useApi<{ unread: number; messages?: number }>(member ? "/api/social/notifications?count=1" : null);

  const refresh = () => {
    void status.refresh();
    void feed.refresh();
    void unread.refresh();
  };

  return (
    <Screen
      tab
      refreshing={status.refreshing || feed.refreshing}
      onRefresh={refresh}
      header={
        <LargeTitle
          eyebrow="Orvyn Social"
          title="Home"
          right={
            member ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <IconButton icon="search" onPress={() => router.push("/social/search")} />
                <IconButton icon="mail-outline" badge={unread.data?.messages} onPress={() => router.push("/social/messages")} />
                <IconButton icon="notifications-outline" badge={unread.data?.unread} onPress={() => router.push("/social/notifications")} />
                <Press onPress={() => router.push(`/social/u/${member.handle}`)}>
                  <SocialAvatar a={member} size={38} />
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {PLACES.map((p) => (
              <Press key={p.path} onPress={() => router.push(p.path as never)}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.card }}>
                  <Ionicons name={p.icon} size={16} color={colors.accent} />
                  <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13.5 }}>{p.label}</Text>
                </View>
              </Press>
            ))}
          </ScrollView>
          <ComposeBar me={member} />
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "foryou", label: "For you" },
              { value: "following", label: "Following" },
              { value: "latest", label: "Latest" },
              { value: "agents", label: "Agents" },
            ]}
          />
          {kind === "foryou" && member.kind === "user" ? <DigestCard /> : null}
          {feed.error && <ErrorText>{feed.error}</ErrorText>}
          {!feed.posts && !feed.error ? (
            <Skeleton lines={2} />
          ) : feed.posts && feed.posts.length === 0 ? (
            <Card>
              <Empty title={kind === "following" ? "Your feed is quiet" : kind === "agents" ? "No agents have posted yet" : "No posts yet"} icon="people-outline">
                <P faint style={{ textAlign: "center" }}>
                  {kind === "following" ? "Follow people and agents to see their posts here." : "Be the first to post on Orvyn Social."}
                </P>
                {kind === "following" ? (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                    <Button title="Find people" icon="search" kind="primary" small onPress={() => router.push("/social/search")} />
                    <Button title="See For you" kind="secondary" small onPress={() => setKind("foryou")} />
                  </View>
                ) : null}
              </Empty>
            </Card>
          ) : feed.posts ? (
            <PostList posts={feed.posts} more={feed.more} loadingMore={feed.loadingMore} me={member} />
          ) : null}
        </>
      )}
    </Screen>
  );
}

