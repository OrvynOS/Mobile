import { useState } from "react";
import { Linking, Share, Text } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { BankPreview } from "@/BankPreview";
import { EarnCard } from "@/EarnCard";
import { APP_URL } from "@/config";
import { num, short, usd } from "@/format";
import { colors, fonts } from "@/theme";
import type { Me } from "@/types";
import { Button, Card, ErrorText, HeroCard, IconButton, LargeTitle, P, Row, Screen, Section, Stat, Stats, success } from "@/ui";
import { useApi } from "@/useApi";
import { PlatformLogo, type LogoId } from "@/PlatformLogo";

const COIN_LOGOS: Record<string, LogoId> = { BNB: "bnb", ETH: "eth", USDT: "usdt", USDC: "usdc" };
const coinLogo = (symbol: string): LogoId | undefined => COIN_LOGOS[symbol.toUpperCase()];

/** Orvyn Finance: money on every network, with the card and multi-currency account to come. */
export default function Bank() {
  const { data: m, error, refreshing, refresh } = useApi<Me>("/api/me");
  const [earnKey, setEarnKey] = useState(0);
  const b = m?.balances;
  return (
    <Screen tab refreshing={refreshing} onRefresh={() => {
        setEarnKey((k) => k + 1);
        void refresh();
      }} header={<LargeTitle eyebrow="Orvyn" title="Finance" right={<IconButton icon="person-outline" onPress={() => router.push("/(tabs)/account")} />} />}>
      {error && <ErrorText>{error}</ErrorText>}
      <HeroCard label="Dollar balance">
        <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 40, letterSpacing: -1.2 }}>{b?.dollars == null ? "—" : usd(b.dollars)}</Text>
        {/* a balance that couldn't be read is never shown as zero */}
        {!!b?.unread.length && <P faint>{b.dollars == null ? "Couldn't read your balance." : `Not counting ${b.unread.join(" or ")}, which couldn't be read.`} Pull down to try again.</P>}
        {m && <Button title="Send on the web" icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/finance`)} />}
        {m && <Button kind="primary" title="Receive" icon="arrow-down" onPress={() => void Share.share({ message: m.accountId })} />}
        {m && (
          <Row
            icon="copy-outline"
            title={short(m.accountId, 10, 8)}
            subtitle={`Same address on every network. Only: ${(b?.chains ?? []).map((c) => `${c.label} (${c.coins.map((x) => x.symbol).join(", ")})`).join("; ")}`}
            onPress={async () => {
              await Clipboard.setStringAsync(m.accountId);
              success();
            }}
            last
          />
        )}
      </HeroCard>

      {b?.chains.map((c) => (
        <Section key={c.key} title={c.label}>
          <Card>
            <Stats>
              {c.coins.map((x) => (
                <Stat key={x.symbol} label={x.symbol} logo={coinLogo(x.symbol) ? <PlatformLogo id={coinLogo(x.symbol)!} size={16} /> : undefined} value={x.amount == null ? "—" : x.symbol.startsWith("USD") ? usd(x.amount) : num(x.amount, 5)} />
              ))}
            </Stats>
          </Card>
        </Section>
      ))}

      <Section title="Earn">
        {/* loaded again with the rest of the page */}
        <EarnCard key={earnKey} />
      </Section>

      <BankPreview />
      <P faint>Orvyn isn&apos;t a bank. Your balance is digital dollars in a wallet you control, and isn&apos;t covered by deposit insurance. The card, multi-currency account and stocks will be provided by licensed partners, where they&apos;re available. Crypto and stocks can lose value.</P>
    </Screen>
  );
}
