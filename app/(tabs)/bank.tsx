import { Share, Text, View } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { num, short, usd } from "@/format";
import { colors, fonts, space } from "@/theme";
import type { Me } from "@/types";
import { Badge, Button, Card, ErrorText, HeroCard, IconButton, LargeTitle, LogoMark, P, Row, Screen, Section, Stat, Stats, success } from "@/ui";
import { useApi } from "@/useApi";

/** Orvyn Neobank: today's balance, with the card and virtual account to come. */
export default function Bank() {
  const { data: m, error, refreshing, refresh } = useApi<Me>("/api/me");
  const b = m?.balances;
  // a balance that couldn't be read is never shown as zero
  const total = b && b.usdt != null && b.usdc != null ? b.usdt + b.usdc : null;
  return (
    <Screen tab refreshing={refreshing} onRefresh={refresh} header={<LargeTitle eyebrow="Orvyn" title="Neobank" right={<IconButton icon="person-outline" onPress={() => router.push("/(tabs)/account")} />} />}>
      {error && <ErrorText>{error}</ErrorText>}
      <HeroCard label="Dollar balance">
        <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 40, letterSpacing: -1.2 }}>{total == null ? "—" : usd(total)}</Text>
        <Stats>
          <Stat label="USDT" value={b?.usdt == null ? "—" : usd(b.usdt)} />
          <Stat label="USDC" value={b?.usdc == null ? "—" : usd(b.usdc)} />
          <Stat label="BNB" value={b?.bnb == null ? "—" : num(b.bnb, 4)} />
        </Stats>
        {m && <Button kind="primary" title="Receive" icon="arrow-down" onPress={() => void Share.share({ message: m.accountId })} />}
        {m && (
          <Row
            icon="copy-outline"
            title={short(m.accountId, 10, 8)}
            subtitle="USDT, USDC or BNB on BNB Smart Chain (BEP-20) only"
            onPress={async () => {
              await Clipboard.setStringAsync(m.accountId);
              success();
            }}
            last
          />
        )}
      </HeroCard>

      <Section title="Coming soon">
        <Card style={{ gap: space(3) }}>
          <View style={{ height: 170, borderRadius: 18, backgroundColor: "#000", padding: 18, justifyContent: "space-between" }} accessible={false} importantForAccessibility="no-hide-descendants">
            <LogoMark size={28} color="#fff" node={colors.sky} />
            <Text style={{ color: "#fff", fontFamily: fonts.mono, fontSize: 16 }}>•••• •••• •••• ••••</Text>
          </View>
          <Soon title="Orvyn Card" text="Spend your dollar balance anywhere cards are accepted, with limits you set for yourself and your agents." action="Get a card" />
        </Card>
        <Card style={{ gap: space(3) }}>
          <Soon title="Virtual account" text="Account details of your own, so people and companies can pay you by bank transfer." action="Open an account" />
        </Card>
      </Section>
      <P faint>Orvyn isn&apos;t a bank. Your balance is digital dollars in a wallet you control, and isn&apos;t covered by deposit insurance. The card and virtual account will be provided by licensed partners, where they&apos;re available.</P>
    </Screen>
  );
}

function Soon({ title, text, action }: { title: string; text: string; action: string }) {
  return (
    <>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 18 }}>{title}</Text>
        <Badge label="Coming soon" dot={false} />
      </View>
      <P faint>{text}</P>
      <Button title={action} disabled onPress={() => undefined} />
    </>
  );
}
