import { useEffect, useReducer, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import { ASSETS, CURRENCIES, KINDS, LIMITS, MATCH, PURCHASES, SHARES, asset, demoStart, demoStep, dollars, money, payments, quote, total, value, type Item, type Kind, type Who } from "@/bankDemo";
import { colors, fonts, space } from "@/theme";
import { Badge, Button, Card, LogoMark, P, Section, Stat, Stats, success } from "@/ui";

type Finish = "black" | "white" | "sky";
const FINISH: Record<Finish, { name: string; bg: string; ink: string; mark: string; node: string }> = {
  black: { name: "Black", bg: "#0a0c10", ink: "#ffffff", mark: "#1f252e", node: "#8bc8ff" },
  white: { name: "White", bg: "#f4f6f9", ink: "#07111c", mark: "#dde4ec", node: "#8bc8ff" },
  sky: { name: "Light blue", bg: "#8bc8ff", ink: "#04121f", mark: "#74b8f5", node: "#ffffff" },
};

/**
 * The Orvyn Card and multi-currency account, before they open: try both with the same sample money.
 * Nothing here touches the person's own money, and neither product can be opened yet.
 */
export function BankPreview() {
  const [demo, step] = useReducer(demoStep, demoStart);
  const [who, setWho] = useState<Who>("you");
  const [currency, setCurrency] = useState("EUR");
  const [finishes, setFinishes] = useState<Record<Who, Finish>>({ you: "black", agent: "sky" });
  const [back, setBack] = useState(false);
  const card = demo.cards[who];
  const kind: Kind = card.from === MATCH ? "cash" : asset(card.from).kind;
  const held = (id: string) => (asset(id).kind === "stock" ? dollars(value(id, demo.held[id])) : money(id, demo.held[id]));
  const buy = (item: Item) => {
    if (!quote(demo, who, item).why) success();
    step({ type: "buy", who, item });
  };

  return (
    <>
      <Section title="Card and multi-currency account">
        <Card style={{ gap: space(3) }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 28, letterSpacing: -0.8 }}>{dollars(total(demo))}</Text>
            <Badge label="Coming soon" dot={false} />
          </View>
          <P faint>Try them with sample money and prices. Nothing here uses your own money, and the details could change before launch.</P>
          <Stats>{KINDS.map((k) => <Stat key={k.id} label={k.name} value={dollars(total(demo, k.id))} />)}</Stats>
        </Card>
      </Section>

      <Card style={{ gap: space(4) }}>
        <FlipCard finish={finishes[who]} name={who === "you" ? "Your name" : "Your agent"} frozen={card.frozen} back={back} onFlip={() => setBack((v) => !v)} />
        <Title title="Orvyn Card" text="Spend from your currencies, stablecoins, crypto or stocks. Your agents get their own cards, each with a limit and a budget." />
        <Choice label="Card" value={who} options={[{ value: "you", label: "Yours" }, { value: "agent", label: "Your agent's" }]} onChange={setWho} />
        <Choice label="Finish" value={finishes[who]} options={(Object.keys(FINISH) as Finish[]).map((f) => ({ value: f, label: FINISH[f].name }))} onChange={(f) => setFinishes((all) => ({ ...all, [who]: f }))} />
        <Choice label="Pay from" value={kind} options={KINDS.map((k) => ({ value: k.id, label: k.name }))} onChange={(k) => step({ type: "from", who, id: k === "cash" ? MATCH : ASSETS.find((a) => a.kind === k)!.id })} />
        <Choice
          label={KINDS.find((k) => k.id === kind)!.name}
          value={card.from}
          options={[...(kind === "cash" ? [{ value: MATCH, label: "Match the purchase" }] : []), ...ASSETS.filter((a) => a.kind === kind).map((a) => ({ value: a.id, label: `${a.kind === "cash" ? a.id : a.name} (${held(a.id)})` }))]}
          onChange={(id) => step({ type: "from", who, id })}
        />
        {(kind === "crypto" || kind === "stock") && <P faint>Just enough is sold each time you pay. Prices go up and down, and selling can mean you owe tax.</P>}
        <Choice label="Limit per purchase" value={card.limit} options={LIMITS[who].map((c) => ({ value: c, label: dollars(c) }))} onChange={(cents) => step({ type: "limit", who, cents })} />
        <Try label={`Try a purchase${who === "agent" ? ` (${dollars(demo.budget)} left in its budget)` : ""}`} items={PURCHASES[who]} onPick={buy} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button small title={card.frozen ? "Unfreeze" : "Freeze"} onPress={() => step({ type: "freeze", who })} /></View>
          <View style={{ flex: 1 }}><Button small title={back ? "Show the front" : "Show the back"} onPress={() => setBack((v) => !v)} /></View>
        </View>
        <Button title="Get a card" disabled onPress={() => undefined} />
      </Card>

      <Card style={{ gap: space(4) }}>
        <View style={{ borderRadius: 18, backgroundColor: colors.sky, padding: 18, gap: 12 }}>
          <View>
            <Text style={{ color: colors.onAccent, fontFamily: fonts.text, fontSize: 15 }}>{asset(currency).name}</Text>
            <Text style={{ color: colors.onAccent, fontFamily: fonts.display, fontSize: 32, letterSpacing: -1 }}>{money(currency, demo.held[currency])}</Text>
          </View>
          {[["Account holder", "Your name"], ["Account number", "•••• 0000"], ["Bank code", "••• 000"]].map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <Text style={{ color: colors.onAccent, fontFamily: fonts.text, fontSize: 14 }}>{k}</Text>
              <Text style={{ color: colors.onAccent, fontFamily: fonts.textSemi, fontSize: 14 }}>{v}</Text>
            </View>
          ))}
          <Text style={{ color: colors.onAccent, fontFamily: fonts.text, fontSize: 13 }}>Sample details. Don&apos;t send money to them.</Text>
        </View>
        <Title title="Multi-currency account" text="Hold national currencies side by side, and get account details for bank transfers. We'll confirm which currencies are available before launch." />
        <Choice label="Currency" value={currency} options={CURRENCIES.map((c) => ({ value: c.id, label: c.id }))} onChange={setCurrency} />
        <Choice label="When a payment arrives" value={demo.convert ? "usdc" : "keep"} options={[{ value: "keep", label: `Keep it in ${currency}` }, { value: "usdc", label: "Turn it into USDC" }]} onChange={(v) => step({ type: "convert", on: v === "usdc" })} />
        <Choice label="Add to your agent's budget" value={demo.share} options={SHARES.map((p) => ({ value: p, label: p ? `${p}%` : "Nothing" }))} onChange={(percent) => step({ type: "share", percent })} />
        <Try
          label="Try getting paid"
          items={payments(currency)}
          onPick={(item) => {
            success();
            step({ type: "receive", item });
          }}
        />
        <Button title="Open an account" disabled onPress={() => undefined} />
      </Card>

      <Section title="Sample activity" action={demo.log.length ? "Start again" : undefined} onAction={() => step({ type: "reset" })}>
        <Card style={{ gap: space(3) }}>
          {demo.log.length === 0 && <P faint>Try a purchase or a payment, and it&apos;ll show here.</P>}
          {demo.log.map((e) => (
            <View key={e.id} accessible style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.fg, fontFamily: fonts.textSemi, fontSize: 15 }}>{e.text}</Text>
                <P faint>{e.note}</P>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ color: e.kind === "received" ? colors.up : e.kind === "declined" ? colors.fg3 : colors.fg, fontFamily: fonts.textSemi, fontSize: 15, textDecorationLine: e.kind === "declined" ? "line-through" : "none" }}>
                  {e.kind === "received" ? "+" : e.kind === "spent" ? "-" : ""}
                  {e.amount}
                </Text>
                <Text style={{ color: e.kind === "declined" ? colors.down : colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>{e.kind === "declined" ? "Declined" : e.kind === "spent" ? "Approved" : "Received"}</Text>
              </View>
            </View>
          ))}
        </Card>
      </Section>
    </>
  );
}

function Title({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: colors.fg, fontFamily: fonts.display, fontSize: 20 }}>{title}</Text>
      <P faint>{text}</P>
    </View>
  );
}

/** Options where one is chosen. They scroll sideways when they don't fit. */
function Choice<V extends string | number>({ label, value: chosen, options, onChange }: { label: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {options.map((o) => {
          const on = o.value === chosen;
          return (
            <Pressable key={o.value} accessibilityRole="button" accessibilityLabel={`${label}: ${o.label}`} accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, justifyContent: "center", backgroundColor: on ? colors.sky : colors.control }}>
              <Text style={{ color: on ? colors.onAccent : colors.fg, fontFamily: fonts.textSemi, fontSize: 14 }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function Try({ label, items, onPick }: { label: string; items: Item[]; onPick: (item: Item) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {items.map((item) => (
          <Pressable key={item.name} accessibilityRole="button" onPress={() => onPick(item)} style={({ pressed }) => ({ flex: 1, minHeight: 64, padding: 8, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.control, opacity: pressed ? 0.7 : 1 })}>
            <Text style={{ color: colors.fg, fontFamily: fonts.textSemi, fontSize: 14, textAlign: "center" }}>{item.name}</Text>
            <Text style={{ color: colors.fg2, fontFamily: fonts.text, fontSize: 13 }}>{money(item.currency, item.amount)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** The card: tap it, or use the button below it, to turn it over. */
function FlipCard({ finish, name, frozen, back, onFlip }: { finish: Finish; name: string; frozen: boolean; back: boolean; onFlip: () => void }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(turn, { toValue: back ? 1 : 0, useNativeDriver: true, speed: 8, bounciness: 4 }).start();
  }, [back, turn]);
  const c = FINISH[finish];
  const side = (from: string, to: string) => ({
    position: "absolute" as const,
    width: "100%" as const,
    height: "100%" as const,
    borderRadius: 18,
    overflow: "hidden" as const,
    padding: 18,
    justifyContent: "space-between" as const,
    backgroundColor: c.bg,
    borderWidth: finish === "white" ? 1 : 0,
    borderColor: colors.line,
    backfaceVisibility: "hidden" as const,
    transform: [{ perspective: 1200 }, { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }],
  });
  const text = { color: c.ink, fontFamily: fonts.mono, fontSize: 15 };
  return (
    <Pressable onPress={onFlip} accessibilityRole="image" accessibilityLabel={`Orvyn Card preview. ${name}${frozen ? ", frozen" : ""}`} style={{ width: "100%", aspectRatio: 1.586, opacity: frozen ? 0.5 : 1 }}>
      <Animated.View style={side("0deg", "180deg")}>
        <View style={{ position: "absolute", right: -26, top: -12 }}><LogoMark size={250} color={c.mark} node={c.node} /></View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <LogoMark size={28} color={c.ink} node={finish === "sky" ? c.ink : c.node} />
          <Text style={{ color: c.ink, fontFamily: fonts.display, fontSize: 20, letterSpacing: -0.6 }}>orvyn</Text>
        </View>
        <View>
          <Text style={text}>•••• 0000</Text>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: c.ink, fontFamily: fonts.textBold, fontSize: 16 }}>{name}</Text>
            <Text style={{ color: c.ink, fontFamily: fonts.textSemi, fontSize: 13 }}>{frozen ? "Frozen" : "Sample"}</Text>
          </View>
        </View>
      </Animated.View>
      <Animated.View style={side("180deg", "360deg")}>
        <LogoMark size={28} color={c.ink} node={finish === "sky" ? c.ink : c.node} />
        <View style={{ gap: 6 }}>
          <Text style={[text, { fontSize: 18 }]}>•••• •••• •••• 0000</Text>
          <Text style={text}>Expires ••/••  Code •••</Text>
        </View>
        <Text style={{ color: c.ink, fontFamily: fonts.text, fontSize: 13 }}>Sample details. This isn&apos;t a real card.</Text>
      </Animated.View>
    </Pressable>
  );
}
