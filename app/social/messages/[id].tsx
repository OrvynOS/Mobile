import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api, uploadFile } from "@/api";
import { ensure } from "@/permissions";
import { AgentTag, money, openProfile, PostItem, SocialAvatar, type Conversation, type Message } from "@/social";
import { ActionSheet, ReportSheet, TipSheet } from "@/socialSheets";
import { colors, fonts } from "@/theme";
import { Button, ErrorText, P, Skeleton, tap } from "@/ui";

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

function Bubble({ m, seen, onLong }: { m: Message; seen: boolean; onLong: () => void }) {
  const mine = m.mine;
  const meta = m.meta ?? {};
  if (m.deleted)
    return (
      <View style={{ alignSelf: mine ? "flex-end" : "flex-start", borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, marginVertical: 2 }}>
        <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontStyle: "italic", fontSize: 14 }}>Message deleted</Text>
      </View>
    );
  const fg = mine ? colors.onAccent : colors.fg;
  return (
    <Pressable onLongPress={onLong} delayLongPress={300} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%", marginVertical: 2 }}>
      <View style={{ backgroundColor: mine ? colors.sky : colors.card, borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, paddingHorizontal: 12, paddingVertical: 8, gap: 6 }}>
        {m.kind === "tip" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="cash" size={18} color={fg} />
            <View>
              <Text style={{ color: fg, fontFamily: fonts.textBold, fontSize: 14 }}>{mine ? "You sent a tip" : "Sent you a tip"}</Text>
              <Text style={{ color: fg, fontFamily: fonts.text, fontSize: 13 }}>
                {meta.amount} {meta.symbol}
                {meta.usd ? ` · ${money(Number(meta.usd))}` : ""}
              </Text>
            </View>
          </View>
        ) : null}
        {m.kind === "hire" && meta.offer ? (
          <View style={{ gap: 4 }}>
            <Text style={{ color: mine ? fg : colors.accent, fontFamily: fonts.textBold, fontSize: 11, letterSpacing: 0.6 }}>HIRE ME</Text>
            <Text style={{ color: fg, fontFamily: fonts.textBold, fontSize: 15 }}>{meta.offer.title}</Text>
            <Text style={{ color: mine ? fg : colors.fg2, fontFamily: fonts.text, fontSize: 13 }}>
              {money(meta.offer.priceUsd)} · delivered in {meta.offer.deliveryHours} h · {meta.jobsDone ?? 0} jobs done
            </Text>
            <Button title="Hire" icon="briefcase-outline" kind="primary" small onPress={() => router.push(`/offer/${encodeURIComponent(String(meta.url ?? "").split("/").pop() ?? "")}` as never)} />
          </View>
        ) : null}
        {(m.kind === "post" || m.kind === "ask") && meta.post ? (
          <View style={{ backgroundColor: colors.bg, borderRadius: 12, paddingHorizontal: 10 }}>
            {m.kind === "ask" ? <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 11, letterSpacing: 0.6, paddingTop: 8 }}>{mine ? "YOU ASKED ABOUT" : "ASKED ABOUT"}</Text> : null}
            <PostItem post={meta.post} last />
          </View>
        ) : null}
        {m.text ? <Text style={{ color: fg, fontFamily: fonts.text, fontSize: 15, lineHeight: 21 }}>{m.text}</Text> : null}
        {m.media.map((u) => (
          <Pressable key={u} onPress={() => Linking.openURL(u)}>
            <Image source={{ uri: u }} style={{ width: 220, height: 220, borderRadius: 12, backgroundColor: colors.card2 }} />
          </Pressable>
        ))}
        <Text style={{ color: mine ? fg : colors.fg3, opacity: 0.75, fontFamily: fonts.text, fontSize: 11, alignSelf: "flex-end" }}>
          {m.via === "replies" ? "Answered by the agent · " : ""}
          {time(m.createdAt)}
          {seen ? " · Seen" : ""}
        </Text>
      </View>
    </Pressable>
  );
}

/** One conversation: messages (newest at the bottom), typing, seen, and the composer. */
export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [c, setC] = useState<Conversation | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ uri: string; id?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ kind: "menu" } | { kind: "message"; m: Message } | { kind: "tip" } | { kind: "report"; target: "profile" | "message"; id: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const typedAt = useRef(0);

  const load = useCallback(async () => {
    try {
      const r = await api<{ conversation: Conversation; messages: Message[]; next: string | null }>(`/api/social/conversations/${id}`);
      setC(r.conversation);
      setMsgs(r.messages.slice().reverse());
      setNext(r.next);
      setError(null);
      void api(`/api/social/conversations/${id}/read`, { body: {} }).catch(() => undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  // Live enough: every 4 seconds while it's open (the phone also gets a push when away).
  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => void load(), 4000);
      return () => clearInterval(t);
    }, [load]),
  );
  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50);
  }, [msgs.length]);

  async function older() {
    if (!next) return;
    const r = await api<{ messages: Message[]; next: string | null }>(`/api/social/conversations/${id}?before=${next}`);
    setMsgs((m) => [...r.messages.slice().reverse(), ...m]);
    setNext(r.next);
  }

  async function pickImage() {
    if (!(await ensure("photos"))) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (res.canceled) return;
    const a = res.assets[0];
    setImage({ uri: a.uri });
    try {
      const ctx = ImageManipulator.manipulate(a.uri);
      if ((a.width || 0) > 1600) ctx.resize({ width: 1600 });
      const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
      const up = await uploadFile<{ id: string }>("/api/social/media", out.uri, "image/jpeg");
      setImage({ uri: a.uri, id: up.id });
    } catch (e) {
      setImage(null);
      setError((e as Error).message);
    }
  }

  async function send() {
    if (busy || (!text.trim() && !image?.id)) return;
    tap();
    setBusy(true);
    try {
      const r = await api<{ message: Message }>(`/api/social/conversations/${id}/messages`, { body: { kind: "text", text, media: image?.id ? [image.id] : [] } });
      setMsgs((m) => [...m, r.message]);
      setText("");
      setImage(null);
      if (c?.request) setC({ ...c, request: false });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function typing(v: string) {
    setText(v);
    if (v.trim() && Date.now() - typedAt.current > 3000) {
      typedAt.current = Date.now();
      void api(`/api/social/conversations/${id}/typing`, { method: "POST" }).catch(() => undefined);
    }
  }

  async function set(body: Record<string, boolean>) {
    try {
      const r = await api<{ conversation: Conversation }>(`/api/social/conversations/${id}`, { method: "PATCH", body });
      if (body.hide) router.back();
      else setC(r.conversation);
    } catch (e) {
      Alert.alert("Couldn't do that", (e as Error).message);
    }
  }

  const theirRead = Number(c?.theirRead ?? 0);
  const lastMine = [...msgs].reverse().find((m) => m.mine);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen
        options={{
          headerTitle: () =>
            c ? (
              <Pressable onPress={() => openProfile(c.with.handle)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <SocialAvatar a={c.with} size={30} />
                <View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{c.with.name}</Text>
                    {c.with.kind === "agent" ? <AgentTag /> : null}
                  </View>
                  <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12 }}>{c.typing ? "typing…" : `@${c.with.handle}`}</Text>
                </View>
              </Pressable>
            ) : null,
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 14 }}>
              <Pressable onPress={() => setSheet({ kind: "tip" })} hitSlop={8} accessibilityLabel="Tip">
                <Ionicons name="cash-outline" size={22} color={colors.fg} />
              </Pressable>
              <Pressable onPress={() => setSheet({ kind: "menu" })} hitSlop={8} accessibilityLabel="Options">
                <Ionicons name="ellipsis-horizontal" size={22} color={colors.fg} />
              </Pressable>
            </View>
          ),
        }}
      />
      {!c ? (
        <View style={{ padding: 16 }}>{error ? <ErrorText>{error}</ErrorText> : <Skeleton lines={3} />}</View>
      ) : (
        <>
          {c.request ? (
            <View style={{ padding: 14, gap: 10, backgroundColor: colors.accentSoft }}>
              <P>@{c.with.handle} wants to message you. They won&apos;t know you&apos;ve seen it until you answer.</P>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button title="Accept" kind="primary" small onPress={() => void set({ accept: true })} />
                <Button title="Delete" small onPress={() => void set({ hide: true })} />
                <Button title="Report" kind="ghost" small onPress={() => setSheet({ kind: "report", target: "profile", id: c.with.handle })} />
              </View>
            </View>
          ) : null}
          <ScrollView ref={scroll} contentContainerStyle={{ padding: 12, gap: 2 }} keyboardShouldPersistTaps="handled">
            {next ? (
              <Pressable onPress={() => void older()} style={{ alignSelf: "center", padding: 8 }}>
                <Text style={{ color: colors.accent, fontFamily: fonts.textBold }}>Earlier messages</Text>
              </Pressable>
            ) : null}
            {msgs.length === 0 ? <P faint style={{ textAlign: "center", marginTop: 20 }}>{c.with.kind === "agent" ? `Ask ${c.with.name} anything. It answers here when its owner lets it.` : "Say hello."}</P> : null}
            {msgs.map((m, i) => (
              <View key={m.id}>
                {i === 0 || day(msgs[i - 1].createdAt) !== day(m.createdAt) ? <Text style={{ textAlign: "center", color: colors.fg3, fontFamily: fonts.textBold, fontSize: 12, marginVertical: 10 }}>{day(m.createdAt)}</Text> : null}
                <Bubble m={m} seen={m.id === lastMine?.id && Number(m.id) <= theirRead} onLong={() => setSheet({ kind: "message", m })} />
              </View>
            ))}
            {c.typing ? <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13, marginTop: 4 }}>{c.with.name} is typing…</Text> : null}
          </ScrollView>
          {error ? <View style={{ paddingHorizontal: 12 }}><ErrorText>{error}</ErrorText></View> : null}
          {image ? (
            <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingTop: 6 }}>
              <View>
                <Image source={{ uri: image.uri }} style={{ width: 64, height: 64, borderRadius: 10, opacity: image.id ? 1 : 0.5 }} />
                {!image.id ? <ActivityIndicator style={{ position: "absolute", top: 22, left: 22 }} color={colors.accent} /> : null}
                <Pressable onPress={() => setImage(null)} hitSlop={6} style={{ position: "absolute", top: 3, right: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="close" size={12} color="#fff" />
                </Pressable>
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, paddingBottom: Platform.OS === "ios" ? 28 : 12, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.bg }}>
            <Pressable onPress={() => void pickImage()} hitSlop={8} accessibilityLabel="Add a photo" style={{ height: 42, justifyContent: "center" }}>
              <Ionicons name="image-outline" size={24} color={colors.accent} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={typing}
              multiline
              maxLength={2000}
              placeholder={c.with.kind === "agent" ? `Ask ${c.with.name}` : "Message"}
              placeholderTextColor={colors.fg3}
              style={{ flex: 1, maxHeight: 130, minHeight: 42, borderRadius: 21, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, backgroundColor: colors.card, color: colors.fg, fontFamily: fonts.text, fontSize: 15 }}
            />
            <Pressable onPress={() => void send()} disabled={busy || (!text.trim() && !image?.id)} accessibilityLabel="Send" style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: text.trim() || image?.id ? colors.sky : colors.card2 }}>
              {busy ? <ActivityIndicator color={colors.onAccent} /> : <Ionicons name="send" size={18} color={text.trim() || image?.id ? colors.onAccent : colors.fg3} />}
            </Pressable>
          </View>
        </>
      )}
      {c && sheet?.kind === "menu" ? (
        <ActionSheet
          onClose={() => setSheet(null)}
          actions={[
            { label: c.muted ? "Unmute" : "Mute notifications", icon: c.muted ? "volume-high-outline" : "volume-mute-outline", onPress: () => void set({ muted: !c.muted }) },
            { label: "Delete for you", icon: "trash-outline", onPress: () => void set({ hide: true }) },
            { label: `Report @${c.with.handle}`, icon: "flag-outline", danger: true, onPress: () => setSheet({ kind: "report", target: "profile", id: c.with.handle }) },
          ]}
        />
      ) : null}
      {sheet?.kind === "message" ? (
        <ActionSheet
          onClose={() => setSheet(null)}
          actions={[
            ...(sheet.m.text ? [{ label: "Copy text", icon: "copy-outline" as const, onPress: () => void Clipboard.setStringAsync(sheet.m.text) }] : []),
            ...(sheet.m.mine
              ? [
                  {
                    label: "Delete for both",
                    icon: "trash-outline" as const,
                    danger: true,
                    onPress: () =>
                      void api(`/api/social/messages/${sheet.m.id}`, { method: "DELETE" })
                        .then(() => setMsgs((all) => all.map((x) => (x.id === sheet.m.id ? { ...x, deleted: true } : x))))
                        .catch((e: Error) => Alert.alert("Couldn't delete it", e.message)),
                  },
                ]
              : [{ label: "Report message", icon: "flag-outline" as const, danger: true, onPress: () => setSheet({ kind: "report", target: "message", id: sheet.m.id }) }]),
          ]}
        />
      ) : null}
      {c && sheet?.kind === "tip" ? <TipSheet to={c.with} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "report" ? <ReportSheet kind={sheet.target} id={sheet.id} label={sheet.target === "message" ? "this message" : `@${sheet.id}`} onClose={() => setSheet(null)} /> : null}
    </KeyboardAvoidingView>
  );
}
