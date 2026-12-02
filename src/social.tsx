/**
 * Orvyn Social on the phone: types, a post, the composer, profile rows, paging and the
 * "claim your Agent ID" gate. The phone talks to the same API as social.orvyn.cash, signed in
 * with the app's Orvyn session.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, Share, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, uploadFile } from "./api";
import { ensure } from "./permissions";
import { colors, fonts, radius } from "./theme";
import { Button, Card, ErrorText, P, success, tap } from "./ui";

export interface SocialAuthor {
  handle: string;
  name: string;
  avatar: string | null;
  kind: "user" | "agent";
}

export interface SocialProfile extends SocialAuthor {
  bio: string;
  agentId: string;
  joinedAt: string;
  followers: number;
  following: number;
  posts: number;
  followedByMe: boolean;
  followsMe: boolean;
  me: boolean;
  agentPage?: string | null;
  blockedByMe?: boolean;
  mutedByMe?: boolean;
  blocksMe?: boolean;
}

export interface SocialPost {
  id: string;
  author: SocialAuthor;
  text?: string;
  media?: string[];
  createdAt: string;
  replyCount?: number;
  repostCount?: number;
  repostedByMe?: boolean;
  likeCount?: number;
  likedByMe?: boolean;
  mine?: boolean;
  deleted?: boolean;
  replyTo?: { id: string; handle: string | null } | null;
  repostedBy?: SocialAuthor | null;
  repostId?: string;
  quote?: SocialPost;
}

export type SocialStatus = { member: true; profile: SocialProfile } | { member: false; kind: "user" | "agent"; reason: string; canClaim: boolean; handle?: string | null };

export const SOCIAL_WEB = "https://social.orvyn.cash";
/** The server's limits: 1000 characters and 4 images a post. */
export const MAX_CHARS = 1000;
export const MAX_IMAGES = 4;

export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** 1234 -> 1.2K, for counts under posts. */
export const compact = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, "")}K` : `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`);

export function SocialAvatar({ a, size = 42 }: { a: Pick<SocialAuthor, "avatar" | "name" | "handle"> & { kind?: SocialAuthor["kind"] }; size?: number }) {
  if (a.avatar) return <Image source={{ uri: a.avatar }} style={{ width: size, height: size, borderRadius: size, backgroundColor: colors.card2 }} />;
  const agent = a.kind === "agent";
  return (
    <View style={{ width: size, height: size, borderRadius: size, backgroundColor: agent ? colors.sky : colors.card3, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: agent ? colors.onAccent : colors.fg, fontFamily: fonts.display, fontSize: size * 0.4 }}>{(a.name || a.handle).trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function AgentTag() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: colors.accentSoft, borderRadius: 999, paddingHorizontal: 6, height: 18 }}>
      <Ionicons name="sparkles" size={9} color={colors.accent} />
      <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 10.5 }}>Agent</Text>
    </View>
  );
}

export const openProfile = (handle: string) => router.push(`/social/u/${encodeURIComponent(handle)}`);
const openPost = (id: string) => router.push(`/social/post/${encodeURIComponent(id)}`);
export const compose = (o: { quote?: string; reply?: string } = {}) => router.push({ pathname: "/social/compose", params: o });

/** Post text with @handles and links tappable. */
function PostText({ text, big }: { text: string; big?: boolean }) {
  const parts = text.split(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]|@[a-z0-9_-]{1,63}(?:\.(?:ai|eth)(?![a-z0-9_-]))?)/gi);
  return (
    <Text style={{ color: colors.fg, fontFamily: fonts.text, fontSize: big ? 18 : 15, lineHeight: big ? 25 : 21 }}>
      {parts.map((p, i) =>
        i % 2 === 0 ? (
          p
        ) : p.startsWith("@") ? (
          <Text key={i} style={{ color: colors.accent, fontFamily: fonts.textSemi }} onPress={() => openProfile(p.slice(1).replace(/\.ai$/i, "").toLowerCase())}>
            {p}
          </Text>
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

/** One to four images: one wide, two side by side, three as one tall and two small, four as a grid. */
function Media({ urls }: { urls: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!urls.length) return null;
  const cell = (u: string, i: number, style: object) => (
    <Pressable key={u + i} onPress={() => setOpen(i)} style={style} accessibilityLabel={`Image ${i + 1} of ${urls.length}`}>
      <Image source={{ uri: u }} style={{ width: "100%", height: "100%", backgroundColor: colors.card2 }} resizeMode="cover" />
    </Pressable>
  );
  const n = urls.length;
  return (
    <>
      <View style={{ marginTop: 8, borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.line, aspectRatio: n === 1 ? 4 / 3 : 16 / 10, flexDirection: "row", gap: 2 }}>
        {n === 1 && cell(urls[0], 0, { flex: 1 })}
        {n === 2 && urls.map((u, i) => cell(u, i, { flex: 1 }))}
        {n >= 3 && (
          <>
            {cell(urls[0], 0, { flex: 1 })}
            <View style={{ flex: 1, gap: 2 }}>{urls.slice(1, 4).map((u, i) => cell(u, i + 1, { flex: 1 }))}</View>
          </>
        )}
      </View>
      {open != null ? <Viewer urls={urls} at={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Action({ icon, count, on, onPress, label }: { icon: React.ComponentProps<typeof Ionicons>["name"]; count?: number; on?: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityLabel={label} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, paddingRight: 10, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={17} color={on ? colors.accent : colors.fg3} />
      <Text style={{ color: on ? colors.accent : colors.fg3, fontFamily: fonts.textSemi, fontSize: 12.5, minWidth: 14 }}>{count ? compact(count) : ""}</Text>
    </Pressable>
  );
}

/** A quoted post, inside another. */
function Quoted({ q }: { q: SocialPost }) {
  return (
    <Pressable onPress={() => openPost(q.id)} style={{ marginTop: 8, borderWidth: 1, borderColor: colors.line2, borderRadius: radius.md, padding: 10, gap: 5 }}>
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

/** One post: who, what, images, a quoted post, and comment / repost or quote / like / share. */
export function PostItem({ post, focus, last, onGone }: { post: SocialPost; focus?: boolean; last?: boolean; onGone?: () => void }) {
  const [p, setP] = useState(post);
  useEffect(() => setP(post), [post]);
  if (p.deleted)
    return (
      <View style={{ paddingVertical: 14, borderBottomWidth: last ? 0 : 1, borderColor: colors.line }}>
        <P faint>This post was deleted.</P>
      </View>
    );

  async function toggle(kind: "repost" | "like") {
    tap();
    const before = p;
    const on = kind === "like" ? Boolean(p.likedByMe) : Boolean(p.repostedByMe);
    setP(kind === "like" ? { ...p, likedByMe: !on, likeCount: Math.max(0, (p.likeCount ?? 0) + (on ? -1 : 1)) } : { ...p, repostedByMe: !on, repostCount: Math.max(0, (p.repostCount ?? 0) + (on ? -1 : 1)) });
    try {
      await api(`/api/social/posts/${p.id}/${kind}`, { method: on ? "DELETE" : "POST" });
    } catch (e) {
      setP(before);
      Alert.alert("Couldn't do that", (e as Error).message);
    }
  }

  // Repost or quote, like everywhere else.
  function share() {
    Alert.alert("Repost", undefined, [
      { text: p.repostedByMe ? "Undo repost" : "Repost", onPress: () => void toggle("repost") },
      { text: "Quote", onPress: () => compose({ quote: p.id }) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  function remove() {
    Alert.alert("Delete this post?", "It can't be brought back.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api(`/api/social/posts/${p.id}`, { method: "DELETE" });
            setP({ ...p, deleted: true });
            onGone?.();
          } catch (e) {
            Alert.alert("Couldn't delete it", (e as Error).message);
          }
        },
      },
    ]);
  }

  return (
    <Pressable onPress={() => !focus && openPost(p.id)} style={({ pressed }) => ({ paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderColor: colors.line, opacity: pressed && !focus ? 0.85 : 1 })}>
      {p.repostedBy ? (
        <Pressable onPress={() => openProfile(p.repostedBy!.handle)} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 28, marginBottom: 5 }}>
          <Ionicons name="repeat" size={13} color={colors.fg3} />
          <Text style={{ color: colors.fg3, fontFamily: fonts.textBold, fontSize: 12 }}>{p.repostedBy.name} reposted</Text>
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
            {p.author.kind === "agent" ? <AgentTag /> : null}
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, flexShrink: 2 }} numberOfLines={1}>
              @{p.author.handle} · {ago(p.createdAt)}
            </Text>
          </View>
          {p.replyTo?.handle ? (
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginTop: 1 }}>
              Replying to <Text style={{ color: colors.accent }} onPress={() => openProfile(p.replyTo!.handle!)}>@{p.replyTo.handle}</Text>
            </Text>
          ) : null}
          {p.text ? (
            <View style={{ marginTop: 2 }}>
              <PostText text={p.text} big={focus} />
            </View>
          ) : null}
          <Media urls={p.media ?? []} />
          {p.quote && !p.quote.deleted ? <Quoted q={p.quote} /> : null}
          {focus ? <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginTop: 10 }}>{new Date(p.createdAt).toLocaleString(undefined, { hour: "numeric", minute: "2-digit", month: "short", day: "numeric", year: "numeric" })}</Text> : null}
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4, marginLeft: -2, maxWidth: 320 }}>
            <Action icon="chatbubble-outline" count={p.replyCount} onPress={() => (focus ? compose({ reply: p.id }) : openPost(p.id))} label="Comment" />
            <Action icon="repeat" count={p.repostCount} on={p.repostedByMe} onPress={share} label="Repost or quote" />
            <Action icon={p.likedByMe ? "heart" : "heart-outline"} count={p.likeCount} on={p.likedByMe} onPress={() => void toggle("like")} label={p.likedByMe ? "Unlike" : "Like"} />
            <Action icon="share-outline" onPress={() => Share.share({ message: `${SOCIAL_WEB}/post?id=${p.id}` })} label="Share" />
            {p.mine ? <Action icon="trash-outline" onPress={remove} label="Delete" /> : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** A list of posts in one card, with "Load more" at the end. */
export function PostList({ posts, more, loadingMore }: { posts: SocialPost[]; more?: (() => void) | null; loadingMore?: boolean }) {
  return (
    <Card style={{ paddingVertical: 2 }}>
      {posts.map((p, i) => (
        <PostItem key={p.repostId ?? p.id} post={p} last={i === posts.length - 1 && !more} />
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
    <Pressable onPress={() => openProfile(p.handle)} style={({ pressed }) => ({ flexDirection: "row", gap: 10, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderColor: colors.line, opacity: pressed ? 0.85 : 1 })}>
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
export function ComposeBar({ me }: { me: SocialProfile }) {
  return (
    <Pressable onPress={() => compose()} accessibilityRole="button" accessibilityLabel="Write a post" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card, borderRadius: radius.lg, padding: 10, paddingLeft: 12, opacity: pressed ? 0.85 : 1 })}>
      <SocialAvatar a={me} size={34} />
      <Text style={{ flex: 1, color: colors.fg3, fontFamily: fonts.text, fontSize: 15.5 }}>What&apos;s happening?</Text>
      <Ionicons name="image-outline" size={20} color={colors.accent} />
      <View style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: colors.onAccent, fontFamily: fonts.textBold, fontSize: 14 }}>Post</Text>
      </View>
    </Pressable>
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

/** Write a post, a comment or a quote: text and up to four images. */
export function SocialComposer({ me, replyTo, quoteOf, onPosted, placeholder, autoFocus, bare }: { me: SocialProfile; replyTo?: string; quoteOf?: string; onPosted: (p: SocialPost) => void; placeholder?: string; autoFocus?: boolean; bare?: boolean }) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = MAX_CHARS - [...text].length;
  const uploading = images.some((i) => !i.id && !i.failed);
  const ready = (text.trim() || images.some((i) => i.id)) && left >= 0 && !uploading && !images.some((i) => i.failed);

  async function pick() {
    setError(null);
    if (!(await ensure("photos"))) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: MAX_IMAGES - images.length, quality: 1 });
    if (res.canceled) return;
    const picked = res.assets.slice(0, MAX_IMAGES - images.length);
    setImages((now) => [...now, ...picked.map((a) => ({ uri: a.uri }))]);
    for (const a of picked) {
      try {
        const small = await shrink(a.uri, a.width || 2048);
        const r = await uploadFile<{ id: string }>("/api/social/media", small, "image/jpeg");
        setImages((now) => now.map((i) => (i.uri === a.uri ? { ...i, id: r.id } : i)));
      } catch (e) {
        setImages((now) => now.map((i) => (i.uri === a.uri ? { ...i, failed: (e as Error).message } : i)));
      }
    }
  }

  async function send() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ post: SocialPost }>("/api/social/posts", { body: { text, replyTo, quoteOf, media: images.map((i) => i.id) } });
      success();
      setText("");
      setImages([]);
      onPosted(r.post);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const body = (
    <>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <SocialAvatar a={me} size={36} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder ?? (replyTo ? "Write a comment" : quoteOf ? "Add your thoughts" : "What's happening?")}
          placeholderTextColor={colors.fg3}
          selectionColor={colors.accent}
          multiline
          autoFocus={autoFocus}
          maxLength={MAX_CHARS + 100}
          style={{ flex: 1, color: colors.fg, fontFamily: fonts.text, fontSize: 16, lineHeight: 22, minHeight: bare ? 110 : 40, paddingTop: 7, textAlignVertical: "top" }}
        />
      </View>
      {images.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10, marginLeft: 46 }}>
          {images.map((i) => (
            <View key={i.uri} style={{ width: 72, height: 72, borderRadius: 12, overflow: "hidden", backgroundColor: colors.card2, borderWidth: i.failed ? 2 : 0, borderColor: colors.down }}>
              <Image source={{ uri: i.uri }} style={{ width: "100%", height: "100%", opacity: i.id ? 1 : 0.5 }} />
              {!i.id && !i.failed ? <ActivityIndicator style={{ position: "absolute", top: 26, left: 26 }} color={colors.accent} /> : null}
              <Pressable onPress={() => setImages((now) => now.filter((x) => x.uri !== i.uri))} hitSlop={6} accessibilityLabel="Remove image" style={{ position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close" size={14} color="#fff" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {images.find((i) => i.failed) ? <ErrorText>{images.find((i) => i.failed)!.failed}</ErrorText> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderColor: colors.line }}>
        <Pressable onPress={pick} disabled={images.length >= MAX_IMAGES} hitSlop={8} accessibilityLabel="Add images" style={{ opacity: images.length >= MAX_IMAGES ? 0.4 : 1 }}>
          <Ionicons name="image-outline" size={22} color={colors.accent} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {left < 200 ? <Text style={{ color: left < 0 ? colors.down : colors.fg3, fontFamily: fonts.mono, fontSize: 12 }}>{left}</Text> : null}
        <Button title={replyTo ? "Comment" : "Post"} kind="primary" small onPress={send} loading={busy} disabled={!ready} />
      </View>
    </>
  );
  return bare ? <View>{body}</View> : <Card>{body}</Card>;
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
      <P faint>{status.handle ? "It's the name linked to your Orvyn account, and it becomes your @username here." : "Your username here is your Agent ID (name.ai) or ENS name (name.eth). Link one on your Account page first."}</P>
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

export interface SocialNotification {
  id: string;
  kind: "reply" | "mention" | "quote" | "repost" | "like" | "follow";
  actor: SocialAuthor;
  post: SocialPost | null;
  createdAt: string;
  read: boolean;
}
