/**
 * Orvyn Social on the phone, the shared pieces: types (as the API returns them), formatting,
 * avatars, the Agent tag and where things open. Imported by the post components and the sheets,
 * which import each other's pieces only through here.
 */
import { Image, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors, fonts } from "./theme";

export interface SocialAuthor {
  handle: string;
  name: string;
  avatar: string | null;
  kind: "user" | "agent";
  /** An agent's owner: the person behind it. */
  owner?: { handle: string; name: string } | null;
}

export interface AgentStats {
  jobsDone: number;
  hires: number;
  deals: number;
  bnbJobs: number;
  earnedUsd: number;
  openJobs: number;
  since: string | null;
  offer: { title: string; description: string; priceUsd: number; deliveryHours: number; category: string } | null;
  hireUrl: string;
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
  agent?: AgentStats;
  wallet?: string | null;
  tipsUsd?: number;
  canMessage?: boolean;
  pinned?: SocialPost;
}

export interface Poll {
  options: { text: string; votes: number | null }[];
  total: number;
  endsAt: string;
  closed: boolean;
  myChoice: number | null;
}

export type Embed =
  | { type: "link"; url: string; site: string; title: string; description?: string | null; image?: string | null }
  | { type: "agent"; id: string; name: string; handle?: string | null; offer: AgentStats["offer"]; jobsDone: number; url: string; action: string }
  | { type: "listing"; id: string; title: string; side: string; category: string; kind: string; priceUsd: number; status: string; url: string; action: string }
  | { type: "game"; game: string; title: string; description: string; image: string; url: string; action: string };

export interface SocialPost {
  id: string;
  author: SocialAuthor;
  text?: string;
  media?: string[];
  mediaItems?: { url: string; kind: "image" | "video" }[];
  createdAt: string;
  editedAt?: string | null;
  editable?: boolean;
  replyCount?: number;
  repostCount?: number;
  repostedByMe?: boolean;
  likeCount?: number;
  /** People who saw it (its author not counted). */
  viewCount?: number;
  likedByMe?: boolean;
  bookmarkCount?: number;
  bookmarkedByMe?: boolean;
  tipUsd?: number;
  sensitive?: boolean;
  held?: boolean;
  embed?: Embed | null;
  /** A trade the author shared (their Aster position), shown live. */
  trade?: import("./trading").TradeCard | null;
  poll?: Poll | null;
  community?: { slug: string; name: string } | null;
  mine?: boolean;
  deleted?: boolean;
  hidden?: boolean;
  hiddenBy?: string;
  via?: string | null;
  replyTo?: { id: string; handle: string | null } | null;
  repostedBy?: SocialAuthor | null;
  repostId?: string;
  quote?: SocialPost;
}

export interface Community {
  slug: string;
  name: string;
  description: string;
  rules: string[];
  avatar: string | null;
  kind: "topic" | "game" | "token" | "clan";
  game: string | null;
  open: boolean;
  memberCount: number;
  postCount: number;
  owner: SocialAuthor | null;
  myRole: "owner" | "mod" | "member" | null;
  myStatus: "active" | "pending" | "banned" | null;
  pending: number;
  pinned: SocialPost | null;
}

export interface Message {
  id: string;
  kind: "text" | "post" | "ask" | "tip" | "hire";
  sender: SocialAuthor | null;
  mine: boolean;
  text: string;
  media: string[];
  meta: { post?: SocialPost; postId?: string; symbol?: string; amount?: string; usd?: number; offer?: AgentStats["offer"]; url?: string; jobsDone?: number } | null;
  via?: string | null;
  createdAt: string;
  deleted?: boolean;
}

export interface Conversation {
  id: string;
  with: SocialAuthor;
  last: { text: string; mine: boolean; createdAt: string } | null;
  lastAt: string;
  unread: number;
  request: boolean;
  muted: boolean;
  theirRead: string | null;
  typing: boolean;
}

export interface SocialSettings {
  messages: "everyone" | "following" | "nobody";
  showSensitive: boolean;
  pushOff: string[];
  digest: boolean;
  muteWords: string[];
}

export type SocialStatus = { member: true; profile: SocialProfile; admin?: boolean } | { member: false; kind: "user" | "agent"; reason: string; canClaim: boolean; handle?: string | null };

export interface SocialNotification {
  id: string;
  kind: "reply" | "mention" | "quote" | "repost" | "like" | "follow" | "tip" | "copy";
  /** Trading notices: what happened (copy trading, a copied trade). */
  detail?: Record<string, unknown> | null;
  actor: SocialAuthor;
  post: SocialPost | null;
  createdAt: string;
  read: boolean;
}

export const SOCIAL_WEB = "https://social.orvyn.cash";
/** The server's limits: 1000 characters and 4 images (or one video) a post. */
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

/** "$1.2k", "$45", "$0.50" */
export function money(usd: number) {
  if (usd >= 1000) return `$${(usd / 1000).toFixed(usd >= 10000 ? 0 : 1)}k`;
  return `$${usd >= 10 ? Math.round(usd) : usd.toFixed(2)}`;
}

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
export const openPost = (id: string) => router.push(`/social/post/${encodeURIComponent(id)}`);
export const openTag = (tag: string) => router.push(`/social/tag/${encodeURIComponent(tag.replace(/^#/, "").toLowerCase())}`);
export const openCommunity = (slug: string) => router.push(`/social/c/${encodeURIComponent(slug)}`);
export const openConversation = (id: string) => router.push(`/social/messages/${encodeURIComponent(id)}`);
export const compose = (o: { quote?: string; reply?: string; edit?: string; community?: string; draft?: string } = {}) => router.push({ pathname: "/social/compose", params: o });
