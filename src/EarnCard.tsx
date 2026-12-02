import { Linking, Text, View } from "react-native";
import { APP_URL } from "@/config";
import { usd } from "@/format";
import { Button, Card, P, Row, Skeleton } from "@/ui";
import { useApi } from "@/useApi";
import { colors, fonts } from "@/theme";
import { LogoPair, LogoTile, PlatformLogo } from "@/PlatformLogo";

interface Earn {
  total: number | null;
  vaults: { id: string; name: string; open: boolean; rate30d: number | null; position: { value: number } | null; chain?: string; chainKey?: "base" | "ethereum" }[];
}

/** Rounded down, so it never looks like more than there is. */
const money = (n: number | null | undefined) => (n == null ? "—" : usd(Math.floor(n * 100 + 1e-6) / 100));

/** Orvyn Earn: the vaults, their rates and what the person has in them. Deposits and withdrawals are on the web. */
export function EarnCard() {
  const { data, error } = useApi<Earn>("/api/earn");
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <LogoPair a="base" b="eth" size={26} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: colors.card2 }}>
          <PlatformLogo id="morpho" size={16} />
          <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 13 }}>Morpho</Text>
        </View>
      </View>
      <P faint>Lend USDC on Base or Ethereum through Morpho vaults. You could lose money, rates change, and you may have to wait to withdraw. There&apos;s no deposit insurance.</P>
      {data ? (
        <>
          <Row icon="trending-up-outline" title="In Earn" right={<P>{money(data.total)}</P>} subtitle={data.total == null ? "Couldn't read all of your balance. Your money is still in the vaults." : undefined} />
          {data.vaults.map((v, i) => (
            <Row
              key={v.id}
              left={<LogoTile id={v.chainKey === "ethereum" ? "eth" : "base"} />}
              title={`${v.name} · ${v.chain ?? "Base"}`}
              subtitle={`${v.rate30d == null ? "Rate unavailable" : `${(v.rate30d * 100).toFixed(2)}% a year over the past 30 days, after the vault's fees`}. ${v.open ? "Open" : "Closed"} for deposits.`}
              right={<P>{money(v.position?.value)}</P>}
              last={i === data.vaults.length - 1}
            />
          ))}
        </>
      ) : error ? (
        <P faint>Couldn&apos;t load Earn. Pull down to try again.</P>
      ) : (
        <Skeleton lines={2} />
      )}
      <Button title="Open Earn on the web" icon="open-outline" onPress={() => void Linking.openURL(`${APP_URL}/earn`)} />
    </Card>
  );
}
