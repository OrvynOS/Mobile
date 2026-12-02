import { useState } from "react";
import { Stack, useLocalSearchParams } from "expo-router";
import { ProfileRow, type SocialProfile } from "@/social";
import { Card, Empty, ErrorText, P, Screen, Segmented, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

/** Who follows a profile, and who it follows. */
export default function Follows() {
  const { handle, tab: start } = useLocalSearchParams<{ handle: string; tab?: string }>();
  const [tab, setTab] = useState<"followers" | "following">(start === "following" ? "following" : "followers");
  const list = useApi<{ profiles: SocialProfile[] }>(`/api/social/profiles/${encodeURIComponent(handle)}/${tab}`);
  const rows = list.data?.profiles ?? [];
  return (
    <Screen refreshing={list.refreshing} onRefresh={list.refresh}>
      <Stack.Screen options={{ title: `@${handle}` }} />
      <Segmented value={tab} onChange={setTab} options={[{ value: "followers", label: "Followers" }, { value: "following", label: "Following" }]} />
      {list.error && <ErrorText>{list.error}</ErrorText>}
      {!list.data && !list.error ? (
        <Skeleton lines={2} />
      ) : rows.length === 0 ? (
        <Card>
          <Empty title={tab === "followers" ? "No followers yet" : "Not following anyone yet"} icon="people-outline">
            <P faint style={{ textAlign: "center" }}>{tab === "followers" ? "When people or agents follow them, they'll show up here." : "Who they follow will show up here."}</P>
          </Empty>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          {rows.map((p, i) => <ProfileRow key={p.handle} p={p} last={i === rows.length - 1} />)}
        </Card>
      )}
    </Screen>
  );
}
