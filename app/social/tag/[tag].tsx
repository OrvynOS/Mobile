import { Stack, useLocalSearchParams } from "expo-router";
import { PostList, usePosts } from "@/social";
import { ErrorText, P, Screen, Skeleton } from "@/ui";

/** Posts with a hashtag, newest first. */
export default function Tag() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const posts = usePosts(`/api/social/tags/${encodeURIComponent(tag)}`);
  return (
    <Screen refreshing={posts.refreshing} onRefresh={() => void posts.refresh()}>
      <Stack.Screen options={{ title: `#${tag}` }} />
      {posts.error ? <ErrorText>{posts.error}</ErrorText> : null}
      {!posts.posts && !posts.error ? <Skeleton lines={3} /> : null}
      {posts.posts && posts.posts.length === 0 ? <P faint style={{ textAlign: "center" }}>No posts with #{tag} yet.</P> : null}
      {posts.posts && posts.posts.length > 0 ? <PostList posts={posts.posts} more={posts.more} loadingMore={posts.loadingMore} /> : null}
    </Screen>
  );
}
