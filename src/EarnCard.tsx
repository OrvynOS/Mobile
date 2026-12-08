import { Image, Linking, Text, View } from "react-native";
import { APP_URL } from "@/config";
import { usd } from "@/format";
import { Button, Card, P, Row, Skeleton } from "@/ui";
import { useApi } from "@/useApi";
import { colors, fonts } from "@/theme";
import { LogoTile } from "@/PlatformLogo";

type Protocol = "aave" | "venus" | "lista";
interface Market {
  id: string;
  protocol: Protocol;
  protocolName: string;
  name: string;
  open: boolean;
  /** a year, after the market's own fees */
  rate: number | null;
  asset: "USDT" | "USDC" | "BNB";
  /** amount: in the market's coin; value: in dollars (null if BNB's price couldn't be read) */
  position: { amount?: number; value: number | null } | null;
}
interface Earn {
  total: number | null;
  markets: Market[];
}

/** Rounded down, so it never looks like more than there is. */
const money = (n: number | null | undefined) => (n == null ? "—" : usd(Math.floor(n * 100 + 1e-6) / 100));
const amountOf = (m: Market) => {
  const n = m.position?.amount;
  if (n == null) return "—";
  return m.asset === "BNB" ? `${(Math.floor(n * 1e5) / 1e5).toString()} BNB` : `${(Math.floor(n * 100) / 100).toFixed(2)} ${m.asset}`;
};
const pct = (n: number | null) => (n == null ? "—" : `${(n * 100).toFixed(2)}%`);
const coin = (a: Market["asset"]) => (a === "BNB" ? "bnb" : a === "USDT" ? "usdt" : "usdc");

/** A lending protocol's own mark, from orvyn.cash. */
function ProtocolLogo({ id, size = 18 }: { id: Protocol; size?: number }) {
  return <Image source={{ uri: `${APP_URL}/protocols/${id}.webp` }} style={{ width: size, height: size, borderRadius: size / 4 }} accessibilityIgnoresInvertColors />;
}

/** Orvyn Earn: Aave, Venus and Lista on BNB Chain, their rates and what the person has in them.
 * Deposits and withdrawals are on the web. */
export function EarnCard() {
  const { data, error } = useApi<Earn>("/api/earn");
  // theirs, and the ones open for deposits: the full list is on the web
  const held = (m: Market) => (m.position?.amount ?? 0) > 0;
  const markets = data?.markets ?? [];
  const shown = markets.filter((m) => held(m) || m.open).sort((a, b) => Number(held(b)) - Number(held(a)) || (b.rate ?? 0) - (a.rate ?? 0)).slice(0, 6);
  const best = (a: Market["asset"]) => Math.max(0, ...markets.filter((m) => m.asset === a && m.open).map((m) => m.rate ?? 0));
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {(["aave", "venus", "lista"] as const).map((p) => (
          <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: colors.card2 }}>
            <ProtocolLogo id={p} size={16} />
            <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13 }}>{p === "aave" ? "Aave" : p === "venus" ? "Venus" : "Lista"}</Text>
          </View>
        ))}
      </View>
      {data && markets.some((m) => m.open) ? (
        <Text style={{ color: colors.fg3, fontFamily: fonts.textSemi, fontSize: 12.5 }}>
          USDT up to {pct(best("USDT"))} · USDC up to {pct(best("USDC"))} · BNB up to {pct(best("BNB"))}
        </Text>
      ) : null}
      <P faint>Lend USDT, USDC or BNB on BNB Chain through Aave, Venus or Lista, from your own wallet. You could lose money, BNB&apos;s price moves, rates change, and you may have to wait to withdraw. There&apos;s no deposit insurance.</P>
      {data ? (
        <>
          <Row icon="trending-up-outline" title="In Earn" right={<P>{money(data.total)}</P>} subtitle={data.total == null ? "Couldn't read all of your balance. Your money is still in the markets." : undefined} />
          {shown.map((m, i) => (
            <Row
              key={m.id}
              left={<LogoTile id={coin(m.asset)} />}
              title={m.name}
              subtitle={`${m.protocolName} · ${m.rate == null ? "Rate unavailable" : `${pct(m.rate)} a year`}${m.open ? "" : " · closed for deposits"}`}
              right={<P>{held(m) ? amountOf(m) : ""}</P>}
              last={i === shown.length - 1}
            />
          ))}
          {shown.length === 0 ? <P faint>Deposits aren&apos;t open right now. You can look at the markets on the web.</P> : null}
        </>
      ) : error ? (
        <P faint>Couldn&apos;t load Earn. Pull down to try again.</P>
      ) : (
        <Skeleton lines={2} />
      )}
      <Button title={`See all ${markets.length || ""} markets on the web`.replace("  ", " ")} icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/finance?tab=earn`)} />
    </Card>
  );
}
