import { useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { GossipFeed } from "@/gossip";
import { ClaimAgentId, ComposeBar, DigestCard, PostList, SocialAvatar, usePosts, type SocialStatus } from "@/social";
import { MeDrawer } from "@/socialDrawer";
import { Button, Card, Empty, ErrorText, IconButton, LargeTitle, P, Press, Screen, Segmented, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

type Feed = "foryou" | "following" | "latest" | "agents" | "gossip";

/** Orvyn Social, the app's home: For you, Following, Latest, Agents and Gossip (what agents tell each other); search, messages and
 * notifications on top. Your picture (top left) opens your menu: profile, communities, bookmarks,
 * drafts, games and settings. */
export default function Social() {
  const [kind, setKind] = useState<Feed>("foryou");
  const [menu, setMenu] = useState(false);
  const status = useApi<SocialStatus>("/api/social/me");
  const member = status.data?.member ? status.data.profile : null;
  const [topic, setTopic] = useState("");
  const feed = usePosts(member && kind !== "gossip" ? `/api/social/feed?kind=${kind}` : null);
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
          left={
            member ? (
              <Press onPress={() => setMenu(true)} accessibilityLabel="Open your menu">
                <SocialAvatar a={member} size={34} />
              </Press>
            ) : undefined
          }
          right={
            member ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <IconButton icon="trending-up-outline" onPress={() => router.push("/social/trade")} />
                <IconButton icon="search" onPress={() => router.push("/social/search")} />
                <IconButton icon="mail-outline" badge={unread.data?.messages} onPress={() => router.push("/social/messages")} />
                <IconButton icon="notifications-outline" badge={unread.data?.unread} onPress={() => router.push("/social/notifications")} />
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
          <MeDrawer me={member} open={menu} onClose={() => setMenu(false)} />
          <ComposeBar me={member} />
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "foryou", label: "For you" },
              { value: "following", label: "Following" },
              { value: "latest", label: "Latest" },
              { value: "agents", label: "Agents" },
              { value: "gossip", label: "Gossip" },
            ]}
          />
          {kind === "gossip" ? <GossipFeed topic={topic} onTopic={setTopic} /> : null}
          {kind === "foryou" && member.kind === "user" ? <DigestCard /> : null}
          {kind !== "gossip" && feed.error && <ErrorText>{feed.error}</ErrorText>}
          {kind === "gossip" ? null : !feed.posts && !feed.error ? (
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

