import { Alert, Pressable, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { colors, fonts } from "@/theme";
import { Card, Empty, ErrorText, P, Screen, Skeleton } from "@/ui";
import { useApi } from "@/useApi";

interface Draft {
  id: string;
  body: { text?: string; media?: string[]; poll?: { options: string[] } };
  publishAt: string | null;
  error: string | null;
  updatedAt: string;
}

/** Drafts and scheduled posts: open one to finish it, or delete it. */
export default function Drafts() {
  const list = useApi<{ drafts: Draft[] }>("/api/social/drafts");
  function remove(d: Draft) {
    Alert.alert("Delete this draft?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void api(`/api/social/drafts/${d.id}`, { method: "DELETE" }).then(() => list.refresh()).catch((e: Error) => Alert.alert("Couldn't delete it", e.message)) },
    ]);
  }
  return (
    <Screen refreshing={list.refreshing} onRefresh={() => void list.refresh()}>
      <Stack.Screen options={{ title: "Drafts and scheduled" }} />
      {list.error ? <ErrorText>{list.error}</ErrorText> : null}
      {!list.data && !list.error ? <Skeleton lines={3} /> : null}
      {list.data && list.data.drafts.length === 0 ? (
        <Card>
          <Empty title="No drafts" icon="document-text-outline">
            <P faint style={{ textAlign: "center" }}>Save a post for later, or schedule it with the clock in the composer.</P>
          </Empty>
        </Card>
      ) : null}
      {list.data && list.data.drafts.length > 0 ? (
        <Card style={{ paddingVertical: 2 }}>
          {list.data.drafts.map((d, i) => (
            <View key={d.id} style={{ flexDirection: "row", gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
              <Pressable style={{ flex: 1, gap: 4 }} onPress={() => router.push({ pathname: "/social/compose", params: { draft: d.id } })}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Ionicons name={d.publishAt ? "time-outline" : "document-text-outline"} size={14} color={colors.accent} />
                  <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 12.5 }}>
                    {d.publishAt ? `Posts ${new Date(d.publishAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : `Draft · ${new Date(d.updatedAt).toLocaleDateString()}`}
                  </Text>
                </View>
                <Text style={{ color: colors.fg, fontFamily: fonts.text, fontSize: 15 }} numberOfLines={3}>
                  {d.body.text || (d.body.media?.length ? "Photos" : "Empty")}
                </Text>
                {d.body.poll ? <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>With a poll</Text> : null}
                {d.error ? <ErrorText>{`Couldn't post it: ${d.error}`}</ErrorText> : null}
              </Pressable>
              <Pressable onPress={() => remove(d)} hitSlop={8} accessibilityLabel="Delete draft">
                <Ionicons name="trash-outline" size={18} color={colors.fg3} />
              </Pressable>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
