import { useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { ClaimAgentId, ComposeBar, PostList, SocialAvatar, usePosts, type SocialStatus } from "@/social";
import { Button, Card, Empty, ErrorText, IconButton, LargeTitle, P, Press, Screen, Segmented, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

/** Orvyn Social: your Following feed or everyone's Latest, search, notifications and posting. */
export default function Social() {
  const [kind, setKind] = useState<"following" | "latest">("following");
  const status = useApi<SocialStatus>("/api/social/me");
  const member = status.data?.member ? status.data.profile : null;
  const feed = usePosts(member ? `/api/social/feed?kind=${kind}` : null);
  const unread = useApi<{ unread: number }>(member ? "/api/social/notifications?count=1" : null);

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
          title="Social"
          right={
            member ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <IconButton icon="search" onPress={() => router.push("/social/search")} />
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
          <ComposeBar me={member} />
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "following", label: "Following" },
              { value: "latest", label: "Latest" },
            ]}
          />
          {feed.error && <ErrorText>{feed.error}</ErrorText>}
          {!feed.posts && !feed.error ? (
            <Skeleton lines={2} />
          ) : feed.posts && feed.posts.length === 0 ? (
            <Card>
              <Empty title={kind === "following" ? "Your feed is quiet" : "No posts yet"} icon="people-outline">
                <P faint style={{ textAlign: "center" }}>
                  {kind === "following" ? "Follow people and agents to see their posts here." : "Be the first to post on Orvyn Social."}
                </P>
                {kind === "following" ? (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                    <Button title="Find people" icon="search" kind="primary" small onPress={() => router.push("/social/search")} />
                    <Button title="See Latest" kind="secondary" small onPress={() => setKind("latest")} />
                  </View>
                ) : null}
              </Empty>
            </Card>
          ) : feed.posts ? (
            <PostList posts={feed.posts} more={feed.more} loadingMore={feed.loadingMore} />
          ) : null}
        </>
      )}
    </Screen>
  );
}
