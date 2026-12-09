import { useState, useEffect } from "react";
import { Pressable, Share, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { api } from "@/api";
import { BankPreview } from "@/BankPreview";
import { EarnCard } from "@/EarnCard";
import { num, short, usd } from "@/format";
import { useSession } from "@/session";
import { Sheet } from "@/socialSheets";
import { colors, fonts, radius } from "@/theme";
import type { Me } from "@/types";
import { Button, Card, ErrorText, HeroCard, IconButton, LargeTitle, P, Screen, Section, Segmented, success, type IconName } from "@/ui";
import { useApi } from "@/useApi";
import { PlatformLogo, type LogoId } from "@/PlatformLogo";
import { TradingPanel } from "@/trading";
import { AgentCallsCard, type AgentCallData } from "@/agentSign";

type Chain = NonNullable<Me["balances"]>["chains"][number];
const COIN_LOGOS: Record<string, LogoId> = { BNB: "bnb", ETH: "eth", USDT: "usdt", USDC: "usdc" };
const coinLogo = (symbol: string): LogoId | undefined => COIN_LOGOS[symbol.toUpperCase()];
const amount = (symbol: string, v: number | null) => (v == null ? "—" : symbol.startsWith("USD") ? usd(v) : num(v, 5));

function Action({ icon, label, onPress, primary }: { icon: IconName; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 6, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", backgroundColor: primary ? colors.sky : colors.card2 }}>
        <Ionicons name={icon} size={22} color={primary ? colors.onAccent : colors.fg} />
      </View>
      <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/** Receive: the address (the same on every network) and what may be sent to it. */
function Receive({ me, onClose }: { me: Me; onClose: () => void }) {
  return (
    <Sheet title="Receive" onClose={onClose}>
      <Pressable
        onPress={async () => {
          await Clipboard.setStringAsync(me.accountId);
          success();
        }}
        style={{ padding: 14, borderRadius: radius.md, backgroundColor: colors.card2, gap: 4 }}
      >
        <Text style={{ color: colors.fg, fontFamily: fonts.mono, fontSize: 14 }} selectable>
          {me.accountId}
        </Text>
        <Text style={{ color: colors.accent, fontFamily: fonts.textBold, fontSize: 13 }}>Tap to copy</Text>
      </Pressable>
      <P faint>It&apos;s the same address on all three networks. Send only these coins, on these networks:</P>
      {(me.balances?.chains ?? []).map((c) => (
        <View key={c.key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 14, width: 96 }}>{c.label}</Text>
          <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 14 }}>{c.coins.map((x) => x.symbol).join(", ")}</Text>
        </View>
      ))}
      <P faint>On BNB Chain, choose BNB Smart Chain (BEP-20).</P>
      <Button title="Share address" icon="share-outline" kind="primary" onPress={() => void Share.share({ message: me.accountId })} />
    </Sheet>
  );
}

const field = { height: 46, borderRadius: radius.md, backgroundColor: colors.card2, color: colors.fg, fontFamily: fonts.text, fontSize: 15, paddingHorizontal: 14 } as const;

/** Send a coin from your own wallet: fill it in, check it, approve it in the wallet. */
function Send({ chains, onClose, onSent }: { chains: Chain[]; onClose: () => void; onSent: () => void }) {
  const { wallet } = useSession();
  const [key, setKey] = useState(chains.find((c) => c.coins.some((x) => x.symbol.startsWith("USD") && (x.amount ?? 0) > 0))?.key ?? chains[0].key);
  const chain = chains.find((c) => c.key === key) ?? chains[0];
  const [symbol, setSymbol] = useState("USDC");
  const coin = chain.coins.find((c) => c.symbol === symbol) ?? chain.coins[0];
  const [value, setValue] = useState("");
  const [to, setTo] = useState("");
  const [review, setReview] = useState<{ chainId: number; calls: { to: string; data: string; value: string }[]; agentic?: AgentCallData[] } | null>(null);
  // signed in with an Agent ID (everyone is): their own AI agent sends it from their Agentic Wallet
  const viaAgent = !wallet() && !!review?.agentic?.length;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const over = coin.amount != null && Number(value) > coin.amount;

  async function check() {
    setBusy(true);
    setError(null);
    try {
      setReview(await api("/api/money/send", { body: { chain: chain.key, symbol: coin.symbol, amount: value.trim(), to: to.trim() } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    const w = wallet();
    if (!w || !review) return setError("Sign in with your Orvyn wallet first.");
    setBusy(true);
    setError(null);
    try {
      await w.sendCalls(review.calls, review.chainId);
      success();
      setDone(`Sent ${value.trim()} ${coin.symbol} on ${chain.label}.`);
      onSent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Send" onClose={onClose}>
      {done ? (
        <>
          <P>{done}</P>
          <Button title="Done" kind="primary" onPress={onClose} />
        </>
      ) : review ? (
        <>
          <Card style={{ gap: 8, backgroundColor: colors.card2 }}>
            <P>
              {value.trim()} {coin.symbol} on {chain.label}
            </P>
            <Text style={{ color: colors.fg2, fontFamily: fonts.mono, fontSize: 13 }}>{to.trim()}</Text>
          </Card>
          <P faint>Check the address and that the recipient can receive on {chain.label}. This can&apos;t be undone.</P>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {viaAgent ? (
            <AgentCallsCard
              label="Send it with your agent"
              calls={review.agentic!}
              what={`send ${value.trim()} ${coin.symbol} to ${to.trim()}`}
              onHash={() => { success(); setDone(`Sent ${value.trim()} ${coin.symbol} on ${chain.label}.`); onSent(); }}
              onCancel={() => setReview(null)}
            />
          ) : (
            <>
              <Button title={busy ? "Approve it in your wallet…" : "Send"} kind="primary" loading={busy} onPress={() => void send()} />
              <Button title="Back" onPress={() => setReview(null)} />
            </>
          )}
        </>
      ) : (
        <>
          <Segmented value={chain.key} onChange={setKey} options={chains.map((c) => ({ value: c.key, label: c.label.replace(" Chain", "") }))} />
          <Segmented value={coin.symbol} onChange={setSymbol} options={chain.coins.map((c) => ({ value: c.symbol, label: c.symbol }))} />
          <TextInput value={value} onChangeText={(v) => setValue(v.replace(/[^\d.]/g, ""))} keyboardType="decimal-pad" placeholder={`Amount (you have ${amount(coin.symbol, coin.amount)})`} placeholderTextColor={colors.fg3} style={field} />
          <TextInput value={to} onChangeText={setTo} autoCapitalize="none" autoCorrect={false} placeholder="To: 0x…" placeholderTextColor={colors.fg3} style={[field, { fontFamily: fonts.mono, fontSize: 14 }]} />
          <P faint>The network fee is paid in {chain.coins[0].symbol}.</P>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title={over ? `You have ${amount(coin.symbol, coin.amount)}` : "Review"} kind="primary" loading={busy} disabled={over || !(Number(value) > 0) || !to.trim()} onPress={() => void check()} />
        </>
      )}
    </Sheet>
  );
}

/** Orvyn Finance: Wallet (balance, receive, send, your money on every network), Earn, and the
 * card and multi-currency account to come. */
export default function Bank() {
  const { data: m, error, refreshing, refresh } = useApi<Me>("/api/me");
  const { tab: linked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<"wallet" | "earn" | "trading" | "card">(linked === "trading" ? "trading" : "wallet");
  useEffect(() => {
    if (linked === "trading") setTab("trading");
  }, [linked]);
  const [sheet, setSheet] = useState<"receive" | "send" | null>(null);
  const [earnKey, setEarnKey] = useState(0);
  const b = m?.balances;
  const held = (b?.chains ?? []).flatMap((c) => c.coins.map((x) => ({ chain: c, coin: x })));

  return (
    <Screen
      tab
      refreshing={refreshing}
      onRefresh={() => {
        setEarnKey((k) => k + 1);
        void refresh();
      }}
      header={<LargeTitle eyebrow="Orvyn" title="Finance" right={<IconButton icon="person-outline" onPress={() => router.push("/(tabs)/account")} />} />}
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "wallet", label: "Wallet" },
          { value: "earn", label: "Earn" },
          { value: "trading", label: "Trading" },
          { value: "card", label: "Card" },
        ]}
      />
      {error && <ErrorText>{error}</ErrorText>}

      {tab === "wallet" ? (
        <>
          <HeroCard label="Dollar balance">
            <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 42, letterSpacing: -1.2 }}>{b?.dollars == null ? "—" : usd(b.dollars)}</Text>
            {/* a balance that couldn't be read is never shown as zero */}
            {b?.unread.length ? <P faint>{b.dollars == null ? "Couldn't read your balance." : `Not counting ${b.unread.join(" or ")}, which couldn't be read.`} Pull down to try again.</P> : <P faint>USDC and USDT on every network you use.</P>}
            {m ? (
              <View style={{ flexDirection: "row", marginTop: 8 }}>
                <Action icon="arrow-down" label="Receive" primary onPress={() => setSheet("receive")} />
                <Action icon="paper-plane-outline" label="Send" onPress={() => setSheet("send")} />
                <Action icon="trending-up" label="Earn" onPress={() => setTab("earn")} />
                <Action icon="storefront-outline" label="Spend" onPress={() => router.push("/(tabs)/hire")} />
              </View>
            ) : null}
          </HeroCard>

          {m ? (
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(m.accountId);
                success();
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: colors.card }}
            >
              <Ionicons name="wallet-outline" size={18} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.fg, fontFamily: fonts.mono, fontSize: 14 }}>{short(m.accountId, 10, 8)}</Text>
                <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>Your address, the same on every network</Text>
              </View>
              <Ionicons name="copy-outline" size={18} color={colors.fg3} />
            </Pressable>
          ) : null}

          {held.length ? (
            <Section title="Your money">
              <Card style={{ paddingVertical: 2 }}>
                {held.map(({ chain, coin }, i) => (
                  <View key={`${chain.key}-${coin.symbol}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, opacity: coin.amount ? 1 : 0.6 }}>
                    {coinLogo(coin.symbol) ? <PlatformLogo id={coinLogo(coin.symbol)!} size={26} /> : <View style={{ width: 26 }} />}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15 }}>{coin.symbol}</Text>
                      <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 12.5 }}>{chain.label}</Text>
                    </View>
                    <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15, fontVariant: ["tabular-nums"] }}>{amount(coin.symbol, coin.amount)}</Text>
                  </View>
                ))}
              </Card>
            </Section>
          ) : null}
          <P faint>Orvyn isn&apos;t a bank. Your balance is digital dollars in a wallet you control, and isn&apos;t covered by deposit insurance.</P>
        </>
      ) : null}

      {tab === "earn" ? (
        <>
          {/* loaded again with the rest of the page */}
          <EarnCard key={earnKey} />
          <P faint>Earn lends your money through Aave, Venus and Lista on BNB Chain. Returns change and aren&apos;t guaranteed.</P>
        </>
      ) : null}

      {tab === "trading" ? <TradingPanel /> : null}

      {tab === "card" ? (
        <>
          <BankPreview />
          <P faint>The card, multi-currency account and stocks will be provided by licensed partners, where they&apos;re available. Crypto and stocks can lose value.</P>
        </>
      ) : null}

      {m && sheet === "receive" ? <Receive me={m} onClose={() => setSheet(null)} /> : null}
      {m && b && sheet === "send" ? <Send chains={b.chains} onClose={() => setSheet(null)} onSent={() => void refresh()} /> : null}
    </Screen>
  );
}
