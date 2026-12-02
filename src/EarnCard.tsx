import { Linking, Text, View } from "react-native";
import { APP_URL } from "@/config";
import { usd } from "@/format";
import { Button, Card, P, Row, Skeleton } from "@/ui";
import { useApi } from "@/useApi";
import { colors, fonts } from "@/theme";
import { LogoPair, LogoTile, PlatformLogo } from "@/PlatformLogo";

interface Vault {
  id: string;
  name: string;
  open: boolean;
  rate30d: number | null;
  /** amount: in the vault's asset; value: in dollars (null if ETH's price couldn't be read). */
  position: { amount?: number; value: number | null } | null;
  asset?: "USDC" | "ETH";
  chain?: string;
  chainKey?: "base" | "ethereum";
}
interface Earn {
  total: number | null;
  vaults: Vault[];
}

/** Rounded down, so it never looks like more than there is. */
const money = (n: number | null | undefined) => (n == null ? "—" : usd(Math.floor(n * 100 + 1e-6) / 100));
const amountOf = (v: Vault) => {
  const n = v.position?.amount ?? v.position?.value;
  if (n == null) return "—";
  return v.asset === "ETH" ? `${(Math.floor(n * 1e5) / 1e5).toString()} ETH` : money(n);
};
const pct = (n: number | null) => (n == null ? "—" : `${(n * 100).toFixed(2)}%`);

/** Orvyn Earn: the vaults, their rates and what the person has in them. Deposits and withdrawals are on the web. */
export function EarnCard() {
  const { data, error } = useApi<Earn>("/api/earn");
  // Theirs, and the ones open for deposits: the full list is on the web.
  const held = (v: Vault) => (v.position?.amount ?? v.position?.value ?? 0) > 0;
  const shown = (data?.vaults ?? []).filter((v) => held(v) || v.open).sort((a, b) => Number(held(b)) - Number(held(a)) || (b.rate30d ?? 0) - (a.rate30d ?? 0));
  const best = (a: "USDC" | "ETH") => Math.max(0, ...(data?.vaults ?? []).filter((v) => (v.asset ?? "USDC") === a && v.open).map((v) => v.rate30d ?? 0));
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <LogoPair a="usdc" b="eth" size={26} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: colors.card2 }}>
          <PlatformLogo id="morpho" size={16} />
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13 }}>Morpho</Text>
        </View>
        {data && data.vaults.some((v) => v.open) ? (
          <Text style={{ color: colors.fg3, fontFamily: fonts.textSemi, fontSize: 12.5, flexShrink: 1 }} numberOfLines={1}>
            USDC up to {pct(best("USDC"))} · ETH up to {pct(best("ETH"))}
          </Text>
        ) : null}
      </View>
      <P faint>Lend USDC or ETH on Base or Ethereum through Morpho vaults. You could lose money, ETH&apos;s price moves, rates change, and you may have to wait to withdraw. There&apos;s no deposit insurance.</P>
      {data ? (
        <>
          <Row icon="trending-up-outline" title="In Earn" right={<P>{money(data.total)}</P>} subtitle={data.total == null ? "Couldn't read all of your balance. Your money is still in the vaults." : undefined} />
          {shown.map((v, i) => (
            <Row
              key={v.id}
              left={<LogoTile id={v.asset === "ETH" ? "eth" : "usdc"} />}
              title={`${v.name} · ${v.chain ?? "Base"}`}
              subtitle={`${v.rate30d == null ? "Rate unavailable" : `${pct(v.rate30d)} a year, past 30 days`}${v.open ? "" : " · closed for deposits"}`}
              right={<P>{held(v) ? amountOf(v) : ""}</P>}
              last={i === shown.length - 1}
            />
          ))}
          {shown.length === 0 ? <P faint>Deposits aren&apos;t open yet. You can look at the vaults on the web.</P> : null}
        </>
      ) : error ? (
        <P faint>Couldn&apos;t load Earn. Pull down to try again.</P>
      ) : (
        <Skeleton lines={2} />
      )}
      <Button title={`See all ${data?.vaults.length ?? ""} vaults on the web`.replace("  ", " ")} icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/finance?tab=earn`)} />
    </Card>
  );
}
