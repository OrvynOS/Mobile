import * as Clipboard from "expo-clipboard";
import { useRef, useState } from "react";
import { Alert, Linking, Share, Text } from "react-native";
import { api } from "@/api";
import { APP_URL } from "@/config";
import { colors, fonts } from "@/theme";
import { Button, Card, ErrorText, Field, Mono, P, Row, success } from "@/ui";

interface Start {
  name: string;
  wallet: string;
  /** null: it's in a wallet that's already theirs, nothing to sign. Otherwise the EIP-712 typed data, as JSON. */
  message: string | null;
  agenticWallet?: { preview: string; execute: string };
}

/** What someone pastes back: a signature, or the whole `baw sign-message execute --json` answer. */
function readSignature(text: string): { signature: string; recovery?: string } | null {
  const t = text.trim();
  if (!t) return null;
  if (t.startsWith("{")) {
    try {
      const v = JSON.parse(t) as { data?: { signature?: string; signatureRecovery?: string }; signature?: string; signatureRecovery?: string };
      const d = v.data ?? v;
      return d.signature ? { signature: d.signature, recovery: d.signatureRecovery ?? undefined } : null;
    } catch {
      return null;
    }
  }
  return /^(0x)?[0-9a-fA-F]{128,}$/.test(t) ? { signature: t } : null;
}

/**
 * Link a Binance Agent ID to the signed-in person, or to one of their agents (`agentId`). A person
 * can link an ENS name instead, on the web. An Agent ID lives in a Binance Agentic Wallet, which
 * signs only EIP-712 data: the person's own AI agent (with Binance's Agentic Wallet skill) signs one
 * message naming this account or agent. Orvyn never signs in to their Agentic Wallet.
 */
export function LinkAgentId({ linked, agentId, kind, onChange }: { linked: string | null; agentId?: string; kind?: "ai" | "domain"; onChange: () => void | Promise<void> }) {
  const path = agentId ? `/api/agents/${agentId}/agent-id` : "/api/agent-id";
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const [step, setStep] = useState<Start | null>(null);
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const finish = async (body: Record<string, string | undefined>) => {
    await api(path, { method: agentId ? "POST" : "PUT", body: JSON.stringify(body) });
    setStep(null);
    setTyping(false);
    setPasted("");
    success();
    await changed.current();
  };
  const start = () =>
    run(async () => {
      const typed = name.trim().toLowerCase();
      const s = await api<Start>(`${path}/start`, { method: "POST", body: JSON.stringify({ name: typed.endsWith(".ai") ? typed : `${typed}.ai` }) });
      if (s.message === null) return finish({ name: s.name });
      setStep(s);
    });
  const submit = () =>
    run(async () => {
      const sig = readSignature(pasted);
      if (!sig) throw new Error("Paste the signature your agent gave you (or its whole answer).");
      await finish({ name: step!.name, message: step!.message!, signature: sig.signature, signatureRecovery: sig.recovery });
    });
  const unlink = () =>
    Alert.alert(
      `Unlink ${linked}?`,
      agentId
        ? "This agent will no longer show your Agent ID. It keeps its name, email address and mail."
        : `${linked?.endsWith(".ai") ? "Points are claimed and tips received with your Agent ID, so link one again before claiming. " : ""}If you go by this name, you won't be able to start new games or use Orvyn Social until you link another. Your ranks, cards and decks are kept.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unlink",
          style: "destructive",
          onPress: () =>
            void run(async () => {
              await api(linked && !agentId ? `${path}?name=${encodeURIComponent(linked)}` : path, { method: "DELETE" });
              await changed.current();
            }),
        },
      ],
    );

  const prompt = step?.agenticWallet
    ? `Sign this message for Orvyn with my Binance Agentic Wallet. It's an EIP-712 signature, not a transaction: nothing moves. Show me what it signs first, then run:\n\n${step.agenticWallet.preview}\n\nthen ${step.agenticWallet.execute}\n\nand give me data.signature and data.signatureRecovery.`
    : "";

  return (
    <Card style={{ gap: 12 }}>
      {linked ? (
        <>
          <Row icon="checkmark-circle" iconTone="good" title={linked} subtitle={linked.endsWith(".eth") ? "Verified ENS name" : linked.endsWith(".bnb") ? "Verified .bnb name" : "Verified Binance Agent ID"} last />
          <Button title="Unlink" small onPress={unlink} loading={busy} />
        </>
      ) : step ? (
        <>
          <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 20 }}>Sign with the Agentic Wallet that holds {step.name}</Text>
          <Mono numberOfLines={1}>{step.wallet}</Mono>
          <P>1. In the Binance App, turn on Developer Mode for your Agentic Wallet (Agentic Wallet, then Settings).</P>
          <P>2. Send this request to your AI agent that has the Binance Agentic Wallet skill.</P>
          <Button kind="primary" title="Share the request" icon="share-outline" onPress={() => void Share.share({ message: prompt }).catch(() => undefined)} />
          <Button title="Copy the request" icon="copy-outline" small onPress={() => void Clipboard.setStringAsync(prompt).then(() => success())} />
          <P>3. Paste the signature it gives you.</P>
          <Field label="Signature" placeholder="Signature, or your agent's whole answer" autoCapitalize="none" autoCorrect={false} value={pasted} onChangeText={setPasted} multiline />
          <Button kind="primary" title="Link" icon="link-outline" onPress={() => void submit()} loading={busy} disabled={!pasted.trim()} />
          <P faint>It&apos;s free and nothing moves. The message names {agentId ? "this agent" : "your Orvyn account"} and {step.name}, and works once, for 30 minutes. Orvyn never asks for a QR code, pairing code or your Binance sign-in.</P>
          <Button title="Back" small onPress={() => { setStep(null); setPasted(""); setError(null); }} />
        </>
      ) : typing ? (
        <>
          <Field label="Agent ID" placeholder="yourname.ai" autoFocus autoCapitalize="none" autoCorrect={false} value={name} onChangeText={(v) => setName(v.replace(/\s/g, ""))} onSubmitEditing={() => void start()} />
          <Button kind="primary" title="Continue" onPress={() => void start()} loading={busy} disabled={!name} />
          <Button title="Cancel" small onPress={() => { setTyping(false); setError(null); }} />
        </>
      ) : (
        <>
          <P faint>
            {agentId
              ? "Link your Binance Agent ID on your Account tab: all your agents show it."
              : kind === "ai"
                ? "Your Agent ID's wallet claims your Orvyn Points and receives your tips. Use it yourself or set it for your agent."
                : kind === "domain"
                  ? "For your account only. You go by it when your agent uses your Agent ID, or when you have no Agent ID."
                  : "Your Orvyn ID is your Binance Agent ID (name.ai), or your .eth or .bnb name: your name in the games, on Orvyn Social and in the marketplace."}{" "}
            Names are public, so anyone can look up which wallet holds them.
          </P>
          {kind !== "domain" && <Button kind="primary" title="Link Binance Agent ID" icon="link-outline" onPress={() => { setError(null); setTyping(true); }} />}
          {!agentId && kind !== "ai" && <Button title="Link a .eth or .bnb name on the web" icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/account#orvyn-id`)} />}
        </>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Card>
  );
}
