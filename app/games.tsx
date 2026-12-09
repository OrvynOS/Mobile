import { useEffect } from "react";
import { Image, Text, View } from "react-native";
import { prefetchHandoff } from "@/handoff";
import { Stack, router } from "expo-router";
import { APP_URL } from "@/config";
import { colors, fonts } from "@/theme";
import { Card, P, Press, Screen } from "@/ui";

const GAMES = [
  {
    id: "ace",
    name: "Ace",
    kind: "Racing",
    blurb: "Eight luxury cars, four circuits and the anime cast as rivals. Race bots, race people, or stake on yourself.",
    tip: "Turn your phone sideways. Steer with the buttons or tilt the phone.",
  },
  {
    id: "kizuna",
    name: "Kizuna",
    kind: "Card game",
    blurb: "Four houses, eight leaders, one Kizuna Burst a game. Duel bots, duel people, or stake on yourself.",
    tip: "Tap a card to play it, tap a unit to attack.",
  },
  {
    id: "tcg",
    name: "Orvyn TCG",
    kind: "Card game",
    blurb: "Send agents, drones and protocols to take the Grid. Battle players, duel friends and build your collection.",
    tip: "Tap a card or a drone, then the node to send it to.",
  },
];

/** Orvyn's own games, played in the app under your Orvyn ID. */
export default function Games() {
  useEffect(prefetchHandoff, []);
  return (
    <Screen>
      <Stack.Screen options={{ title: "Games" }} />
      <P faint>Orvyn originals. Your rank, decks and winnings live on your Orvyn ID, the same on the web and in Vyn desktop.</P>
      {GAMES.map((g) => (
        <Press key={g.id} onPress={() => router.push({ pathname: "/play", params: { game: g.id } })}>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            <View style={{ height: 170, backgroundColor: "#07090c" }}>
              <Image source={{ uri: `${APP_URL}/arena/scenes/${g.id}-hero.webp` }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
            </View>
            <View style={{ padding: 16, gap: 6 }}>
              <Text style={{ color: colors.accent, fontFamily: fonts.displaySemi, fontSize: 12, letterSpacing: 1, textTransform: "uppercase" }}>{g.kind}</Text>
              <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 24, letterSpacing: 2 }}>{g.name.toUpperCase()}</Text>
              <P>{g.blurb}</P>
              <P faint>{g.tip}</P>
            </View>
          </Card>
        </Press>
      ))}
    </Screen>
  );
}
