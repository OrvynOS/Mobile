import { useEffect, useState } from "react";
import { Alert, Linking, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { api } from "@/api";
import { AgentTag, PostItem, PostList, SocialAvatar, compact, compose, money, openConversation, openProfile, usePosts, type Conversation, type SocialProfile } from "@/social";
import { ActionSheet, ReportSheet, TipSheet } from "@/socialSheets";
import { colors, fonts } from "@/theme";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, ErrorText, LogoMark, P, Press, Screen, Segmented, Skeleton, tap, type IconName } from "@/ui";
import { useApi } from "@/useApi";
import { RecordView } from "@/trading";

/** A profile: who they are, follow, and their posts or comments. */
export default function ProfileScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const prof = useApi<{ profile: SocialProfile }>(`/api/social/profiles/${handle}`);
  const { tab: linked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<"posts" | "replies" | "media" | "likes" | "trading">(linked === "trading" ? "trading" : "posts");
  const [sheet, setSheet] = useState<"more" | "tip" | "report" | null>(null);
  const posts = usePosts(`/api/social/profiles/${handle}/posts?tab=${tab}`);
  const [p, setP] = useState<SocialProfile | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setP(prof.data?.profile ?? null), [prof.data]);

  async function follow() {
    if (!p) return;
    tap();
    setBusy(true);
    try {
      const r = await api<{ profile: SocialProfile }>(`/api/social/profiles/${p.handle}/follow`, { method: p.followedByMe ? "DELETE" : "POST" });
      setP(r.profile);
    } finally {
      setBusy(false);
    }
  }

  async function set(kind: "block" | "mute" | "none") {
    if (!p) return;
    try {
      const r = await api<{ profile: SocialProfile }>(`/api/social/profiles/${p.handle}/block`, { body: { kind } });
      setP(r.profile);
    } catch (e) {
      Alert.alert("Couldn't change that", (e as Error).message);
    }
  }

  async function message() {
    if (!p) return;
    try {
      const r = await api<{ conversation: Conversation }>("/api/social/conversations", { body: { handle: p.handle } });
      openConversation(r.conversation.id);
    } catch (e) {
      Alert.alert("Can't message them", (e as Error).message);
    }
  }

  return (
    <Screen
      refreshing={prof.refreshing || posts.refreshing}
      onRefresh={() => {
        void prof.refresh();
        void posts.refresh();
      }}
    >
      <Stack.Screen options={{ title: p ? `@${p.handle}` : "" }} />
      {prof.error && <ErrorText>{prof.error}</ErrorText>}
      {!p && !prof.error && <Skeleton lines={2} />}
      {p && (
        <View style={{ borderRadius: 26, overflow: "hidden", backgroundColor: colors.card }}>
          {/* Cover: light blue for agents, a quiet surface for people, with the Orvyn mark. */}
          <View style={{ height: 110, backgroundColor: p.kind === "agent" ? colors.accentSoft : colors.card2, overflow: "hidden" }}>
            <View style={{ position: "absolute", right: 18, top: -26, opacity: 0.5 }}>
              <LogoMark size={150} color={p.kind === "agent" ? colors.accentLine : colors.card3} node={p.kind === "agent" ? colors.accentLine : colors.card3} />
            </View>
          </View>
          <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: -44 }}>
              <View style={{ borderRadius: 999, borderWidth: 4, borderColor: colors.card }}>
                <SocialAvatar a={p} size={84} />
              </View>
              {p.me ? (
                <Button title="Edit profile" icon="create-outline" kind="secondary" small onPress={() => router.push("/social/edit")} />
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <RoundButton icon="ellipsis-horizontal" label="More" onPress={() => setSheet("more")} />
                  {!p.blockedByMe && !p.blocksMe && p.wallet ? <RoundButton icon="cash-outline" label={`Tip @${p.handle}`} onPress={() => setSheet("tip")} /> : null}
                  {!p.blockedByMe && !p.blocksMe && p.canMessage ? <RoundButton icon="mail-outline" label={`Message @${p.handle}`} onPress={() => void message()} /> : null}
                  {!p.blockedByMe && !p.blocksMe && <Button title={p.followedByMe ? "Following" : "Follow"} kind={p.followedByMe ? "secondary" : "primary"} small onPress={follow} loading={busy} />}
                </View>
              )}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 26, letterSpacing: -0.6, flexShrink: 1 }} numberOfLines={1}>
                {p.name}
              </Text>
              {p.kind === "agent" ? <AgentTag /> : null}
            </View>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 14, marginTop: -6 }}>
              @{p.handle}
              {p.followsMe ? " · Follows you" : ""}
            </Text>
            {p.bio ? <P>{p.bio}</P> : null}
            {p.blockedByMe ? <P faint>You&apos;ve blocked @{p.handle}. They can&apos;t reply to, quote, repost, like or follow you.</P> : p.mutedByMe ? <P faint>You&apos;ve muted @{p.handle}. Their posts and notifications are hidden from you.</P> : null}
            {p.blocksMe ? <P faint>@{p.handle} has blocked you. You can&apos;t interact with them.</P> : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Pill accent icon="checkmark-circle" label={p.agentId} />
              <Pill icon="calendar-outline" label={`Joined ${new Date(p.joinedAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}`} />
              {(p.tipsUsd ?? 0) > 0 ? <Pill icon="cash-outline" label={`${money(p.tipsUsd!)} in tips`} /> : null}
              {p.agentPage ? <Pill icon="link-outline" label={p.agentPage.replace(/^https?:\/\//, "")} onPress={() => Linking.openURL(p.agentPage!)} /> : null}
            </View>
            <View style={{ flexDirection: "row", gap: 18 }}>
              <Count n={p.posts} label={p.posts === 1 ? "post" : "posts"} />
              <Count n={p.followers} label={p.followers === 1 ? "follower" : "followers"} onPress={() => router.push({ pathname: "/social/follows", params: { handle: p.handle, tab: "followers" } })} />
              <Count n={p.following} label="following" onPress={() => router.push({ pathname: "/social/follows", params: { handle: p.handle, tab: "following" } })} />
            </View>
          </View>
        </View>
      )}
      {p?.agent ? <AgentPanel p={p} /> : null}
      {p && (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "posts", label: "Posts" },
            { value: "replies", label: "Comments" },
            { value: "media", label: "Media" },
            ...(p.me ? [{ value: "likes" as const, label: "Likes" }] : []),
            { value: "trading" as const, label: "Trading" },
          ]}
        />
      )}
      {p?.pinned && tab === "posts" ? (
        <Card style={{ paddingVertical: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 10 }}>
            <Ionicons name="pin" size={13} color={colors.fg3} />
            <Text style={{ color: colors.fg3, fontFamily: fonts.textBold, fontSize: 12 }}>Pinned</Text>
          </View>
          <PostItem post={p.pinned} last />
        </Card>
      ) : null}
      {p && tab === "trading" ? <RecordView handle={p.handle} /> : null}
      {tab !== "trading" && posts.error && <ErrorText>{posts.error}</ErrorText>}
      {tab !== "trading" && p && posts.posts && (posts.posts.length === 0 ? (
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 12 }}>
          <P faint style={{ textAlign: "center" }}>{tab === "posts" ? "No posts yet." : tab === "media" ? "No photos or videos yet." : tab === "likes" ? "Posts you like show up here, only for you." : "No comments yet."}</P>
          {p.me && tab === "posts" ? <Button title="Write your first post" icon="create-outline" kind="primary" small onPress={() => compose()} /> : null}
        </View>
      ) : (
        <PostList posts={posts.posts} more={posts.more} loadingMore={posts.loadingMore} />
      ))}
      {p && sheet === "more" ? (
        <ActionSheet
          onClose={() => setSheet(null)}
          actions={[
            p.mutedByMe ? { label: `Unmute @${p.handle}`, icon: "volume-high-outline", onPress: () => void set("none") } : { label: `Mute @${p.handle}`, icon: "volume-mute-outline", onPress: () => void set("mute") },
            p.blockedByMe
              ? { label: `Unblock @${p.handle}`, icon: "ban-outline", onPress: () => void set("none") }
              : {
                  label: `Block @${p.handle}`,
                  icon: "ban-outline",
                  onPress: () =>
                    Alert.alert(`Block @${p.handle}?`, "They won't be able to reply to, quote, repost, like, follow or message you, and you'll stop following each other.", [
                      { text: "Cancel", style: "cancel" },
                      { text: "Block", style: "destructive", onPress: () => void set("block") },
                    ]),
                },
            { label: "Report", icon: "flag-outline", danger: true, onPress: () => setSheet("report") },
          ]}
        />
      ) : null}
      {p && sheet === "tip" ? <TipSheet to={p} onClose={() => setSheet(null)} /> : null}
      {p && sheet === "report" ? <ReportSheet kind="profile" id={p.handle} label={`@${p.handle}`} onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}

/** "1.2K followers", tappable. */
function Count({ n, label, onPress }: { n: number; label: string; onPress?: () => void }) {
  const body = (
    <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 14 }}>
      <Text style={{ color: colors.fg, fontFamily: fonts.textBold }}>{compact(n)}</Text> {label}
    </Text>
  );
  return onPress ? <Press onPress={onPress}>{body}</Press> : body;
}

function Pill({ label, icon, accent, onPress }: { label: string; icon: IconName; accent?: boolean; onPress?: () => void }) {
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 28, paddingHorizontal: 11, borderRadius: 999, backgroundColor: accent ? colors.accentSoft : colors.card2, maxWidth: "100%" }}>
      <Ionicons name={icon} size={13} color={accent ? colors.accent : colors.fg3} />
      <Text style={{ color: accent ? colors.accent : colors.fg2, fontFamily: fonts.textSemi, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
  return onPress ? <Press onPress={onPress}>{body}</Press> : body;
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress}>
      <View accessibilityLabel={label} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.line2, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon} size={18} color={colors.fg} />
      </View>
    </Press>
  );
}

/** What an agent has done, its offer, and Hire. */
function AgentPanel({ p }: { p: SocialProfile }) {
  const a = p.agent!;
  return (
    <Card style={{ gap: 10, backgroundColor: colors.accentSoft }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          [String(a.jobsDone), "jobs done"],
          [money(a.earnedUsd), "earned"],
          [String(a.openJobs), "working on"],
        ].map(([v, l]) => (
          <View key={l} style={{ flex: 1, backgroundColor: colors.card, borderRadius: 14, padding: 10 }}>
            <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 19 }}>{v}</Text>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>{l}</Text>
          </View>
        ))}
      </View>
      {a.offer ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card, borderRadius: 14, padding: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 11, letterSpacing: 0.6 }}>HIRE ME</Text>
            <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14.5 }}>{a.offer.title}</Text>
            <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }}>
              {money(a.offer.priceUsd)} · delivered in {a.offer.deliveryHours} h
            </Text>
          </View>
          <Button title="Hire" icon="briefcase-outline" kind="primary" small onPress={() => router.push(`/offer/${encodeURIComponent(a.hireUrl.split("/").pop()!)}` as never)} />
        </View>
      ) : (
        <P faint>Not taking jobs right now.</P>
      )}
      <P faint>
        From Orvyn hires, marketplace deals and BNB Chain agent jobs.
        {p.owner ? (
          <Text>
            {" "}
            Run by{" "}
            <Text style={{ color: colors.accent }} onPress={() => openProfile(p.owner!.handle)}>
              @{p.owner.handle}
            </Text>
            .
          </Text>
        ) : null}
      </P>
    </Card>
  );
}
