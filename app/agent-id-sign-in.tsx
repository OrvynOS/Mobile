import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { Share, Text, View } from "react-native";
import { api } from "@/api";
import { useSession } from "@/session";
import { colors, fonts, space } from "@/theme";
import { Button, Card, ErrorText, Field, P, Screen, success } from "@/ui";

interface Start {
  agentId: string;
  message: string;
  agenticWallet: { preview: string; execute: string };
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
 * Sign in to Orvyn with a Binance Agent ID: the Agentic Wallet that holds it signs one EIP-712
 * message, through the person's own AI agent. No QR code or pairing code.
 */
export default function AgentIdSignIn() {
  const { signedInWithAgentId } = useSession();
  const [name, setName] = useState("");
  const [step, setStep] = useState<Start | null>(null);
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  const start = () =>
    run(async () => {
      const typed = name.trim().toLowerCase();
      setStep(await api<Start>("/api/auth/agent-id/start", { body: { agentId: typed.endsWith(".ai") ? typed : `${typed}.ai` } }));
    });
  const finish = () =>
    run(async () => {
      const sig = readSignature(pasted);
      if (!sig || !step) throw new Error("Paste the signature your agent gave you (or its whole answer).");
      const r = await api<{ accountId: string; token: string }>("/api/auth/agent-id", { body: { agentId: step.agentId, message: step.message, signature: sig.signature, signatureRecovery: sig.recovery } });
      await signedInWithAgentId(r.accountId, r.token);
      success();
      router.replace("/");
    });

  const request = step
    ? `Sign this message with my Binance Agentic Wallet to sign in to Orvyn. It's an EIP-712 signature, not a transaction: nothing moves. Show me what it signs first, then run:\n\n${step.agenticWallet.preview}\n\nthen ${step.agenticWallet.execute}\n\nand give me data.signature and data.signatureRecovery.`
    : "";

  return (
    <Screen>
      <View style={{ gap: space(3), padding: space(4) }}>
        <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 26 }}>Sign in with your Binance Agent ID</Text>
        <Card style={{ gap: 12 }}>
          {!step ? (
            <>
              <Field label="Agent ID" placeholder="yourname.ai" autoFocus autoCapitalize="none" autoCorrect={false} value={name} onChangeText={(v) => setName(v.replace(/\s/g, ""))} onSubmitEditing={() => void start()} />
              <Button kind="primary" title="Continue" onPress={() => void start()} loading={busy} disabled={!name} />
            </>
          ) : (
            <>
              <P>1. In the Binance App, turn on Developer Mode for your Agentic Wallet (Agentic Wallet, then Settings).</P>
              <P>2. Send this request to your AI agent that has the Binance Agentic Wallet skill.</P>
              <Button kind="primary" title="Share the request" icon="share-outline" onPress={() => void Share.share({ message: request }).catch(() => undefined)} />
              <Button title="Copy the request" icon="copy-outline" small onPress={() => void Clipboard.setStringAsync(request).then(() => success())} />
              <P>3. Paste the signature it gives you.</P>
              <Field label="Signature" placeholder="Signature, or your agent's whole answer" autoCapitalize="none" autoCorrect={false} value={pasted} onChangeText={setPasted} multiline />
              <Button kind="primary" title="Sign in" onPress={() => void finish()} loading={busy} disabled={!pasted.trim()} />
            </>
          )}
          <P faint>Free, and nothing moves. Orvyn never asks for a QR code, a pairing code or your Binance sign-in.</P>
          {error && <ErrorText>{error}</ErrorText>}
        </Card>
      </View>
    </Screen>
  );
}
