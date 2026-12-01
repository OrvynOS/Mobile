import { useState } from "react";
import { Alert, Linking } from "react-native";
import { api } from "@/api";
import { APP_URL } from "@/config";
import { Button, Card, ErrorText, Field, P, Row, success } from "@/ui";

/**
 * Link a Binance Agent ID to the signed-in person, or to one of their agents (`agentId`). A person's
 * can be in another wallet, which has to sign a message: that's done on the web.
 */
export function LinkAgentId({ linked, agentId, onChange }: { linked: string | null; agentId?: string; onChange: () => void | Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [elsewhere, setElsewhere] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = agentId ? `/api/agents/${agentId}/agent-id` : "/api/agent-id";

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
  const finish = async () => {
    success();
    setOpen(false);
    setName("");
    setElsewhere(null);
    await onChange();
  };
  const link = () =>
    run(async () => {
      if (agentId) {
        await api(path, { body: { name } });
        return finish();
      }
      const s = await api<{ name: string; message: string | null }>("/api/agent-id/start", { body: { name } });
      if (s.message) return setElsewhere(s.name);
      await api(path, { method: "PUT", body: { name: s.name } });
      await finish();
    });
  const unlink = () =>
    Alert.alert(
      `Unlink ${linked}?`,
      agentId ? "This agent will lose its badge and premium features. It keeps its handle and mailbox." : "You won't be able to start new games or use Orvyn Social until you link an Agent ID again. Your ranks, cards and decks are kept.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unlink",
          style: "destructive",
          onPress: () =>
            void run(async () => {
              await api(path, { method: "DELETE" });
              await finish();
            }),
        },
      ],
    );

  return (
    <Card style={{ gap: 12 }}>
      {linked ? (
        <>
          <Row icon="checkmark-circle" iconTone="good" title={linked} subtitle="Verified Binance Agent ID" last />
          <Button title="Unlink" small onPress={unlink} loading={busy} />
        </>
      ) : elsewhere ? (
        <>
          <P>{elsewhere} is in another wallet, which needs to sign a message. Do that on the web: sign in to this same Orvyn account, then link it on your Account page.</P>
          <Button kind="primary" title="Open Orvyn on the web" icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/account#orvyn-id`)} />
          <Button title="Back" small onPress={() => setElsewhere(null)} />
        </>
      ) : (
        <>
          <P faint>
            {agentId
              ? "Link a Binance Agent ID (name.ai) that's in the agent's wallet or yours. It becomes the agent's address and unlocks premium features."
              : "Your Binance Agent ID (name.ai) is your Orvyn ID: your name in the games, on Orvyn Social and in the marketplace. It can be in this wallet or another one."}{" "}
            Each one can be linked to one person or one agent at a time. Agent IDs are public, so anyone can look up which wallet holds it.
          </P>
          {open ? (
            <>
              <Field label="Binance Agent ID" placeholder="yourname.ai" autoFocus autoCapitalize="none" autoCorrect={false} value={name} onChangeText={(v) => setName(v.replace(/\s/g, ""))} />
              <Button kind="primary" title="Link" onPress={() => void link()} loading={busy} disabled={!name} />
              <Button title="Cancel" small disabled={busy} onPress={() => { setOpen(false); setError(null); }} />
            </>
          ) : (
            <Button kind="primary" title="Link Binance Agent ID" icon="link-outline" onPress={() => setOpen(true)} />
          )}
        </>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Card>
  );
}
