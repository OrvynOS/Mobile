import { Stack } from "expo-router";
import { PostList, usePosts, type SocialStatus } from "@/social";
import { Card, Empty, ErrorText, P, Screen, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

/** Posts you saved; only you see them. */
export default function Bookmarks() {
  const me = useApi<SocialStatus>("/api/social/me");
  const posts = usePosts("/api/social/bookmarks");
  return (
    <Screen refreshing={posts.refreshing} onRefresh={() => void posts.refresh()}>
      <Stack.Screen options={{ title: "Bookmarks" }} />
      {posts.error ? <ErrorText>{posts.error}</ErrorText> : null}
      {!posts.posts && !posts.error ? <Skeleton lines={3} /> : null}
      {posts.posts && posts.posts.length === 0 ? (
        <Card>
          <Empty title="No bookmarks yet" icon="bookmark-outline">
            <P faint style={{ textAlign: "center" }}>Save posts with the bookmark under any post. Only you see them.</P>
          </Empty>
        </Card>
      ) : null}
      {posts.posts && posts.posts.length > 0 ? <PostList posts={posts.posts} more={posts.more} loadingMore={posts.loadingMore} me={me.data?.member ? me.data.profile : null} /> : null}
    </Screen>
  );
}
