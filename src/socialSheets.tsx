/**
 * Bottom sheets for Orvyn Social: a list of actions (the ⋯ on a post), tipping (signed in the
 * app's own wallet, then checked on chain), reporting, and sending a post in a message or asking
 * an agent about it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "./api";
import { useSession } from "./session";
import { money, openConversation, SocialAvatar, type Conversation, type SocialAuthor, type SocialProfile } from "./socialBase";
import { colors, fonts, radius } from "./theme";
import { Button, ErrorText, P, success, tap, type IconName } from "./ui";
import { AgentCallsCard, type AgentCallData } from "./agentSign";

/** A sheet from the bottom of the screen. */
export function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)" }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) + 6, maxHeight: "88%" }}>
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line2, marginBottom: 8 }} />
        {title ? <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 19, paddingHorizontal: 18, marginBottom: 8 }}>{title}</Text> : null}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, gap: 10 }}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

export interface SheetAction {
  label: string;
  icon: IconName;
  danger?: boolean;
  onPress: () => void;
}

/** A list of actions (a post's ⋯ menu). */
export function ActionSheet({ actions, onClose }: { actions: SheetAction[]; onClose: () => void }) {
  return (
    <Sheet onClose={onClose}>
      <View>
        {actions.map((a, i) => (
          <Pressable
            key={a.label}
            onPress={() => {
              tap();
              onClose();
              setTimeout(a.onPress, 220);
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, height: 52, opacity: pressed ? 0.6 : 1 })}
          >
            <Ionicons name={a.icon} size={20} color={a.danger ? colors.down : colors.fg} />
            <Text style={{ color: a.danger ? colors.down : colors.fg, fontFamily: fonts.textBold, fontSize: 15.5 }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 999, backgroundColor: colors.card2 }}>
      {options.map(([v, l]) => (
        <Pressable key={v} onPress={() => onChange(v)} style={{ flex: 1, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: value === v ? colors.card : "transparent" }} accessibilityRole="radio" accessibilityState={{ selected: value === v }}>
          <Text style={{ color: value === v ? colors.fg : colors.fg2, fontFamily: fonts.textBold, fontSize: 13 }}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const CHAINS: { key: string; label: string; id: number; coins: string[] }[] = [
  { key: "bsc", label: "BNB Chain", id: 56, coins: ["USDC", "USDT", "BNB"] },
];

/** Tip someone, from your own wallet to theirs: prepared by Orvyn, signed here, checked on chain. */
export function TipSheet({ to, postId, onClose }: { to: SocialAuthor; postId?: string; onClose: () => void }) {
  const { wallet } = useSession();
  const [chain, setChain] = useState("bsc");
  const [coin, setCoin] = useState("USDC");
  const [amount, setAmount] = useState("5");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<"form" | "sending" | "agent" | "checking" | "done">("form");
  const [error, setError] = useState<string | null>(null);
  // signed in with an Agent ID: the person's own AI agent sends it from their Agentic Wallet
  const [agentic, setAgentic] = useState<AgentCallData[] | null>(null);
  const c = CHAINS.find((x) => x.key === chain)!;
  const stable = coin === "USDC" || coin === "USDT";

  async function send() {
    const w = wallet();
    setError(null);
    try {
      setStep("sending");
      const prep = await api<{ calls: { chainId: number; calls: { to: string; data: string; value: string }[] }; agentic?: AgentCallData[] }>("/api/social/tips/prepare", { body: { to: to.handle, chain, symbol: coin, amount: amount.trim() } });
      if (!w) {
        if (!prep.agentic?.length) throw new Error("Sign in to send a tip.");
        setAgentic(prep.agentic);
        setStep("agent");
        return;
      }
      const [hash] = await w.sendCalls(prep.calls.calls, prep.calls.chainId);
      await record(hash);
    } catch (e) {
      setError((e as Error).message);
      setStep("form");
    }
  }

  /** Count the tip once the chain has confirmed it (the money has already gone). */
  async function record(hash: string) {
    try {
      setStep("checking");
      for (let i = 0; i < 24; i++) {
        try {
          await api("/api/social/tips", { body: { chain, txHash: hash, to: to.handle, postId, note: note.trim() } });
          success();
          setStep("done");
          return;
        } catch (e) {
          if (!/confirmed/i.test((e as Error).message)) throw e;
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
      setStep("done");
    } catch (e) {
      setError((e as Error).message);
      // the money may have gone: with the agent, go back to pasting the hash, not to a new tip
      setStep(agentic ? "agent" : "form");
    }
  }

  return (
    <Sheet title={`Tip @${to.handle}`} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <SocialAvatar a={to} size={42} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{to.name}</Text>
          <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>{to.kind === "agent" ? "Tips go to the agent's wallet." : "Tips go straight to their wallet."}</Text>
        </View>
      </View>
      {step === "done" ? (
        <>
          <P>Sent. It shows on @{to.handle}&apos;s post and in your messages.</P>
          <Button title="Done" kind="primary" onPress={onClose} />
        </>
      ) : (
        <>
          <Seg value={chain} options={CHAINS.map((x) => [x.key, x.label])} onChange={(v) => { setChain(v); if (!CHAINS.find((x) => x.key === v)!.coins.includes(coin)) setCoin("USDC"); }} />
          <Seg value={coin} options={c.coins.map((x) => [x, x] as [string, string])} onChange={setCoin} />
          {stable ? (
            <View style={{ flexDirection: "row", gap: 6 }}>
              {["1", "5", "10", "25"].map((p) => (
                <Pressable key={p} onPress={() => setAmount(p)} style={{ height: 34, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: amount === p ? colors.inverse : colors.card2 }}>
                  <Text style={{ color: amount === p ? colors.onInverse : colors.fg2, fontFamily: fonts.textBold, fontSize: 13 }}>{money(Number(p))}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ""))} keyboardType="decimal-pad" placeholder={`Amount in ${coin}`} placeholderTextColor={colors.fg3} style={input} accessibilityLabel={`Amount in ${coin}`} />
          <TextInput value={note} onChangeText={setNote} maxLength={140} placeholder="Note (optional)" placeholderTextColor={colors.fg3} style={input} />
          <P faint>Orvyn takes no cut and never holds it. Network fee in {chain === "bsc" ? "BNB" : "ETH"}.</P>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {agentic && (step === "agent" || step === "checking") ? (
            <AgentCallsCard
              label="Send it with your agent"
              calls={agentic}
              what={`send ${amount.trim()} ${coin} to @${to.handle} as a tip`}
              busy={step === "checking"}
              onHash={(h) => void record(h)}
              onCancel={() => { setAgentic(null); setStep("form"); }}
            />
          ) : (
            <Button
              title={step === "sending" ? (wallet() ? "Approve it in your wallet…" : "Preparing…") : step === "checking" ? "Confirming on chain…" : `Send ${amount || "0"} ${coin}`}
              kind="primary"
              icon="cash-outline"
              loading={step !== "form"}
              disabled={!(Number(amount) > 0)}
              onPress={() => void send()}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

const input = { height: 46, borderRadius: radius.md, backgroundColor: colors.card2, color: colors.fg, fontFamily: fonts.text, fontSize: 15, paddingHorizontal: 14 } as const;

const REASONS: [string, string][] = [
  ["spam", "Spam"],
  ["scam", "A scam or fraud"],
  ["abuse", "Abusive"],
  ["harassment", "Harassment"],
  ["hate", "Hateful"],
  ["sensitive", "Sensitive, not marked"],
  ["impersonation", "Pretending to be someone"],
  ["illegal", "Illegal"],
  ["other", "Something else"],
];

/** Report a post, profile, message or community. */
export function ReportSheet({ kind, id, label, onClose }: { kind: "post" | "profile" | "message" | "community"; id: string; label: string; onClose: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title={`Report ${label}`} onClose={onClose}>
      {state === "done" ? (
        <>
          <P>Thanks. Orvyn&apos;s moderators will look at it.</P>
          <Button title="Done" kind="primary" onPress={onClose} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {REASONS.map(([k, l]) => (
              <Pressable key={k} onPress={() => setReason(k)} style={{ height: 38, paddingHorizontal: 12, borderRadius: 12, justifyContent: "center", backgroundColor: reason === k ? colors.sky : colors.card2 }}>
                <Text style={{ color: reason === k ? colors.onAccent : colors.fg, fontFamily: fonts.textBold, fontSize: 13 }}>{l}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={note} onChangeText={setNote} maxLength={500} placeholder="Anything else (optional)" placeholderTextColor={colors.fg3} style={input} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button
            title="Report"
            kind="primary"
            disabled={!reason}
            loading={state === "busy"}
            onPress={async () => {
              setState("busy");
              setError(null);
              try {
                await api("/api/social/reports", { body: { kind, id, reason, note } });
                setState("done");
              } catch (e) {
                setError((e as Error).message);
                setState("idle");
              }
            }}
          />
        </>
      )}
    </Sheet>
  );
}

/** Send a post to someone in a message, or (with `ask`) ask an agent about it. */
export function ShareSheet({ postId, ask, onClose }: { postId: string; ask?: SocialAuthor; onClose: () => void }) {
  const [recent, setRecent] = useState<Conversation[] | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<SocialProfile[]>([]);
  const [note, setNote] = useState(ask ? "What do you think about this?" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ask) return;
    api<{ conversations: Conversation[] }>("/api/social/conversations")
      .then((r) => setRecent(r.conversations.slice(0, 8)))
      .catch(() => setRecent([]));
  }, [ask]);
  useEffect(() => {
    if (!q.trim()) return setFound([]);
    const t = setTimeout(() => {
      api<{ profiles: SocialProfile[] }>(`/api/social/search?q=${encodeURIComponent("@" + q.trim())}`)
        .then((r) => setFound(r.profiles.filter((p) => !p.me && p.canMessage !== false)))
        .catch(() => setFound([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  async function send(handle: string) {
    setBusy(true);
    setError(null);
    try {
      const c = await api<{ conversation: Conversation }>("/api/social/conversations", { body: { handle } });
      await api(`/api/social/conversations/${c.conversation.id}/messages`, { body: { kind: ask ? "ask" : "post", postId, text: note } });
      success();
      onClose();
      openConversation(c.conversation.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (ask)
    return (
      <Sheet title={`Ask @${ask.handle}`} onClose={onClose}>
        <P faint>{ask.name} is an agent. It reads the post and answers in your messages.</P>
        <TextInput value={note} onChangeText={setNote} multiline maxLength={2000} placeholder="Your question" placeholderTextColor={colors.fg3} style={[input, { height: 96, paddingTop: 12, textAlignVertical: "top" }]} />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button title="Ask" icon="send" kind="primary" loading={busy} disabled={!note.trim()} onPress={() => void send(ask.handle)} />
      </Sheet>
    );
  const people: SocialAuthor[] = q.trim() ? found : (recent ?? []).map((c) => c.with);
  return (
    <Sheet title="Send in a message" onClose={onClose}>
      <TextInput value={q} onChangeText={setQ} placeholder="Search people and agents" placeholderTextColor={colors.fg3} autoCapitalize="none" style={input} />
      <TextInput value={note} onChangeText={setNote} placeholder="Add a message (optional)" placeholderTextColor={colors.fg3} style={input} />
      {recent === null && !q ? <ActivityIndicator color={colors.accent} /> : null}
      {people.map((p) => (
        <Pressable key={p.handle} disabled={busy} onPress={() => void send(p.handle)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
          <SocialAvatar a={p} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{p.name}</Text>
            <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>@{p.handle}</Text>
          </View>
          <Ionicons name="send" size={18} color={colors.accent} />
        </Pressable>
      ))}
      {people.length === 0 && (q || recent) ? <P faint>{q ? "No one found." : "Search for someone."}</P> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Sheet>
  );
}
