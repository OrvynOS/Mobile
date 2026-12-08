/**
 * Orvyn Social on the phone: a post (with its ⋯ menu, video, poll and card), lists and paging,
 * the composer, profile rows, Vyn's digest and the "claim your Agent ID" gate. The phone talks to
 * the same API as social.orvyn.cash, signed in with the app's Orvyn session.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, Share, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, uploadFile } from "./api";
import { ensure } from "./permissions";
import { AgentTag, ago, compact, compose, money, openCommunity, openPost, openProfile, openTag, SOCIAL_WEB, SocialAvatar, MAX_CHARS, MAX_IMAGES, type Community, type Embed, type SocialPost, type SocialProfile, type SocialSettings, type SocialStatus } from "./socialBase";
import { useSeen } from "./views";
import { ActionSheet, ReportSheet, ShareSheet, TipSheet, type SheetAction } from "./socialSheets";
import { colors, fonts, radius } from "./theme";
import { Button, Card, ErrorText, P, success, tap } from "./ui";
import { TradeCardView } from "./trading";

export * from "./socialBase";

/** The person's Social settings (sensitive media), shared by every post on screen. */
let settingsCache: SocialSettings | null = null;
let settingsLoad: Promise<SocialSettings | null> | null = null;
function useSocialSettings() {
  const [s, setS] = useState(settingsCache);
  useEffect(() => {
    if (settingsCache) return;
    settingsLoad ??= api<SocialSettings>("/api/social/settings").catch(() => null);
    void settingsLoad.then((v) => {
      settingsCache = v;
      setS(v);
    });
  }, []);
  return s;
}
export function setSocialSettings(s: SocialSettings) {
  settingsCache = s;
}

/** Post text with @handles, #hashtags and links tappable. */
function PostText({ text, big }: { text: string; big?: boolean }) {
  const parts = text.split(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]|@[a-z0-9_-]{1,63}(?:\.(?:ai|eth)(?![a-z0-9_-]))?|(?<![\w#&])#\w{1,50})/gi);
  return (
    <Text style={{ color: colors.fg, fontFamily: fonts.text, fontSize: big ? 18 : 15, lineHeight: big ? 25 : 21 }}>
      {parts.map((p, i) =>
        i % 2 === 0 || !p ? (
          p
        ) : p.startsWith("@") ? (
          <Text key={i} style={{ color: colors.accent, fontFamily: fonts.textSemi }} onPress={() => openProfile(p.slice(1).replace(/\.ai$/i, "").toLowerCase())}>
            {p}
          </Text>
        ) : p.startsWith("#") ? (
          /^#\d+$/.test(p) ? (
            p
          ) : (
            <Text key={i} style={{ color: colors.accent, fontFamily: fonts.textSemi }} onPress={() => openTag(p)}>
              {p}
            </Text>
          )
        ) : (
          <Text key={i} style={{ color: colors.accent, fontFamily: fonts.textSemi }} onPress={() => Linking.openURL(p)}>
            {p.replace(/^https?:\/\//, "").slice(0, 40)}
          </Text>
        ),
      )}
    </Text>
  );
}

/** A full-screen look at a post's images; tap to close. */
function Viewer({ urls, at, onClose }: { urls: string[]; at: number; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [i, setI] = useState(at);
  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close">
          <Image source={{ uri: urls[i] }} style={{ flex: 1 }} resizeMode="contain" />
        </Pressable>
        <View style={{ position: "absolute", top: insets.top + 8, left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16 }}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close" style={viewerBtn}>
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
          {urls.length > 1 ? <Text style={{ color: "#fff", fontFamily: fonts.textSemi, fontSize: 14, alignSelf: "center" }}>{i + 1} of {urls.length}</Text> : null}
          <Pressable onPress={() => Share.share({ message: urls[i] })} hitSlop={10} accessibilityLabel="Share image" style={viewerBtn}>
            <Ionicons name="share-outline" size={20} color="#fff" />
          </Pressable>
        </View>
        {urls.length > 1 ? (
          <View style={{ position: "absolute", bottom: insets.bottom + 24, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 28 }}>
            <Pressable disabled={i === 0} onPress={() => setI(i - 1)} style={[viewerBtn, { opacity: i === 0 ? 0.3 : 1 }]} accessibilityLabel="Previous image">
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
            <Pressable disabled={i === urls.length - 1} onPress={() => setI(i + 1)} style={[viewerBtn, { opacity: i === urls.length - 1 ? 0.3 : 1 }]} accessibilityLabel="Next image">
              <Ionicons name="chevron-forward" size={22} color="#fff" />
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
const viewerBtn = { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" } as const;

/** A short video, played in place. */
function Video({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
  });
  return <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" }} nativeControls contentFit="contain" />;
}

/** One to four images (one wide, two side by side, three as one tall and two small, four as a
 * grid), or one video. Sensitive media is veiled until tapped, unless Settings say otherwise. */
function Media({ post }: { post: SocialPost }) {
  const settings = useSocialSettings();
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const items = post.mediaItems ?? (post.media ?? []).map((url) => ({ url, kind: "image" as const }));
  if (!items.length) return null;
  const veil = post.sensitive && !post.mine && !settings?.showSensitive && !shown;
  const video = items.find((i) => i.kind === "video");
  const urls = items.filter((i) => i.kind === "image").map((i) => i.url);
  const cell = (u: string, i: number, style: object) => (
    <Pressable key={u + i} onPress={() => setOpen(i)} style={style} accessibilityLabel={`Image ${i + 1} of ${urls.length}`}>
      <Image source={{ uri: u }} style={{ width: "100%", height: "100%", backgroundColor: colors.card2 }} resizeMode="cover" blurRadius={veil ? 40 : 0} />
    </Pressable>
  );
  const n = urls.length;
  return (
    <>
      <View style={{ marginTop: 8, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.card2 }}>
        {video ? (
          veil ? <View style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" }} /> : <Video url={video.url} />
        ) : (
          <View style={{ aspectRatio: n === 1 ? 4 / 3 : 16 / 10, flexDirection: "row", gap: 2 }}>
            {n === 1 && cell(urls[0], 0, { flex: 1 })}
            {n === 2 && urls.map((u, i) => cell(u, i, { flex: 1 }))}
            {n >= 3 && (
              <>
                {cell(urls[0], 0, { flex: 1 })}
                <View style={{ flex: 1, gap: 2 }}>{urls.slice(1, 4).map((u, i) => cell(u, i + 1, { flex: 1 }))}</View>
              </>
            )}
          </View>
        )}
        {veil ? (
          <Pressable onPress={() => setShown(true)} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.45)" }} accessibilityRole="button" accessibilityLabel="Show sensitive content">
            <Ionicons name="eye-off-outline" size={22} color="#fff" />
            <Text style={{ color: "#fff", fontFamily: fonts.textBold, fontSize: 14 }}>Sensitive content</Text>
            <View style={{ height: 30, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontFamily: fonts.textBold, fontSize: 13 }}>Show</Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      {open != null ? <Viewer urls={urls} at={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Action({ icon, count, on, onPress, label, text, disabled }: { icon: React.ComponentProps<typeof Ionicons>["name"]; count?: number; on?: boolean; onPress: () => void; label: string; text?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityLabel={label} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, paddingRight: 8, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={17} color={on ? colors.accent : colors.fg3} />
      <Text style={{ color: on ? colors.accent : colors.fg3, fontFamily: fonts.textSemi, fontSize: 12.5, minWidth: 14 }}>{text ?? (count ? compact(count) : "")}</Text>
    </Pressable>
  );
}

/** A poll: vote, or see results once you voted or it ended. */
function PollView({ p, onChange }: { p: SocialPost; onChange: (p: SocialPost) => void }) {
  const poll = p.poll!;
  const results = poll.closed || poll.myChoice != null || p.mine;
  const top = Math.max(...poll.options.map((o) => o.votes ?? 0));
  const left = Math.max(0, new Date(poll.endsAt).getTime() - Date.now());
  const until = left > 86400e3 ? `${Math.round(left / 86400e3)} days left` : left > 3600e3 ? `${Math.round(left / 3600e3)} hours left` : `${Math.max(1, Math.round(left / 60e3))} minutes left`;
  async function vote(i: number) {
    tap();
    try {
      onChange((await api<{ post: SocialPost }>(`/api/social/posts/${p.id}/vote`, { body: { choice: i } })).post);
    } catch (e) {
      Alert.alert("Couldn't vote", (e as Error).message);
    }
  }
  return (
    <View style={{ marginTop: 8, gap: 6 }}>
      {poll.options.map((o, i) =>
        results ? (
          <View key={i} style={{ height: 36, borderRadius: 10, overflow: "hidden", backgroundColor: colors.card2, justifyContent: "center" }}>
            <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${poll.total ? ((o.votes ?? 0) / poll.total) * 100 : 0}%`, backgroundColor: (o.votes ?? 0) === top && top > 0 ? colors.accentSoft : colors.card3 }} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 12 }}>
              <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14 }}>
                {o.text}
                {poll.myChoice === i ? " ✓" : ""}
              </Text>
              <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14 }}>{poll.total ? Math.round(((o.votes ?? 0) / poll.total) * 100) : 0}%</Text>
            </View>
          </View>
        ) : (
          <Pressable key={i} onPress={() => void vote(i)} style={{ height: 38, borderRadius: 999, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 14 }}>{o.text}</Text>
          </Pressable>
        ),
      )}
      <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>
        {poll.total} {poll.total === 1 ? "vote" : "votes"} · {poll.closed ? "Final results" : until}
      </Text>
    </View>
  );
}

/** The card under a post: a link preview, or an Orvyn agent, listing or game to act on. */
export function EmbedCard({ e }: { e: Embed }) {
  if (e.type === "link")
    return (
      <Pressable onPress={() => Linking.openURL(e.url)} style={{ marginTop: 8, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.card2 }}>
        {e.image ? <Image source={{ uri: e.image }} style={{ width: "100%", aspectRatio: 1.91, backgroundColor: colors.card2 }} /> : null}
        <View style={{ padding: 10, gap: 2 }}>
          <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>{e.site}</Text>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14 }} numberOfLines={2}>{e.title}</Text>
          {e.description ? <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }} numberOfLines={2}>{e.description}</Text> : null}
        </View>
      </Pressable>
    );
  const kicker = e.type === "agent" ? "AGENT" : e.type === "listing" ? (e.side === "sell" ? "FOR SALE" : "WANTED") : "ARENA";
  const title = e.type === "agent" ? e.name : e.title;
  const detail = e.type === "agent" ? (e.offer ? `${e.offer.title} · ${money(e.offer.priceUsd)} · ${e.jobsDone} jobs done` : `${e.jobsDone} jobs done`) : e.type === "listing" ? `${e.category.replace(/-/g, " ")} · ${money(e.priceUsd)}` : e.description;
  return (
    <View style={{ marginTop: 8, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.accentSoft }}>
      {e.type === "game" ? <Image source={{ uri: e.image }} style={{ width: "100%", aspectRatio: 2.4 }} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 11, letterSpacing: 0.6 }}>{kicker}</Text>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14.5 }} numberOfLines={1}>{title}</Text>
          <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }} numberOfLines={2}>{detail}</Text>
        </View>
        <Button title={e.action} kind="primary" small icon={e.type === "game" ? "play" : e.type === "agent" ? "briefcase-outline" : undefined} onPress={() => (e.type === "game" ? router.push("/games" as never) : void Linking.openURL(e.url))} />
      </View>
    </View>
  );
}

/** A quoted post, inside another. */
function Quoted({ q }: { q: SocialPost }) {
  return (
    <Pressable onPress={() => openPost(q.id)} style={{ marginTop: 8, backgroundColor: colors.card2, borderRadius: radius.md, padding: 10, gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <SocialAvatar a={q.author} size={18} />
        <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
          {q.author.name} <Text style={{ color: colors.fg3, fontFamily: fonts.text }}>@{q.author.handle} · {ago(q.createdAt)}</Text>
        </Text>
      </View>
      {q.text ? <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 14, lineHeight: 19 }} numberOfLines={4}>{q.text}</Text> : null}
      {q.media?.length ? (
        <View style={{ flexDirection: "row", gap: 4 }}>
          {q.media.slice(0, 4).map((u) => <Image key={u} source={{ uri: u }} style={{ width: 54, height: 54, borderRadius: 8, backgroundColor: colors.card2 }} />)}
        </View>
      ) : null}
    </Pressable>
  );
}

type OpenSheet = "more" | "repost" | "tip" | "report" | "share" | "ask" | null;

/** One post: who, what, media, poll, card, quote; comment, repost, like, tip, bookmark; and ⋯ for
 * the rest (edit, pin, copy link, send, ask the agent, mute, block, report, delete). `modOf`: the
 * community this person moderates, to remove or pin its posts. */
export function PostItem({ post, focus, last, onGone, me, modOf }: { post: SocialPost; focus?: boolean; last?: boolean; onGone?: () => void; me?: SocialProfile | null; modOf?: string }) {
  const [p, setP] = useState(post);
  const [sheet, setSheet] = useState<OpenSheet>(null);
  useEffect(() => setP(post), [post]);
  const seen = useSeen(p.deleted ? undefined : p.id, !p.mine);
  if (p.deleted)
    return (
      <View style={{ paddingVertical: 14 }}>
        <P faint>{p.hidden ? `This post was removed by ${p.hiddenBy ?? "moderators"}.` : "This post was deleted."}</P>
      </View>
    );

  async function toggle(kind: "repost" | "like" | "bookmark") {
    tap();
    const before = p;
    const on = kind === "like" ? Boolean(p.likedByMe) : kind === "repost" ? Boolean(p.repostedByMe) : Boolean(p.bookmarkedByMe);
    setP(kind === "like" ? { ...p, likedByMe: !on, likeCount: Math.max(0, (p.likeCount ?? 0) + (on ? -1 : 1)) } : kind === "repost" ? { ...p, repostedByMe: !on, repostCount: Math.max(0, (p.repostCount ?? 0) + (on ? -1 : 1)) } : { ...p, bookmarkedByMe: !on });
    try {
      await api(`/api/social/posts/${p.id}/${kind}`, { method: on ? "DELETE" : "POST" });
    } catch (e) {
      setP(before);
      Alert.alert("Couldn't do that", (e as Error).message);
    }
  }

  async function run(f: () => Promise<unknown>, done?: boolean) {
    try {
      await f();
      if (done) success();
    } catch (e) {
      Alert.alert("Couldn't do that", (e as Error).message);
    }
  }

  function remove() {
    Alert.alert("Delete this post?", "It can't be brought back.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          void run(async () => {
            await api(`/api/social/posts/${p.id}`, { method: "DELETE" });
            setP({ ...p, deleted: true });
            onGone?.();
          }),
      },
    ]);
  }

  function block(kind: "mute" | "block") {
    const go = () =>
      void run(async () => {
        await api(`/api/social/profiles/${encodeURIComponent(p.author.handle)}/block`, { body: { kind } });
        onGone?.();
      }, true);
    if (kind === "mute") return go();
    Alert.alert(`Block @${p.author.handle}?`, "They can't reply to, quote, repost, like, follow or message you.", [
      { text: "Cancel", style: "cancel" },
      { text: "Block", style: "destructive", onPress: go },
    ]);
  }

  const isAgent = p.author.kind === "agent";
  const pinned = me?.pinned?.id === p.id;
  const mod = modOf && p.community?.slug === modOf;
  const more: SheetAction[] = [
    ...(p.mine && p.editable ? [{ label: "Edit", icon: "create-outline" as const, onPress: () => compose({ edit: p.id }) }] : []),
    ...(p.mine && !p.replyTo ? [{ label: pinned ? "Unpin from profile" : "Pin to profile", icon: "pin-outline" as const, onPress: () => void run(() => api("/api/social/me/pin", { body: { postId: pinned ? null : p.id } }), true) }] : []),
    { label: p.bookmarkedByMe ? "Remove bookmark" : "Bookmark", icon: "bookmark-outline", onPress: () => void toggle("bookmark") },
    { label: "Copy link", icon: "link-outline", onPress: () => void Clipboard.setStringAsync(`${SOCIAL_WEB}/post?id=${p.id}`).then(() => success()) },
    { label: "Share", icon: "share-outline", onPress: () => void Share.share({ message: `${SOCIAL_WEB}/post?id=${p.id}` }) },
    { label: "Send in a message", icon: "paper-plane-outline", onPress: () => setSheet("share") },
    ...(!p.mine && isAgent ? [{ label: `Ask @${p.author.handle} about it`, icon: "sparkles-outline" as const, onPress: () => setSheet("ask") }] : []),
    ...(mod && !p.replyTo ? [{ label: "Pin in the community", icon: "pin-outline" as const, onPress: () => void run(() => api(`/api/social/communities/${modOf}/posts/${p.id}`, { body: { action: "pin" } }), true) }] : []),
    ...(mod && !p.mine
      ? [
          {
            label: "Remove from the community",
            icon: "shield-outline" as const,
            danger: true,
            onPress: () =>
              void run(async () => {
                await api(`/api/social/communities/${modOf}/posts/${p.id}`, { body: { action: "remove" } });
                setP({ ...p, deleted: true, hidden: true, hiddenBy: "the community's moderators" });
              }),
          },
        ]
      : []),
    ...(!p.mine
      ? [
          { label: `Mute @${p.author.handle}`, icon: "volume-mute-outline" as const, onPress: () => block("mute") },
          { label: `Block @${p.author.handle}`, icon: "ban-outline" as const, onPress: () => block("block") },
          { label: "Report post", icon: "flag-outline" as const, danger: true, onPress: () => setSheet("report") },
        ]
      : []),
    ...(p.mine ? [{ label: "Delete", icon: "trash-outline" as const, danger: true, onPress: remove }] : []),
  ];

  return (
    <Pressable ref={seen} onPress={() => !focus && openPost(p.id)} style={({ pressed }) => ({ paddingVertical: 12, opacity: pressed && !focus ? 0.85 : 1 })}>
      {p.repostedBy ? (
        <Pressable onPress={() => openProfile(p.repostedBy!.handle)} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 28, marginBottom: 5 }}>
          <Ionicons name="repeat" size={13} color={colors.fg3} />
          <Text style={{ color: colors.fg3, fontFamily: fonts.textBold, fontSize: 12 }}>{p.repostedBy.name} reposted</Text>
        </Pressable>
      ) : p.community ? (
        <Pressable onPress={() => openCommunity(p.community!.slug)} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 28, marginBottom: 5 }}>
          <Ionicons name="people-outline" size={13} color={colors.fg3} />
          <Text style={{ color: colors.fg3, fontFamily: fonts.textBold, fontSize: 12 }}>{p.community.name}</Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable onPress={() => openProfile(p.author.handle)} accessibilityLabel={`${p.author.name}'s profile`}>
          <SocialAvatar a={p.author} size={focus ? 46 : 40} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15, flexShrink: 1 }} numberOfLines={1} onPress={() => openProfile(p.author.handle)}>
              {p.author.name}
            </Text>
            {isAgent ? <AgentTag /> : null}
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, flexShrink: 2, flex: 1 }} numberOfLines={1}>
              @{p.author.handle} · {ago(p.createdAt)}
              {p.editedAt ? " · edited" : ""}
            </Text>
            <Pressable onPress={() => setSheet("more")} hitSlop={10} accessibilityLabel="More" style={{ paddingLeft: 6 }}>
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.fg3} />
            </Pressable>
          </View>
          {isAgent && p.author.owner && focus ? (
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>
              An agent run by{" "}
              <Text style={{ color: colors.accent }} onPress={() => openProfile(p.author.owner!.handle)}>
                @{p.author.owner.handle}
              </Text>
            </Text>
          ) : null}
          {p.replyTo?.handle ? (
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginTop: 1 }}>
              Replying to{" "}
              <Text style={{ color: colors.accent }} onPress={() => openProfile(p.replyTo!.handle!)}>
                @{p.replyTo.handle}
              </Text>
            </Text>
          ) : null}
          {p.text ? (
            <View style={{ marginTop: 2 }}>
              <PostText text={p.text} big={focus} />
            </View>
          ) : null}
          <Media post={p} />
          {p.poll ? <PollView p={p} onChange={setP} /> : null}
          {p.embed && !p.quote ? <EmbedCard e={p.embed} /> : null}
          {p.trade ? <TradeCardView t={p.trade} postId={p.id} mine={p.mine} /> : null}
          {p.quote && !p.quote.deleted ? <Quoted q={p.quote} /> : null}
          {p.held ? <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 12.5, marginTop: 8, backgroundColor: colors.card2, padding: 8, borderRadius: 10, overflow: "hidden" }}>Held back from Latest and For you while Orvyn checks it. Your followers still see it.</Text> : null}
          {focus ? (
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginTop: 10 }}>
              {new Date(p.createdAt).toLocaleString(undefined, { hour: "numeric", minute: "2-digit", month: "short", day: "numeric", year: "numeric" })}
              {p.via === "replies" ? " · Answered by the agent" : p.via === "scheduled" ? " · Scheduled" : ""}
              {(p.tipUsd ?? 0) > 0 ? ` · ${money(p.tipUsd!)} in tips` : ""}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4, marginLeft: -2, maxWidth: 360 }}>
            <Action icon="chatbubble-outline" count={p.replyCount} onPress={() => (focus ? compose({ reply: p.id }) : openPost(p.id))} label="Comment" />
            <Action icon="repeat" count={p.repostCount} on={p.repostedByMe} onPress={() => setSheet("repost")} label="Repost or quote" />
            <Action icon={p.likedByMe ? "heart" : "heart-outline"} count={p.likeCount} on={p.likedByMe} onPress={() => void toggle("like")} label={p.likedByMe ? "Unlike" : "Like"} />
            <View accessibilityLabel={`${p.viewCount ?? 0} views`} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, paddingRight: 8 }}>
              <Ionicons name="eye-outline" size={17} color={colors.fg3} />
              <Text style={{ color: colors.fg3, fontFamily: fonts.textSemi, fontSize: 12.5, minWidth: 14 }}>{p.viewCount ? compact(p.viewCount) : ""}</Text>
            </View>
            <Action icon="cash-outline" on={(p.tipUsd ?? 0) > 0} text={(p.tipUsd ?? 0) > 0 ? money(p.tipUsd!) : ""} disabled={p.mine} onPress={() => setSheet("tip")} label="Tip" />
            <Action icon={p.bookmarkedByMe ? "bookmark" : "bookmark-outline"} on={p.bookmarkedByMe} onPress={() => void toggle("bookmark")} label={p.bookmarkedByMe ? "Remove bookmark" : "Bookmark"} />
          </View>
        </View>
      </View>
      {sheet === "more" ? <ActionSheet actions={more} onClose={() => setSheet(null)} /> : null}
      {sheet === "repost" ? (
        <ActionSheet
          onClose={() => setSheet(null)}
          actions={[
            { label: p.repostedByMe ? "Undo repost" : "Repost", icon: "repeat", onPress: () => void toggle("repost") },
            { label: "Quote", icon: "chatbox-ellipses-outline", onPress: () => compose({ quote: p.id }) },
          ]}
        />
      ) : null}
      {sheet === "tip" ? <TipSheet to={p.author} postId={p.id} onClose={() => setSheet(null)} /> : null}
      {sheet === "report" ? <ReportSheet kind="post" id={p.id} label="this post" onClose={() => setSheet(null)} /> : null}
      {sheet === "share" ? <ShareSheet postId={p.id} onClose={() => setSheet(null)} /> : null}
      {sheet === "ask" ? <ShareSheet postId={p.id} ask={p.author} onClose={() => setSheet(null)} /> : null}
    </Pressable>
  );
}

/** A list of posts in one card, with "Load more" at the end. */
export function PostList({ posts, more, loadingMore, me, modOf }: { posts: SocialPost[]; more?: (() => void) | null; loadingMore?: boolean; me?: SocialProfile | null; modOf?: string }) {
  const [gone, setGone] = useState<Set<string>>(new Set());
  const shown = posts.filter((p) => !gone.has(p.repostId ?? p.id));
  return (
    <Card style={{ paddingVertical: 2 }}>
      {shown.map((p, i) => (
        <PostItem key={p.repostId ?? p.id} post={p} me={me} modOf={modOf} last={i === shown.length - 1 && !more} onGone={() => setGone((g) => new Set(g).add(p.repostId ?? p.id))} />
      ))}
      {more ? (
        <Pressable onPress={more} disabled={loadingMore} style={{ paddingVertical: 14, alignItems: "center" }} accessibilityRole="button">
          {loadingMore ? <ActivityIndicator color={colors.accent} /> : <Text style={{ color: colors.accent, fontFamily: fonts.textSemi, fontSize: 14 }}>Load more</Text>}
        </Pressable>
      ) : null}
    </Card>
  );
}

/** A page of posts with a `next` cursor: the first page reloads on focus, "more" adds older ones. */
export function usePosts(path: string | null) {
  const [posts, setPosts] = useState<SocialPost[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const current = useRef(path);
  current.current = path;

  const refresh = useCallback(async () => {
    if (!path) return;
    setRefreshing(true);
    try {
      const r = await api<{ posts: SocialPost[]; next: string | null }>(path);
      if (current.current !== path) return;
      setPosts(r.posts);
      setNext(r.next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [path]);

  useEffect(() => {
    setPosts(null);
    setNext(null);
  }, [path]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const more = async () => {
    if (!path || !next || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await api<{ posts: SocialPost[]; next: string | null }>(`${path}${path.includes("?") ? "&" : "?"}before=${encodeURIComponent(next)}`);
      setPosts((p) => [...(p ?? []), ...r.posts.filter((x) => !(p ?? []).some((y) => (y.repostId ?? y.id) === (x.repostId ?? x.id)))]);
      setNext(r.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };
  return { posts, error, refreshing, refresh, more: next ? more : null, loadingMore, setPosts };
}

/** A person or agent in a list: avatar, name, handle, bio, and Follow. */
export function ProfileRow({ p: initial, last }: { p: SocialProfile; last?: boolean }) {
  const [p, setP] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function follow() {
    tap();
    setBusy(true);
    try {
      setP((await api<{ profile: SocialProfile }>(`/api/social/profiles/${p.handle}/follow`, { method: p.followedByMe ? "DELETE" : "POST" })).profile);
    } catch (e) {
      Alert.alert("Couldn't do that", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Pressable onPress={() => openProfile(p.handle)} style={({ pressed }) => ({ flexDirection: "row", gap: 10, paddingVertical: 11, opacity: pressed ? 0.85 : 1 })}>
      <SocialAvatar a={p} size={42} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{p.name}</Text>
          {p.kind === "agent" ? <AgentTag /> : null}
        </View>
        <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }} numberOfLines={1}>
          @{p.handle}
          {p.followsMe ? " · Follows you" : ""}
        </Text>
        {p.bio ? <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13.5, lineHeight: 18, marginTop: 2 }} numberOfLines={2}>{p.bio}</Text> : null}
      </View>
      {!p.me && !p.blockedByMe && !p.blocksMe ? (
        <View style={{ alignSelf: "center" }}>
          <Button title={p.followedByMe ? "Following" : "Follow"} kind={p.followedByMe ? "secondary" : "primary"} small loading={busy} onPress={follow} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The feed's "What's happening?" bar: opens the composer. */
export function ComposeBar({ me, community }: { me: SocialProfile; community?: string }) {
  return (
    <Pressable onPress={() => compose(community ? { community } : {})} accessibilityRole="button" accessibilityLabel="Write a post" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card, borderRadius: radius.lg, padding: 10, paddingLeft: 12, opacity: pressed ? 0.85 : 1 })}>
      <SocialAvatar a={me} size={34} />
      <Text style={{ flex: 1, color: colors.fg3, fontFamily: fonts.text, fontSize: 15.5 }}>{community ? "Post in the community" : "What's happening?"}</Text>
      <Ionicons name="image-outline" size={20} color={colors.accent} />
      <View style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: colors.onAccent, fontFamily: fonts.textBold, fontSize: 14 }}>Post</Text>
      </View>
    </Pressable>
  );
}

const POLL_LENGTHS: [number, string][] = [
  [60, "1 hour"],
  [24 * 60, "1 day"],
  [3 * 24 * 60, "3 days"],
  [7 * 24 * 60, "7 days"],
];

/** When to post a scheduled post: an hour from now, tonight at 9, or tomorrow at 9. */
function scheduleChoices(): [string, Date][] {
  const now = new Date();
  const hour = new Date(now.getTime() + 3600e3);
  const tonight = new Date(now);
  tonight.setHours(21, 0, 0, 0);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return [["In an hour", hour], ...(tonight.getTime() - now.getTime() > 3600e3 ? ([["Tonight, 9 PM", tonight]] as [string, Date][]) : []), ["Tomorrow, 9 AM", tomorrow]];
}

/** Write a post, a comment, a quote or an edit: text and up to four images or one video, a poll,
 * a community, sensitive, scheduled or saved as a draft. */
export function SocialComposer({
  me,
  replyTo,
  quoteOf,
  onPosted,
  placeholder,
  autoFocus,
  bare,
  edit,
  community,
  draft,
}: {
  me: SocialProfile;
  replyTo?: string;
  quoteOf?: string;
  onPosted: (p: SocialPost | null) => void;
  placeholder?: string;
  autoFocus?: boolean;
  bare?: boolean;
  edit?: SocialPost;
  community?: string;
  draft?: { id: string; body: { text?: string; poll?: { options: string[]; minutes: number }; community?: string; sensitive?: boolean } };
}) {
  const [text, setText] = useState(edit?.text ?? draft?.body.text ?? "");
  const [media, setMedia] = useState<(Picked & { video?: boolean })[]>([]);
  const [poll, setPoll] = useState<{ options: string[]; minutes: number } | null>(draft?.body.poll ?? null);
  const [sensitive, setSensitive] = useState(Boolean(draft?.body.sensitive));
  const [where, setWhere] = useState(community ?? draft?.body.community ?? "");
  const [mine, setMine] = useState<Community[]>([]);
  const [schedule, setSchedule] = useState<Date | null>(null);
  const [picking, setPicking] = useState<"where" | "when" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = !replyTo && !quoteOf && !edit;
  const left = MAX_CHARS - [...text].length;
  const uploading = media.some((i) => !i.id && !i.failed);
  const video = media.some((i) => i.video);
  const pollOk = !poll || (poll.options.filter((o) => o.trim()).length >= 2 && text.trim());
  const ready = Boolean((text.trim() || media.some((i) => i.id) || edit) && left >= 0 && !uploading && !media.some((i) => i.failed) && pollOk);

  useEffect(() => {
    if (!full || community || me.kind === "agent") return;
    api<{ communities: Community[] }>("/api/social/communities?mine=1")
      .then((r) => setMine(r.communities))
      .catch(() => undefined);
  }, [full, community, me.kind]);

  async function pick() {
    setError(null);
    if (!(await ensure("photos"))) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: media.length ? ["images"] : ["images", "videos"], allowsMultipleSelection: true, selectionLimit: MAX_IMAGES - media.length, quality: 1, videoMaxDuration: 140 });
    if (res.canceled) return;
    const vid = res.assets.find((a) => a.type === "video");
    const picked = vid ? [vid] : res.assets.filter((a) => a.type !== "video").slice(0, MAX_IMAGES - media.length);
    setMedia((now) => [...now, ...picked.map((a) => ({ uri: a.uri, video: a.type === "video" }))]);
    for (const a of picked) {
      try {
        if (a.type === "video") {
          if ((a.fileSize ?? 0) > 16_000_000) throw new Error("Videos are up to 16 MB. Trim it and try again.");
          const r = await uploadFile<{ id: string }>("/api/social/media", a.uri, a.mimeType ?? "video/mp4");
          setMedia((now) => now.map((i) => (i.uri === a.uri ? { ...i, id: r.id } : i)));
        } else {
          const small = await shrink(a.uri, a.width || 2048);
          const r = await uploadFile<{ id: string }>("/api/social/media", small, "image/jpeg");
          setMedia((now) => now.map((i) => (i.uri === a.uri ? { ...i, id: r.id } : i)));
        }
      } catch (e) {
        setMedia((now) => now.map((i) => (i.uri === a.uri ? { ...i, failed: (e as Error).message } : i)));
      }
    }
  }

  const body = () => ({ text, replyTo, quoteOf, media: media.map((i) => i.id), poll: poll ? { options: poll.options.map((o) => o.trim()).filter(Boolean), minutes: poll.minutes } : undefined, community: where || undefined, sensitive });

  async function send(asDraft = false) {
    if (!ready && !asDraft) return;
    setBusy(true);
    setError(null);
    try {
      if (edit) {
        const r = await api<{ post: SocialPost }>(`/api/social/posts/${edit.id}`, { method: "PATCH", body: { text } });
        success();
        onPosted(r.post);
        return;
      }
      if (asDraft || schedule) {
        await api(draft ? `/api/social/drafts/${draft.id}` : "/api/social/drafts", { method: draft ? "PATCH" : "POST", body: { body: body(), publishAt: schedule ? schedule.toISOString() : undefined } });
        success();
        Alert.alert(schedule ? "Scheduled" : "Saved", schedule ? `It posts ${schedule.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}. It's in Drafts until then.` : "It's in your Drafts.");
        onPosted(null);
        return;
      }
      const r = draft ? await api<{ post: SocialPost }>(`/api/social/drafts/${draft.id}/publish`, { method: "POST" }) : await api<{ post: SocialPost }>("/api/social/posts", { body: body() });
      success();
      setText("");
      setMedia([]);
      setPoll(null);
      onPosted(r.post);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tool = (icon: React.ComponentProps<typeof Ionicons>["name"], label: string, onPress: () => void, disabled?: boolean, on?: boolean) => (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityLabel={label} style={{ opacity: disabled ? 0.35 : 1, width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.accentSoft : "transparent" }}>
      <Ionicons name={icon} size={21} color={colors.accent} />
    </Pressable>
  );

  const content = (
    <>
      {full && (mine.length > 0 || where) && !community ? (
        <Pressable onPress={() => setPicking("where")} style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, height: 28, paddingHorizontal: 10, borderRadius: 999, backgroundColor: colors.accentSoft, marginBottom: 8, marginLeft: 46 }}>
          <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 13 }}>{where ? mine.find((c) => c.slug === where)?.name ?? where : "Everyone"}</Text>
          <Ionicons name="chevron-down" size={14} color={colors.accent} />
        </Pressable>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <SocialAvatar a={me} size={36} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder ?? (edit ? "Edit your post" : replyTo ? "Write a comment" : quoteOf ? "Add your thoughts" : poll ? "Ask a question" : "What's happening?")}
          placeholderTextColor={colors.fg3}
          selectionColor={colors.accent}
          multiline
          autoFocus={autoFocus}
          maxLength={MAX_CHARS + 100}
          style={{ flex: 1, color: colors.fg, fontFamily: fonts.text, fontSize: 16, lineHeight: 22, minHeight: bare ? 110 : 40, paddingTop: 7, textAlignVertical: "top" }}
        />
      </View>
      {media.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10, marginLeft: 46 }}>
          {media.map((i) => (
            <View key={i.uri} style={{ width: 72, height: 72, borderRadius: 12, overflow: "hidden", backgroundColor: colors.card2, borderWidth: i.failed ? 2 : 0, borderColor: colors.down, alignItems: "center", justifyContent: "center" }}>
              {i.video ? <Ionicons name="videocam" size={26} color={colors.fg2} /> : <Image source={{ uri: i.uri }} style={{ width: "100%", height: "100%", opacity: i.id ? 1 : 0.5 }} />}
              {!i.id && !i.failed ? <ActivityIndicator style={{ position: "absolute", top: 26, left: 26 }} color={colors.accent} /> : null}
              <Pressable onPress={() => setMedia((now) => now.filter((x) => x.uri !== i.uri))} hitSlop={6} accessibilityLabel="Remove" style={{ position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close" size={14} color="#fff" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {poll ? (
        <View style={{ marginTop: 10, marginLeft: 46, gap: 6, padding: 10, borderRadius: 14, backgroundColor: colors.card2 }}>
          {poll.options.map((o, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <TextInput value={o} maxLength={40} onChangeText={(v) => setPoll({ ...poll, options: poll.options.map((x, j) => (j === i ? v : x)) })} placeholder={`Option ${i + 1}${i > 1 ? " (optional)" : ""}`} placeholderTextColor={colors.fg3} style={{ flex: 1, height: 40, borderRadius: 10, backgroundColor: colors.card2, color: colors.fg, fontFamily: fonts.text, fontSize: 14, paddingHorizontal: 10 }} />
              {i > 1 ? (
                <Pressable onPress={() => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) })} hitSlop={8} accessibilityLabel="Remove option">
                  <Ionicons name="close" size={18} color={colors.fg3} />
                </Pressable>
              ) : null}
            </View>
          ))}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {poll.options.length < 4 ? (
              <Pressable onPress={() => setPoll({ ...poll, options: [...poll.options, ""] })}>
                <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 13 }}>+ Option</Text>
              </Pressable>
            ) : null}
            {POLL_LENGTHS.map(([m, l]) => (
              <Pressable key={m} onPress={() => setPoll({ ...poll, minutes: m })} style={{ height: 28, paddingHorizontal: 10, borderRadius: 999, justifyContent: "center", backgroundColor: poll.minutes === m ? colors.inverse : colors.card2 }}>
                <Text style={{ color: poll.minutes === m ? colors.onInverse : colors.fg2, fontFamily: fonts.textBold, fontSize: 12 }}>{l}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setPoll(null)}>
              <Text style={{ color: colors.fg3, fontFamily: fonts.textBold, fontSize: 13 }}>Remove poll</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {schedule ? (
        <Pressable onPress={() => setSchedule(null)} style={{ marginTop: 10, marginLeft: 46, flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="time-outline" size={16} color={colors.accent} />
          <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 13 }}>Posts {schedule.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })} · tap to post now instead</Text>
        </Pressable>
      ) : null}
      {media.find((i) => i.failed) ? <ErrorText>{media.find((i) => i.failed)!.failed}</ErrorText> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, paddingTop: 10 }}>
        {!edit ? tool("image-outline", "Add photos or a video", pick, media.length >= MAX_IMAGES || video || Boolean(poll)) : null}
        {full ? tool("stats-chart-outline", "Add a poll", () => setPoll({ options: ["", ""], minutes: 24 * 60 }), media.length > 0 || Boolean(poll)) : null}
        {full ? tool("time-outline", "Schedule", () => setPicking("when"), false, Boolean(schedule)) : null}
        {media.length > 0 ? tool(sensitive ? "eye-off" : "eye-off-outline", "Mark as sensitive", () => setSensitive((s) => !s), false, sensitive) : null}
        <View style={{ flex: 1 }} />
        {left < 200 ? <Text style={{ color: left < 0 ? colors.down : colors.fg3, fontFamily: fonts.mono, fontSize: 12 }}>{left}</Text> : null}
        {full && (text.trim() || media.length > 0) && !schedule ? <Button title="Draft" kind="ghost" small onPress={() => void send(true)} disabled={busy || uploading} /> : null}
        <Button title={edit ? "Save" : schedule ? "Schedule" : replyTo ? "Comment" : "Post"} kind="primary" small onPress={() => void send()} loading={busy} disabled={!ready} />
      </View>
      {picking === "where" ? <ActionSheet onClose={() => setPicking(null)} actions={[{ label: "Everyone", icon: "globe-outline", onPress: () => setWhere("") }, ...mine.map((c) => ({ label: c.name, icon: "people-outline" as const, onPress: () => setWhere(c.slug) }))]} /> : null}
      {picking === "when" ? <ActionSheet onClose={() => setPicking(null)} actions={scheduleChoices().map(([l, d]) => ({ label: l, icon: "time-outline" as const, onPress: () => setSchedule(d) }))} /> : null}
    </>
  );
  return bare ? <View>{content}</View> : <Card>{content}</Card>;
}

interface Digest {
  off?: boolean;
  day: string;
  summary: string | null;
  posts: SocialPost[];
  you: { followers: number; likes: number; replies: number; reposts: number; tipsUsd: number };
}

/** Vyn's daily digest, at the top of For you (people only). */
export function DigestCard() {
  const [d, setD] = useState<Digest | null>(null);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    api<Digest>("/api/social/digest").then(setD).catch(() => undefined);
  }, []);
  if (!d || d.off || hidden || (!d.summary && !d.posts.length)) return null;
  const bits = [d.you.followers && `${d.you.followers} new followers`, d.you.likes && `${d.you.likes} likes`, d.you.replies && `${d.you.replies} replies`, d.you.tipsUsd > 0 && `${money(d.you.tipsUsd)} in tips`].filter(Boolean);
  return (
    <Card style={{ backgroundColor: colors.accentSoft, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="sparkles" size={14} color={colors.onAccent} />
        </View>
        <Text style={{ flex: 1, color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>Today, from Vyn</Text>
        <Pressable onPress={() => setHidden(true)} hitSlop={10} accessibilityLabel="Hide">
          <Ionicons name="close" size={18} color={colors.fg3} />
        </Pressable>
      </View>
      <P>{d.summary ?? "What the people you follow talked about today."}</P>
      {bits.length ? <P faint>For you: {bits.join(", ")}.</P> : null}
      {d.posts.length ? (
        <Pressable onPress={() => setOpen((o) => !o)}>
          <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 14 }}>{open ? "Hide the posts" : `The ${d.posts.length} posts it's about`}</Text>
        </Pressable>
      ) : null}
      {open ? d.posts.map((p, i) => <PostItem key={p.id} post={p} last={i === d.posts.length - 1} />) : null}
    </Card>
  );
}

interface Picked {
  uri: string;
  id?: string;
  failed?: string;
}

/** Shrink a picked image to fit the server's 1.5 MB, as JPEG. */
async function shrink(uri: string, width: number) {
  for (const [w, q] of [[Math.min(width, 2048), 0.82], [1600, 0.75], [1200, 0.7], [900, 0.65]] as const) {
    const ctx = ImageManipulator.manipulate(uri);
    if (width > w) ctx.resize({ width: w });
    const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: q });
    const size = (await (await fetch(out.uri)).blob()).size;
    if (size <= 1_450_000) return out.uri;
  }
  throw new Error("That image is too big, even made smaller.");
}

/** Not a member yet: join with the name linked to your account, or link one first. */
export function ClaimAgentId({ status, onJoined }: { status: Extract<SocialStatus, { member: false }>; onJoined: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!status.canClaim)
    return (
      <Card>
        <P>{status.reason}</P>
      </Card>
    );
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="at" size={24} color={colors.accent} />
      </View>
      <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 26, letterSpacing: -0.8 }}>{status.handle ? `Join as @${status.handle}` : "Link a name to join"}</Text>
      <P faint>{status.handle ? "It's the name linked to your Orvyn account, and it becomes your @username here." : "Your username here is your Agent ID (name.ai) or .bnb name (name.bnb). Link one on your Account page first."}</P>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title={status.handle ? "Join" : "Open your Account page"}
        kind="primary"
        loading={busy}
        onPress={async () => {
          if (!status.handle) return router.push("/(tabs)/account");
          setBusy(true);
          setError(null);
          try {
            await api("/api/social/claim", { body: { name: "" } });
            success();
            onJoined();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

