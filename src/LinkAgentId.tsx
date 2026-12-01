import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Text } from "react-native";
import { api } from "@/api";
import { APP_URL } from "@/config";
import { colors, fonts } from "@/theme";
import { Button, Card, ErrorText, P, Row, success } from "@/ui";

interface Signin {
  status: "none" | "pending" | "linked" | "failed";
  url?: string;
  pairingCode?: string | null;
  error?: string | null;
}

/**
 * Link a Binance Agent ID to the signed-in person, or to one of their agents (`agentId`). A person
 * can link an ENS name instead, on the web, where its owner's wallet can sign. An Agent ID is in
 * their Agentic Wallet, so they sign in to that in the Binance App, which Binance's link opens.
 * Orvyn reads the Agent ID and signs out.
 */
export function LinkAgentId({ linked, agentId, onChange }: { linked: string | null; agentId?: string; onChange: () => void | Promise<void> }) {
  const path = agentId ? `/api/agents/${agentId}/agent-id` : "/api/agent-id";
  const [signin, setSignin] = useState<Signin | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  const follow = useCallback(async (s: Signin) => {
    setError(s.status === "failed" ? (s.error ?? "That didn't work. Start again.") : null);
    setSignin(s.status === "pending" ? s : null);
    if (s.status === "linked") {
      success();
      await changed.current();
    }
  }, []);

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
  const start = () => run(async () => follow(await api<Signin>(`${path}/signin`, { method: "POST" })));
  const cancel = () =>
    run(async () => {
      await api(`${path}/signin`, { method: "DELETE" });
      setSignin(null);
    });
  const unlink = () =>
    Alert.alert(
      `Unlink ${linked}?`,
      agentId
        ? "This agent will lose its badge and premium features. It keeps its name, email address and mail. If you link this Agent ID to another of your agents, this one gets a new name and email address, but keeps its mail."
        : "You won't be able to start new games or use Orvyn Social until you link an Agent ID or ENS name again. Your ranks, cards and decks are kept.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unlink",
          style: "destructive",
          onPress: () =>
            void run(async () => {
              await api(path, { method: "DELETE" });
              await changed.current();
            }),
        },
      ],
    );

  // A sign-in that's still waiting is picked up again when they come back.
  const isLinked = linked !== null;
  useEffect(() => {
    if (isLinked) return;
    let gone = false;
    api<Signin>(`${path}/signin`)
      .then((s) => !gone && s.status === "pending" && setSignin(s))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [path, isLinked]);

  const waiting = signin !== null;
  useEffect(() => {
    if (!waiting) return;
    let gone = false;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      // a failed check only means trying again
      const s = await api<Signin>(`${path}/signin`).catch(() => null);
      checking = false;
      if (!gone && s && s.status !== "pending") {
        gone = true;
        void follow(s);
      }
    };
    const timer = setInterval(() => void check(), 2500);
    // back from the Binance App
    const sub = AppState.addEventListener("change", (s) => s === "active" && void check());
    return () => {
      gone = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [waiting, path, follow]);

  return (
    <Card style={{ gap: 12 }}>
      {linked ? (
        <>
          <Row icon="checkmark-circle" iconTone="good" title={linked} subtitle={linked.endsWith(".eth") ? "Verified ENS name" : "Verified Binance Agent ID"} last />
          <Button title="Unlink" small onPress={unlink} loading={busy} />
        </>
      ) : signin?.url ? (
        <>
          <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 20 }}>Sign in to Agentic Wallet</Text>
          <P>Open the Binance App and check that it shows this pairing code, then confirm:</P>
          <Text accessibilityLabel={`Pairing code ${signin.pairingCode ?? "not available"}`} style={{ color: colors.fg, fontFamily: fonts.mono, fontSize: 28, letterSpacing: 5, textAlign: "center" }}>
            {signin.pairingCode ?? "······"}
          </Text>
          <Button kind="primary" title="Open the Binance App" icon="open-outline" onPress={() => void Linking.openURL(signin.url!).catch(() => setError("Couldn't open the Binance App. Check that it's installed."))} />
          <P faint>
            Come back here when you&apos;ve confirmed. Orvyn reads your Agent ID and wallet address, then signs out, so linking doesn&apos;t need Secure Auto Sign. If another agent uses this wallet, check that it&apos;s still signed in afterwards. Is the Binance App on another phone? Link your Agent ID on the web, where you can scan a QR code.
          </P>
          <Button title="Cancel" small onPress={() => void cancel()} loading={busy} />
        </>
      ) : (
        <>
          <P faint>
            {agentId
              ? "Link a Binance Agent ID (name.ai) by signing in to the Agentic Wallet that holds it. It becomes the agent's address and unlocks premium features. If another of your agents still has this name, unlink it there first. It then gets a new name and email address."
              : "Your Orvyn ID is your Binance Agent ID (name.ai) or ENS name (name.eth): your name in the games, on Orvyn Social and in the marketplace."}{" "}
            {agentId ? "Each one can be linked to one person or one agent at a time." : "You can use one at a time."} They&apos;re public, so anyone can look up which wallet holds them.
          </P>
          <Button kind="primary" title="Link Binance Agent ID" icon="link-outline" onPress={() => void start()} loading={busy} />
          {!agentId && <Button title="Link an ENS name on the web" icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/account#orvyn-id`)} />}
        </>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Card>
  );
}
