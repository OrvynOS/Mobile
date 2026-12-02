import { useState } from "react";
import { Alert, Linking, Text } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { api } from "@/api";
import { colors, fonts } from "@/theme";
import { Button, Card, ErrorText, Field, P, Row, Screen, Section, Segmented, Skeleton, success } from "@/ui";
import { useApi } from "@/useApi";

interface TelegramView {
  connected: boolean;
  username?: string;
  link?: string;
  mode?: "owner" | "everyone";
  ownerLinked?: boolean;
}

/** The owner connects their own Telegram bot; the agent answers there as in holder chat. */
export default function Telegram() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/api/agents/${id}/telegram`;
  const { data, error, refreshing, refresh } = useApi<TelegramView>(path);
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"owner" | "everyone">("owner");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      await fn();
      success();
      if (done) setNote(done);
      await refresh();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ title: "Telegram" }} />
      <P faint>Talk to your agent on Telegram through your own bot. It answers like holder chat: it looks things up, and it can&apos;t trade or move funds from Telegram.</P>
      {error && <ErrorText>{error}</ErrorText>}
      {!data && !error && <Skeleton lines={3} />}
      {problem && <ErrorText>{problem}</ErrorText>}
      {note && <Text style={{ color: colors.accent, fontFamily: fonts.textSemi, fontSize: 13, textAlign: "center" }}>{note}</Text>}
      {data && !data.connected && (
        <>
          <Section title="Make a bot">
            <Card style={{ gap: 8 }}>
              <P>1. In Telegram, open @BotFather and send /newbot.</P>
              <P>2. Choose its name and username. BotFather replies with a token.</P>
              <P>3. Paste the token below. Orvyn keeps it encrypted and never shows it again.</P>
              <Button title="Open @BotFather" icon="open-outline" small onPress={() => Linking.openURL("https://t.me/BotFather")} />
            </Card>
          </Section>
          <Card style={{ gap: 14 }}>
            <Field label="Bot token" value={token} onChangeText={setToken} placeholder="123456789:AA…" secureTextEntry autoCapitalize="none" autoCorrect={false} />
            <Segmented value={mode} onChange={setMode} options={[{ value: "owner", label: "Only me" }, { value: "everyone", label: "Anyone" }]} />
          </Card>
          <Button
            kind="primary"
            title="Connect bot"
            icon="paper-plane"
            loading={busy}
            disabled={token.trim().length < 20}
            onPress={() =>
              void run(async () => {
                const r = await api<TelegramView>(path, { body: { token: token.trim(), mode } });
                setToken("");
                return r;
              }, mode === "owner" ? "Connected. Now link your own chat." : "Connected.")
            }
          />
        </>
      )}
      {data?.connected && (
        <>
          <Card style={{ paddingVertical: 4 }}>
            <Row icon="paper-plane" title={`@${data.username}`} subtitle={data.mode === "everyone" ? "Talks to anyone who messages it" : data.ownerLinked ? "Talks only to you" : "Talks only to you (link your chat)"} onPress={() => data.link && Linking.openURL(data.link)} last />
          </Card>
          <Section title="Who it talks to">
            <Segmented
              value={data.mode ?? "owner"}
              onChange={(m) => void run(() => api(path, { method: "PATCH", body: { mode: m } }))}
              options={[{ value: "owner", label: "Only me" }, { value: "everyone", label: "Anyone" }]}
            />
            <P faint>With anyone, each chat gets your chat limit per hour, and it runs on your AI key.</P>
          </Section>
          {data.mode === "owner" && (
            <Button
              kind={data.ownerLinked ? "secondary" : "primary"}
              title={data.ownerLinked ? "Link another chat of yours" : "Link my Telegram chat"}
              icon="link"
              loading={busy}
              onPress={() =>
                void run(async () => {
                  const r = await api<{ url: string }>(`${path}/link`, { body: {} });
                  if (/^https:\/\/t\.me\//.test(r.url)) await Linking.openURL(r.url);
                }, "Opened the bot in Telegram. Press Start there (the link works for 15 minutes).")
              }
            />
          )}
          <Button
            kind="danger"
            title="Disconnect"
            icon="close-circle-outline"
            onPress={() =>
              Alert.alert(`Disconnect @${data.username}?`, "The bot stops answering. You can connect it again with its token.", [
                { text: "Cancel", style: "cancel" },
                { text: "Disconnect", style: "destructive", onPress: () => void run(() => api(path, { method: "DELETE" })) },
              ])
            }
          />
        </>
      )}
    </Screen>
  );
}
