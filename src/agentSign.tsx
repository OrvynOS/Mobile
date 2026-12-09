import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Share } from "react-native";
import { readSignature } from "./LinkAgentId";
import { Button, Card, Field, P, success } from "./ui";

/** `baw` commands for the Agentic Wallet that holds the person's Agent ID, as Orvyn builds them. */
export interface AgentSignData {
  preview: string;
  execute: string;
}
export interface AgentCallData {
  what?: string;
  agenticWallet: { preview: string; execute: string };
}

function Request({ text }: { text: string }) {
  return (
    <>
      <P>1. In the Binance App, turn on Developer Mode for your Agentic Wallet (Agentic Wallet, then Settings).</P>
      <P>2. Send this request to your AI agent that has the Binance Agentic Wallet skill.</P>
      <Button kind="primary" title="Share the request" icon="share-outline" onPress={() => void Share.share({ message: text }).catch(() => undefined)} />
      <Button title="Copy the request" icon="copy-outline" small onPress={() => void Clipboard.setStringAsync(text).then(() => success())} />
    </>
  );
}

/**
 * A signature from the person's Agentic Wallet, through their own AI agent: they send it the
 * request, it signs, they paste its answer. Orvyn never signs for them.
 */
export function AgentSignCard({ label, ask, what, busy, onSigned, onCancel }: { label: string; ask: AgentSignData; what: string; busy: boolean; onSigned: (signature: string, recovery?: string) => void; onCancel: () => void }) {
  const [pasted, setPasted] = useState("");
  const sig = readSignature(pasted);
  const text = `Sign this with my Binance Agentic Wallet to ${what}. It's an EIP-712 signature, not a transaction: nothing moves now. Show me what it signs first, then run:\n\n${ask.preview}\n\nthen ${ask.execute}\n\nand give me data.signature and data.signatureRecovery.`;
  return (
    <Card label={label} style={{ gap: 12 }}>
      <Request text={text} />
      <P>3. Paste the signature it gives you.</P>
      <Field label="Signature" placeholder="Signature, or your agent's whole answer" autoCapitalize="none" autoCorrect={false} value={pasted} onChangeText={setPasted} multiline />
      <Button kind="primary" title="Done" loading={busy} disabled={!sig} onPress={() => sig && onSigned(sig.signature, sig.recovery)} />
      <Button title="Cancel" small onPress={onCancel} />
    </Card>
  );
}

/**
 * Transactions for the Agentic Wallet, in order, as one request. With `onHash`, the person pastes the
 * transaction hash back (to be checked on chain); otherwise they just come back when it's done.
 */
export function AgentCallsCard({ label, calls, what, busy, onDone, onHash, onCancel }: { label: string; calls: AgentCallData[]; what: string; busy?: boolean; onDone?: () => void; onHash?: (hash: string) => void; onCancel: () => void }) {
  const [hash, setHash] = useState("");
  const steps = calls.map((c, i) => `${i + 1}. ${c.what ?? "Call"}: ${c.agenticWallet.preview}\n   then ${c.agenticWallet.execute}`).join("\n\n");
  const text = `With my Binance Agentic Wallet, ${what} on BNB Chain. ${calls.length > 1 ? `It's ${calls.length} transactions, in this order; wait for each to confirm before the next.` : "It's one transaction."} Only gas is paid in BNB. Show me each preview first, then run:\n\n${steps}\n\nand give me the transaction hash${calls.length > 1 ? "es" : ""}.`;
  const ok = /^0x[0-9a-fA-F]{64}$/.test(hash.trim());
  return (
    <Card label={label} style={{ gap: 12 }}>
      <Request text={text} />
      {onHash ? (
        <>
          <P>3. Paste the transaction hash it gives you.</P>
          <Field label="Transaction hash" placeholder="0x…" autoCapitalize="none" autoCorrect={false} value={hash} onChangeText={(v) => setHash(v.trim())} />
          <Button kind="primary" title="Done" loading={busy} disabled={!ok} onPress={() => onHash(hash.trim())} />
        </>
      ) : (
        <>
          <P>3. When your agent says it&apos;s done, come back here.</P>
          <Button kind="primary" title="Done" onPress={() => onDone?.()} />
        </>
      )}
      <Button title="Cancel" small onPress={onCancel} />
    </Card>
  );
}
