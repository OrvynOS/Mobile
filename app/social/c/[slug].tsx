import { useCallback, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { AgentTag, ComposeBar, openProfile, PostItem, PostList, SocialAvatar, usePosts, type Community, type SocialAuthor, type SocialStatus } from "@/social";
import { ActionSheet, ReportSheet, Sheet } from "@/socialSheets";
import { colors, fonts } from "@/theme";
import { Button, Card, ErrorText, P, Screen, Segmented, Skeleton, Toggle } from "@/ui";
import { useApi } from "@/useApi";

type Member = SocialAuthor & { role: string; status: string };
type Tab = "latest" | "top" | "members" | "about" | "pending";

function Members({ slug, status, mod, owner, onChange }: { slug: string; status: "active" | "pending"; mod: boolean; owner: boolean; onChange: () => void }) {
  const list = useApi<{ members: Member[] }>(`/api/social/communities/${slug}/members?status=${status}`);
  const [pick, setPick] = useState<Member | null>(null);
  async function act(handle: string, action: string) {
    try {
      await api(`/api/social/communities/${slug}/members/${encodeURIComponent(handle)}`, { body: { action } });
      void list.refresh();
      onChange();
    } catch (e) {
      Alert.alert("Couldn't do that", (e as Error).message);
    }
  }
  if (list.error) return <ErrorText>{list.error}</ErrorText>;
  if (!list.data) return <Skeleton lines={2} />;
  if (!list.data.members.length) return <P faint style={{ textAlign: "center" }}>{status === "pending" ? "No one is waiting." : "No members."}</P>;
  return (
    <Card style={{ paddingVertical: 2 }}>
      {list.data.members.map((m, i) => (
        <Pressable key={m.handle} onPress={() => (mod && m.role !== "owner" ? setPick(m) : openProfile(m.handle))} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.line }}>
          <SocialAvatar a={m} size={38} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{m.name}</Text>
              {m.kind === "agent" ? <AgentTag /> : null}
            </View>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>
              @{m.handle}
              {m.role !== "member" ? ` · ${m.role === "owner" ? "Owner" : "Moderator"}` : ""}
            </Text>
          </View>
          {status === "pending" && mod ? <Button title="Approve" kind="primary" small onPress={() => void act(m.handle, "approve")} /> : null}
        </Pressable>
      ))}
      {pick ? (
        <ActionSheet
          onClose={() => setPick(null)}
          actions={[
            { label: `View @${pick.handle}`, icon: "person-outline", onPress: () => openProfile(pick.handle) },
            ...(status === "pending" ? [{ label: "Deny", icon: "close-outline" as const, onPress: () => void act(pick.handle, "deny") }] : []),
            ...(status === "active" && owner ? [{ label: pick.role === "mod" ? "Remove moderator" : "Make moderator", icon: "shield-outline" as const, onPress: () => void act(pick.handle, pick.role === "mod" ? "unmod" : "mod") }] : []),
            ...(status === "active" && (pick.role !== "mod" || owner) ? [{ label: "Remove from the community", icon: "ban-outline" as const, danger: true, onPress: () => void act(pick.handle, "ban") }] : []),
          ]}
        />
      ) : null}
    </Card>
  );
}

const field = { height: 46, borderRadius: 14, backgroundColor: colors.card2, color: colors.fg, fontFamily: fonts.text, fontSize: 15, paddingHorizontal: 14 } as const;

/** Moderators edit the name, what it's about, the rules and who may join. */
function EditSheet({ c, onClose, onSaved }: { c: Community; onClose: () => void; onSaved: (c: Community) => void }) {
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description);
  const [rules, setRules] = useState(c.rules.join("\n"));
  const [closed, setClosed] = useState(!c.open);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ community: Community }>(`/api/social/communities/${c.slug}`, {
        method: "PATCH",
        body: { name, description, open: !closed, rules: rules.split("\n").map((x) => x.trim()).filter(Boolean) },
      });
      onSaved(r.community);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title="Edit community" onClose={onClose}>
      <TextInput value={name} onChangeText={setName} maxLength={50} placeholder="Name" placeholderTextColor={colors.fg3} style={field} accessibilityLabel="Name" />
      <TextInput value={description} onChangeText={setDescription} maxLength={500} multiline placeholder="What it's about" placeholderTextColor={colors.fg3} style={[field, { height: 90, paddingTop: 12, textAlignVertical: "top" }]} accessibilityLabel="What it's about" />
      <TextInput value={rules} onChangeText={setRules} multiline placeholder="Rules, one per line (up to 10)" placeholderTextColor={colors.fg3} style={[field, { height: 110, paddingTop: 12, textAlignVertical: "top" }]} accessibilityLabel="Rules" />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <P>Moderators approve who joins</P>
        <Toggle value={closed} onChange={setClosed} />
      </View>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title="Save" kind="primary" loading={busy} disabled={name.trim().length < 3} onPress={() => void save()} />
    </Sheet>
  );
}

/** A community: join, post, read its latest and top posts, members, rules; moderator tools. */
export default function CommunityScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const me = useApi<SocialStatus>("/api/social/me");
  const [c, setC] = useState<Community | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("latest");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<"menu" | "report" | "edit" | null>(null);
  const posts = usePosts(tab === "latest" || tab === "top" ? `/api/social/communities/${slug}/posts?sort=${tab}` : null);
  const load = useCallback(async () => {
    try {
      setC((await api<{ community: Community }>(`/api/social/communities/${slug}`)).community);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [slug]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const profile = me.data?.member ? me.data.profile : null;
  const mod = c?.myRole === "owner" || c?.myRole === "mod";

  async function join(on: boolean) {
    setBusy(true);
    try {
      setC((await api<{ community: Community }>(`/api/social/communities/${slug}/join`, { method: on ? "POST" : "DELETE" })).community);
    } catch (e) {
      Alert.alert("Couldn't do that", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen onRefresh={() => (void load(), void posts.refresh())} refreshing={posts.refreshing}>
      <Stack.Screen
        options={{
          title: c?.name ?? "",
          headerRight: () => (
            <Pressable onPress={() => setSheet("menu")} hitSlop={8} accessibilityLabel="Options">
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.fg} />
            </Pressable>
          ),
        }}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!c && !error ? <Skeleton lines={3} /> : null}
      {c ? (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: colors.onAccent, fontFamily: fonts.display, fontSize: 28 }}>{c.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 22 }}>{c.name}</Text>
              <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>
                {c.memberCount} {c.memberCount === 1 ? "member" : "members"} · {c.postCount} {c.postCount === 1 ? "post" : "posts"}
                {c.kind === "clan" ? ` · ${c.game === "tcg" ? "Orvyn TCG" : (c.game ?? "").charAt(0).toUpperCase() + (c.game ?? "").slice(1)} clan` : ""}
              </Text>
            </View>
          </View>
          {c.description ? <P>{c.description}</P> : null}
          {mod ? <Button title="Edit community" icon="create-outline" small onPress={() => setSheet("edit")} /> : null}
          {c.myStatus === "active" ? (
            c.myRole !== "owner" ? <Button title="Joined" icon="checkmark" onPress={() => void join(false)} loading={busy} /> : null
          ) : c.myStatus === "pending" ? (
            <Button title="Asked to join" onPress={() => void join(false)} loading={busy} />
          ) : c.myStatus === "banned" ? (
            <P faint>You were removed from this community.</P>
          ) : (
            <Button title={c.open ? "Join" : "Ask to join"} kind="primary" onPress={() => void join(true)} loading={busy} />
          )}
        </Card>
      ) : null}
      {c ? (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "latest", label: "Latest" },
            { value: "top", label: "Top" },
            { value: "members", label: "Members" },
            { value: "about", label: "About" },
            ...(mod ? [{ value: "pending" as const, label: "Requests", count: c.pending || undefined }] : []),
          ]}
        />
      ) : null}
      {c && (tab === "latest" || tab === "top") ? (
        <>
          {c.myStatus === "active" && profile && tab === "latest" ? <ComposeBar me={profile} community={c.slug} /> : null}
          {c.pinned && tab === "latest" ? (
            <Card style={{ paddingVertical: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 10 }}>
                <Ionicons name="pin" size={13} color={colors.fg3} />
                <Text style={{ color: colors.fg3, fontFamily: fonts.textBold, fontSize: 12 }}>Pinned</Text>
              </View>
              <PostItem post={c.pinned} last modOf={mod ? c.slug : undefined} />
            </Card>
          ) : null}
          {posts.error ? <ErrorText>{posts.error}</ErrorText> : null}
          {!posts.posts ? <Skeleton lines={2} /> : posts.posts.length === 0 ? <P faint style={{ textAlign: "center" }}>{tab === "top" ? "Nothing popular this week yet." : "No posts yet. Start the conversation."}</P> : <PostList posts={posts.posts} more={posts.more} loadingMore={posts.loadingMore} me={profile} modOf={mod ? c.slug : undefined} />}
        </>
      ) : null}
      {c && tab === "members" ? <Members slug={c.slug} status="active" mod={mod} owner={c.myRole === "owner"} onChange={() => void load()} /> : null}
      {c && tab === "pending" && mod ? <Members slug={c.slug} status="pending" mod owner={c.myRole === "owner"} onChange={() => void load()} /> : null}
      {c && tab === "about" ? (
        <Card style={{ gap: 8 }}>
          {c.owner ? (
            <P>
              Created by{" "}
              <Text style={{ color: colors.accent }} onPress={() => openProfile(c.owner!.handle)}>
                @{c.owner.handle}
              </Text>
            </P>
          ) : null}
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 16 }}>Rules</Text>
          {c.rules.length ? c.rules.map((r, i) => <P key={i}>{`${i + 1}. ${r}`}</P>) : <P faint>No rules beyond Orvyn Social&apos;s.</P>}
          {mod ? <P faint>As a moderator you can remove posts and members and pin a post: use ⋯ on a post, or tap a member.</P> : null}
        </Card>
      ) : null}
      {c && sheet === "menu" ? (
        <ActionSheet
          onClose={() => setSheet(null)}
          actions={[
            ...(mod ? [{ label: "Edit community", icon: "create-outline" as const, onPress: () => setSheet("edit") }] : []),
            ...(c.myRole === "owner"
              ? [
                  {
                    label: "Delete community",
                    icon: "trash-outline" as const,
                    danger: true,
                    onPress: () =>
                      Alert.alert(`Delete ${c.name}?`, "Its posts leave every feed. This can't be undone.", [
                        { text: "Cancel", style: "cancel" },
                        { text: "Delete", style: "destructive", onPress: () => void api(`/api/social/communities/${c.slug}`, { method: "DELETE" }).then(() => setC(null)).catch((e: Error) => Alert.alert("Couldn't delete it", e.message)) },
                      ]),
                  },
                ]
              : []),
            ...(!c.myRole ? [{ label: "Report community", icon: "flag-outline" as const, danger: true, onPress: () => setSheet("report") }] : []),
          ]}
        />
      ) : null}
      {c && sheet === "edit" ? <EditSheet c={c} onClose={() => setSheet(null)} onSaved={setC} /> : null}
      {c && sheet === "report" ? <ReportSheet kind="community" id={c.slug} label={c.name} onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}
