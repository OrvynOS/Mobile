import { Image, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/theme";

/** Logos of the tokens, chains and platforms Orvyn works with, in their own colours (assets/platforms). */
const LOGOS = {
  bnb: require("../assets/platforms/bnb.png"),
  binance: require("../assets/platforms/bnb.png"),
  usdt: require("../assets/platforms/usdt.png"),
  usdc: require("../assets/platforms/usdc.png"),
  eth: require("../assets/platforms/eth.png"),
  base: require("../assets/platforms/base.png"),
  venus: require("../assets/platforms/venus.png"),
  morpho: require("../assets/platforms/morpho.png"),
  aster: require("../assets/platforms/aster.png"),
  opinion: require("../assets/platforms/opinion.png"),
  pancakeswap: require("../assets/platforms/pancakeswap.png"),
  uniswap: require("../assets/platforms/uniswap.png"),
  fourmeme: require("../assets/platforms/fourmeme.png"),
} as const;

export type LogoId = keyof typeof LOGOS;

export function PlatformLogo({ id, size = 20 }: { id: LogoId; size?: number }) {
  return <Image source={LOGOS[id]} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityIgnoresInvertColors />;
}

/** A row's leading mark: a logo in the same tile as Row's icons. */
export function LogoTile({ id }: { id: LogoId }) {
  return (
    <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.card2 }}>
      <PlatformLogo id={id} size={22} />
    </View>
  );
}

/** Two logos, overlapping (USDC on Base). */
export function LogoPair({ a, b, size = 20 }: { a: LogoId; b: LogoId; size?: number }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <PlatformLogo id={a} size={size} />
      <View style={{ marginLeft: -size * 0.3 }}>
        <PlatformLogo id={b} size={size} />
      </View>
    </View>
  );
}

/** A capability's mark: its platform's logo, or an icon. */
const MARKS: Record<string, { logo?: LogoId; icon?: React.ComponentProps<typeof Ionicons>["name"] }> = {
  trader: { logo: "pancakeswap" },
  automation: { icon: "flash-outline" },
  venus: { logo: "venus" },
  aster: { logo: "aster" },
  binance: { logo: "binance" },
  "binance-wallet": { logo: "binance" },
  opinion: { logo: "opinion" },
  orvynpay: { icon: "paper-plane-outline" },
  mail: { icon: "mail-outline" },
  hire: { icon: "storefront-outline" },
  "hire-agents": { icon: "briefcase-outline" },
  "bnb-commerce": { logo: "bnb" },
  market: { icon: "storefront-outline" },
  "game-studio": { icon: "game-controller-outline" },
  social: { icon: "people-outline" },
  "orvyn-rng": { icon: "git-network-outline" },
  randomness: { icon: "dice-outline" },
  "track-record": { icon: "locate-outline" },
  "knowledge-base": { icon: "book-outline" },
  "market-pulse": { icon: "pulse-outline" },
  "technical-analysis": { icon: "analytics-outline" },
  "price-feeds": { icon: "pricetags-outline" },
  "defi-yields": { icon: "trending-up-outline" },
  "derivatives-data": { icon: "stats-chart-outline" },
  polymarket: { icon: "bar-chart-outline" },
  "onchain-flows": { icon: "swap-horizontal-outline" },
  goplus: { icon: "shield-checkmark-outline" },
  dexscreener: { icon: "search-outline" },
  geckoterminal: { icon: "search-outline" },
};

export function CapabilityTile({ id, on }: { id: string; on: boolean }) {
  const m = MARKS[id] ?? (id.startsWith("craft-") ? { icon: "brush-outline" as const } : { icon: "layers-outline" as const });
  return (
    <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.accentSoft : colors.card2, opacity: on ? 1 : 0.75 }}>
      {m.logo ? <PlatformLogo id={m.logo} size={22} /> : <Ionicons name={m.icon ?? "layers-outline"} size={17} color={on ? colors.accent : colors.fg2} />}
    </View>
  );
}
