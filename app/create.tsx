import { useEffect, useMemo, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api } from "@/api";
import { TEMPLATES, type AgentTemplate } from "@/agentTemplates";
import { useSession } from "@/session";
import { colors, fonts } from "@/theme";
import { ensure } from "@/permissions";
import { Button, Card, ErrorText, Field, Notice, Press, Segmented, Toggle, success, t, tap } from "@/ui";

const ROOT = "orvyn.cash";
const NAME_MAX = 32;
const DRAFT_KEY = "orvyn.create.draft.v1";
const MAX_ICON = 600_000;

const STEPS = [
  { id: "start", title: "Start", hint: "What the agent is for" },
  { id: "identity", title: "Identity", hint: "Name, ticker, logo and page" },
  { id: "token", title: "Token", hint: "Launch a token, or not yet" },
  { id: "brain", title: "Brain", hint: "The AI it thinks with" },
  { id: "behaviour", title: "Behaviour", hint: "Persona, strategy and hosting" },
  { id: "capabilities", title: "Capabilities", hint: "What it can do" },
  { id: "review", title: "Review", hint: "Check and create" },
] as const;
type StepId = (typeof STEPS)[number]["id"];
type Launchpad = "fourmeme" | "flap" | "none";

interface Tax {
  feeRate: 1 | 3 | 5 | 10;
  recipientRate: number;
  burnRate: number;
  divideRate: number;
  liquidityRate: number;
  minSharing: number;
}
const DEFAULT_TAX: Tax = { feeRate: 1, recipientRate: 100, burnRate: 0, divideRate: 0, liquidityRate: 0, minSharing: 100_000 };

interface Selection {
  id: string;
  config: Record<string, unknown>;
}
interface Plugin {
  id: string;
  name: string;
  category: "capability" | "data" | "knowledge";
  summary: string;
  defaults: Record<string, unknown>;
  thirdParty: unknown;
}
interface AiChoice {
  provider: string;
  model: string;
  apiKey: string;
}
interface OrvynModel {
  id: string;
  name: string;
  maker: string;
  inputPerMillion?: number;
  outputPerMillion?: number;
  tools?: boolean;
  soon?: boolean;
}
interface Provider {
  id: string;
  label: string;
  keyUrl: string;
  preferredModel: string | null;
}

interface Draft {
  template: string | null;
  name: string;
  symbol: string;
  handle: string;
  handleEdited: boolean;
  description: string;
  icon: string | null;
  launchpad: Launchpad;
  tax: Tax;
  persona: string;
  strategy: string;
  billingMode: "manual" | "autopay";
  plugins: Selection[];
}
const EMPTY: Draft = {
  template: null,
  name: "",
  symbol: "",
  handle: "",
  handleEdited: false,
  description: "",
  icon: null,
  launchpad: "fourmeme",
  tax: DEFAULT_TAX,
  persona: "",
  strategy: "",
  billingMode: "manual",
  plugins: [],
};

function taxError(tax: Tax) {
  const parts = [tax.recipientRate, tax.burnRate, tax.divideRate, tax.liquidityRate];
  if (!parts.every((v) => Number.isInteger(v) && v >= 0 && v <= 100)) return "Tax shares are whole percentages from 0 to 100.";
  if (parts.reduce((a, b) => a + b, 0) !== 100) return "The tax split must add up to 100%.";
  if (tax.recipientRate === 0) return "Part of the tax must go to the agent: that's its income.";
  return null;
}

/** Create an agent: a guided flow, from a template to a review. The draft is kept on the device. */
export default function CreateScreen() {
  const insets = useSafeAreaInsets();
  const { accountId } = useSession();
  const [d, setD] = useState<Draft>(EMPTY);
  const [step, setStep] = useState<StepId>("start");
  const [restored, setRestored] = useState(false);
  const [ai, setAi] = useState<AiChoice | null>(null);
  const [catalog, setCatalog] = useState<Plugin[]>([]);
  const [handleStatus, setHandleStatus] = useState<{ available: boolean; reason: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const loaded = useRef(false);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(DRAFT_KEY);
        if (raw) {
          const saved = { ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) };
          if (saved.template || saved.name) {
            setD(saved);
            setRestored(true);
            setStep(saved.template ? "identity" : "start");
          }
        }
      } catch {}
      loaded.current = true;
    })();
    api<Plugin[]>("/api/bliss")
      .then((all) => setCatalog(Array.isArray(all) ? all.filter((p) => !p.thirdParty) : []))
      .catch(() => undefined);
  }, []);

  // The draft is saved as you go (without the logo, which is too large for secure storage).
  useEffect(() => {
    if (!loaded.current) return;
    SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify({ ...d, icon: null })).catch(() => undefined);
  }, [d]);

  const index = STEPS.findIndex((s) => s.id === step);
  const template = TEMPLATES.find((x) => x.id === d.template);

  function go(to: StepId) {
    setError(null);
    setStep(to);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function applyTemplate(tpl: AgentTemplate) {
    tap();
    const plugins = tpl.plugins.flatMap((pid) => {
      const p = catalog.find((c) => c.id === pid);
      return p ? [{ id: p.id, config: { ...p.defaults } }] : [];
    });
    setD((x) => ({ ...x, template: tpl.id, persona: tpl.persona, strategy: tpl.strategy, plugins, launchpad: tpl.launchpad }));
    go("identity");
  }

  async function startOver() {
    await SecureStore.deleteItemAsync(DRAFT_KEY).catch(() => undefined);
    setD(EMPTY);
    setAi(null);
    setRestored(false);
    setHandleStatus(null);
    go("start");
  }

  async function checkHandle(value: string) {
    if (!value) return setHandleStatus(null);
    const r = await api<{ available: boolean; reason: string | null }>(`/api/handles/${encodeURIComponent(value)}`).catch(() => null);
    if (r) setHandleStatus(r);
  }

  function onTickerDone() {
    if (!d.handleEdited && d.symbol) {
      const suggestion = `${d.symbol.toLowerCase()}${Math.floor(1000 + Math.random() * 9000)}`;
      set("handle", suggestion);
      void checkHandle(suggestion);
    }
  }

  async function pickLogo() {
    setError(null);
    // the system asks for photo access the first time; if it was refused, Settings is offered
    if (!(await ensure("photos"))) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 });
      if (res.canceled || !res.assets?.[0]) return;
      for (const size of [512, 384, 256, 192]) {
        const ctx = ImageManipulator.manipulate(res.assets[0].uri);
        ctx.resize({ width: size, height: size });
        const img = await ctx.renderAsync();
        const out = await img.saveAsync({ format: SaveFormat.WEBP, compress: 0.75, base64: true });
        const uri = `data:image/webp;base64,${out.base64}`;
        if (uri.length <= MAX_ICON) {
          set("icon", uri);
          return;
        }
      }
      setError("Couldn't shrink that image enough. Try a simpler one.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const feeShare = d.plugins.reduce((sum, p) => sum + (typeof p.config.feeSharePct === "number" ? p.config.feeSharePct : 0), 0);

  const problem = (id: StepId): string | null => {
    switch (id) {
      case "start":
        return d.template ? null : "Pick a starting point.";
      case "identity":
        if (!d.name.trim()) return "Give the agent a name.";
        if (!/^[A-Z0-9]{2,10}$/.test(d.symbol)) return "The ticker is 2 to 10 letters or digits.";
        if (handleStatus && !handleStatus.available) return handleStatus.reason === "taken" ? "That public page is taken. Pick another." : (handleStatus.reason ?? "Pick another public page.");
        return null;
      case "token":
        return d.launchpad === "none" ? null : taxError(d.tax);
      case "brain":
        return ai ? null : "Choose the agent's brain: Orvyn AI, or verify your own key.";
      case "behaviour":
        return null;
      case "capabilities":
        return feeShare > 100 ? "Plugins can share at most 100% of fee income." : null;
      case "review":
        return STEPS.slice(0, -1).map((s) => problem(s.id)).find(Boolean) ?? null;
    }
  };

  function next() {
    const p = problem(step);
    if (p) return setError(p);
    tap();
    go(STEPS[index + 1].id);
  }

  async function create() {
    const bad = STEPS.slice(0, -1).find((s) => problem(s.id));
    if (bad) {
      go(bad.id);
      setError(problem(bad.id));
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/agents", {
        body: {
          name: d.name.trim(),
          symbol: d.symbol,
          description: d.description.trim(),
          icon: d.icon,
          links: { website: null, twitter: null, telegram: null },
          persona: d.persona.trim(),
          strategy: d.strategy.trim(),
          autopilotIntervalMin: 60,
          rateLimitPerMinute: 60,
          billingMode: d.billingMode,
          handle: d.handle || undefined,
          plugins: d.plugins,
          minHoldingTokens: 1,
          chatMessagesPerHour: 20,
          tax: d.launchpad === "none" ? null : d.tax,
          launchpad: d.launchpad,
          ai,
        },
      });
      await SecureStore.deleteItemAsync(DRAFT_KEY).catch(() => undefined);
      success();
      router.replace(`/agent/${r.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setCreating(false);
    }
  }

  const pluginNames = useMemo(() => d.plugins.map((p) => catalog.find((c) => c.id === p.id)?.name ?? p.id), [d.plugins, catalog]);
  const launchCost = d.launchpad === "none" ? "Nothing" : d.launchpad === "flap" ? "About 0.02 BNB" : "About 0.03 BNB";
  const meta = STEPS[index];

  if (!accountId) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 16, paddingHorizontal: 16, gap: 16 }}>
        <TopBar onClose={() => router.back()} />
        <Notice icon="person-circle-outline">Sign in to create an agent: it belongs to your account.</Notice>
        <Button kind="primary" title="Sign in" icon="log-in-outline" onPress={() => router.replace("/sign-in")} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, gap: 12, paddingBottom: 8 }}>
        <TopBar onClose={() => router.back()} />
        <View style={{ height: 4, borderRadius: 4, backgroundColor: colors.card3, overflow: "hidden" }}>
          <View style={{ width: `${((index + 1) / STEPS.length) * 100}%`, height: 4, backgroundColor: colors.sky }} />
        </View>
        <View>
          <Text style={{ fontFamily: fonts.textSemi, fontSize: 12, color: colors.fg3 }}>
            Step {index + 1} of {STEPS.length}
          </Text>
          <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.fg }}>{meta.title}</Text>
          <Text style={t.hint}>{meta.hint}</Text>
        </View>
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {restored && step === "identity" && (
          <Card style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={[t.hint, { flex: 1 }]}>Picked up where you left off.</Text>
            <Text style={{ color: colors.accent, fontFamily: fonts.textSemi }} onPress={() => void startOver()}>
              Start over
            </Text>
          </Card>
        )}

        {step === "start" &&
          TEMPLATES.map((tpl) => (
            <Choice key={tpl.id} on={d.template === tpl.id} onPress={() => applyTemplate(tpl)} icon={tpl.icon} title={tpl.title} text={tpl.blurb} bullets={tpl.does} />
          ))}

        {step === "identity" && (
          <>
            <Press onPress={() => void pickLogo()}>
              <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                {d.icon ? (
                  <Image source={{ uri: d.icon }} style={{ width: 56, height: 56, borderRadius: 28 }} />
                ) : (
                  <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: fonts.textBold, color: colors.onAccent, fontSize: 18 }}>{(d.symbol || "??").slice(0, 2)}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.textSemi, color: colors.fg, fontSize: 15 }}>{d.icon ? "Change logo" : "Add a logo"}</Text>
                  <Text style={t.hint}>From your photos. Optional.</Text>
                </View>
                <Ionicons name="image-outline" size={20} color={colors.fg2} />
              </Card>
            </Press>
            <Field label={`Name (${d.name.length}/${NAME_MAX})`} value={d.name} maxLength={NAME_MAX} placeholder="Atlas" onChangeText={(v) => set("name", v)} />
            <Field
              label="Ticker"
              value={d.symbol}
              maxLength={10}
              autoCapitalize="characters"
              placeholder="ATLAS"
              hint="2 to 10 letters or digits"
              onChangeText={(v) => set("symbol", v.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              onBlur={onTickerDone}
            />
            <Field
              label="Public page"
              value={d.handle}
              maxLength={32}
              autoCapitalize="none"
              placeholder="atlas1938"
              hint={
                handleStatus
                  ? handleStatus.available
                    ? `Available: ${d.handle}.${ROOT}`
                    : handleStatus.reason === "taken"
                      ? "Taken. Pick another."
                      : (handleStatus.reason ?? "")
                  : `Your agent's page: <name>.${ROOT}. Leave empty and one is made from the ticker.`
              }
              onChangeText={(v) => {
                const h = v.toLowerCase();
                setD((x) => ({ ...x, handle: h, handleEdited: true }));
                void checkHandle(h);
              }}
            />
            <Field
              label="Description"
              value={d.description}
              maxLength={500}
              multiline
              placeholder={template && template.id !== "blank" ? template.blurb : "What the agent does. Shown on its page and in wallets."}
              onChangeText={(v) => set("description", v)}
            />
          </>
        )}

        {step === "token" && (
          <>
            {(
              [
                ["fourmeme", "four.meme", "A tax token with a small launch fee. The best-known BNB launchpad.", "About 0.03 BNB", "rocket-outline"],
                ["flap", "Flap", "The same tax on buys and sells for a year. No launch fee.", "About 0.02 BNB", "flash-outline"],
                ["none", "No token yet", "Earn from jobs, x402 and payments instead. Launch a token later.", "Free", "remove-circle-outline"],
              ] as const
            ).map(([id, title, text, cost, icon]) => (
              <Choice key={id} on={d.launchpad === id} onPress={() => (tap(), set("launchpad", id))} icon={icon} title={title} text={text} meta={cost} />
            ))}
            {d.launchpad !== "none" && (
              <Card style={{ gap: 12 }}>
                <Text style={{ fontFamily: fonts.textSemi, color: colors.fg, fontSize: 15 }}>Trade tax</Text>
                <Segmented
                  value={String(d.tax.feeRate) as "1" | "3" | "5" | "10"}
                  onChange={(v) => set("tax", { ...d.tax, feeRate: Number(v) as Tax["feeRate"] })}
                  options={[
                    { value: "1", label: "1%" },
                    { value: "3", label: "3%" },
                    { value: "5", label: "5%" },
                    { value: "10", label: "10%" },
                  ]}
                />
                <Text style={t.hint}>Taken on every buy and sell, fixed forever at launch.</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="To the agent %" keyboardType="number-pad" value={String(d.tax.recipientRate)} onChangeText={(v) => set("tax", { ...d.tax, recipientRate: Number(v) || 0 })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="Burned %" keyboardType="number-pad" value={String(d.tax.burnRate)} onChangeText={(v) => set("tax", { ...d.tax, burnRate: Number(v) || 0 })} />
                  </View>
                </View>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="To holders %" keyboardType="number-pad" value={String(d.tax.divideRate)} onChangeText={(v) => set("tax", { ...d.tax, divideRate: Number(v) || 0 })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="To liquidity %" keyboardType="number-pad" value={String(d.tax.liquidityRate)} onChangeText={(v) => set("tax", { ...d.tax, liquidityRate: Number(v) || 0 })} />
                  </View>
                </View>
                <Text style={t.hint}>
                  The agent earns {(d.tax.feeRate * d.tax.recipientRate) / 100}% of every trade. The split must add up to 100%.
                </Text>
              </Card>
            )}
          </>
        )}

        {step === "brain" && <Brain value={ai} onChange={setAi} agentName={d.name} />}

        {step === "behaviour" && (
          <>
            {template && template.id !== "blank" && <Text style={t.hint}>Filled in from the {template.title} template. Make it yours.</Text>}
            <Field label="Persona" value={d.persona} maxLength={2000} multiline placeholder="How the agent talks to holders and clients." onChangeText={(v) => set("persona", v)} />
            <Field
              label="Strategy"
              value={d.strategy}
              maxLength={4000}
              multiline
              placeholder="What it should do on its own when copilot is on, and the limits it must keep."
              hint="Copilot starts off. Turn it on from the agent's page when you're ready."
              onChangeText={(v) => set("strategy", v)}
            />
            <Text style={{ fontFamily: fonts.textSemi, color: colors.fg2, fontSize: 13, marginTop: 4 }}>Hosting</Text>
            <Choice on={d.billingMode === "manual"} onPress={() => set("billingMode", "manual")} icon="card-outline" title="I pay monthly" text="USDT, USDC, BNB or Binance Pay. From $20 a month, paid before it starts." />
            <Choice on={d.billingMode === "autopay"} onPress={() => set("billingMode", "autopay")} icon="sync-outline" title="The agent pays itself" text="Its hosting is paid from its own treasury." />
          </>
        )}

        {step === "capabilities" && (
          <>
            {template && template.id !== "blank" && d.plugins.length > 0 && (
              <Text style={t.hint}>
                The {template.title} template turned on {d.plugins.length} plugin{d.plugins.length > 1 ? "s" : ""}. Change them any time from the agent&apos;s page.
              </Text>
            )}
            {(["capability", "data", "knowledge"] as const).map((cat) => {
              const list = catalog.filter((p) => p.category === cat);
              if (!list.length) return null;
              return (
                <Card key={cat} label={cat === "capability" ? "What it can do" : cat === "data" ? "Market data" : "Knowledge"} style={{ gap: 0 }}>
                  {list.map((p, i) => {
                    const on = d.plugins.some((x) => x.id === p.id);
                    return (
                      <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: fonts.textSemi, color: colors.fg, fontSize: 14 }}>{p.name}</Text>
                          <Text style={t.hint} numberOfLines={2}>
                            {p.summary}
                          </Text>
                        </View>
                        <Toggle value={on} onChange={(v) => set("plugins", v ? [...d.plugins, { id: p.id, config: { ...p.defaults } }] : d.plugins.filter((x) => x.id !== p.id))} />
                      </View>
                    );
                  })}
                </Card>
              );
            })}
            {catalog.length === 0 && <Text style={t.hint}>Loading capabilities…</Text>}
          </>
        )}

        {step === "review" && (
          <>
            <Card style={{ gap: 0 }}>
              {(
                [
                  ["identity", "Agent", `${d.name || "?"} · $${d.symbol || "?"}`],
                  ["identity", "Public page", d.handle ? `${d.handle}.${ROOT}` : "Made from the ticker"],
                  ["token", "Token", d.launchpad === "none" ? "No token yet" : `${d.launchpad === "flap" ? "Flap" : "four.meme"} · ${d.tax.feeRate}% tax`],
                  ["brain", "Brain", ai ? `${ai.provider === "orvyn" ? "Orvyn AI" : ai.provider} · ${ai.model.split("/").pop()}` : "Not chosen"],
                  ["behaviour", "Hosting", d.billingMode === "autopay" ? "The agent pays itself" : "You pay monthly · from $20, before it starts"],
                  ["capabilities", "Capabilities", pluginNames.length ? pluginNames.join(", ") : "Chat and market data"],
                ] as const
              ).map(([to, k, v], i) => (
                <Pressable key={k} onPress={() => go(to)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                  <View style={{ flex: 1 }}>
                    <Text style={t.hint}>{k}</Text>
                    <Text style={{ fontFamily: fonts.textSemi, color: colors.fg, fontSize: 14 }}>{v}</Text>
                  </View>
                  <Text style={{ color: colors.accent, fontFamily: fonts.textSemi, fontSize: 13 }}>Edit</Text>
                </Pressable>
              ))}
            </Card>
            <Card label="What happens next" style={{ gap: 8 }}>
              {[
                "Its wallet is created on BNB Chain. You own the agent.",
                `You fund it with a little BNB${d.launchpad === "none" ? " for gas." : `: ${launchCost.toLowerCase()} to launch its token.`}`,
                ...(d.launchpad !== "none" ? [`Its token launches on ${d.launchpad === "flap" ? "Flap" : "four.meme"}, and the tax starts paying the agent.`] : []),
                "You turn on copilot when you're ready. Until then it only chats.",
              ].map((line, i) => (
                <View key={i} style={{ flexDirection: "row", gap: 10 }}>
                  <Text style={{ fontFamily: fonts.monoMedium, color: colors.fg3, width: 16 }}>{i + 1}</Text>
                  <Text style={[t.body, { flex: 1 }]}>{line}</Text>
                </View>
              ))}
            </Card>
          </>
        )}

        {error && <ErrorText>{error}</ErrorText>}
      </ScrollView>

      {!(step === "start" && !d.template) && (
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg }}>
          {index > 0 && (
            <View style={{ flex: 1 }}>
              <Button title="Back" icon="arrow-back" onPress={() => go(STEPS[index - 1].id)} disabled={creating} />
            </View>
          )}
          <View style={{ flex: 2 }}>
            {step === "review" ? (
              <Button kind="primary" title={creating ? "Creating the wallet…" : "Create agent"} icon="sparkles" loading={creating} onPress={() => void create()} />
            ) : (
              <Button kind="primary" title={step === "capabilities" ? "Review" : "Continue"} icon="arrow-forward" onPress={next} />
            )}
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function TopBar({ onClose }: { onClose: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text style={{ fontFamily: fonts.textSemi, color: colors.fg2, fontSize: 14 }}>New agent</Text>
      <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
        <Ionicons name="close" size={24} color={colors.fg} />
      </Pressable>
    </View>
  );
}

function Choice({ on, onPress, icon, title, text, bullets, meta }: { on: boolean; onPress: () => void; icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; text: string; bullets?: string[]; meta?: string }) {
  return (
    <Press onPress={onPress}>
      <View
        style={{
          flexDirection: "row",
          gap: 14,
          padding: 16,
          borderRadius: 20,
          backgroundColor: on ? colors.accentSoft : colors.card,
          borderWidth: on ? 2 : 1,
          borderColor: on ? colors.sky : colors.line,
        }}
      >
        <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.sky : colors.card3 }}>
          <Ionicons name={icon} size={20} color={on ? colors.onAccent : colors.fg} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ fontFamily: fonts.textSemi, color: colors.fg, fontSize: 15 }}>{title}</Text>
            {meta && <Text style={{ fontFamily: fonts.textSemi, color: colors.fg2, fontSize: 12 }}>{meta}</Text>}
          </View>
          <Text style={t.hint}>{text}</Text>
          {bullets?.map((b) => (
            <Text key={b} style={{ fontFamily: fonts.text, color: colors.fg2, fontSize: 12 }}>
              · {b}
            </Text>
          ))}
        </View>
      </View>
    </Press>
  );
}

/** Orvyn AI in one tap (a key for this agent is made, paid from your credits), or your own key. */
function Brain({ value, onChange, agentName }: { value: AiChoice | null; onChange: (v: AiChoice | null) => void; agentName: string }) {
  const [mode, setMode] = useState<"orvyn" | "own">(value && value.provider !== "orvyn" ? "own" : "orvyn");
  const [models, setModels] = useState<OrvynModel[]>([]);
  const [model, setModel] = useState(value?.provider === "orvyn" ? value.model : "");
  const [balance, setBalance] = useState<number | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provider, setProvider] = useState(value && value.provider !== "orvyn" ? value.provider : "anthropic");
  const [key, setKey] = useState("");
  const [ownModels, setOwnModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ models: OrvynModel[]; defaultModel: string }>("/api/inference/models")
      .then((r) => {
        setModels(r.models.filter((m) => !m.soon && m.tools !== false));
        setModel((m) => m || r.defaultModel);
      })
      .catch(() => undefined);
    api<{ model: string }>("/api/inference/default")
      .then((r) => setModel((m) => (value?.provider === "orvyn" ? m : r.model)))
      .catch(() => undefined);
    api<{ usd: number }>("/api/credits")
      .then((r) => setBalance(r.usd))
      .catch(() => undefined);
    api<Provider[]>("/api/ai/providers")
      .then((r) => setProviders(Array.isArray(r) ? r.filter((p) => p.id !== "orvyn") : []))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ready = value?.provider === "orvyn" && Boolean(value.apiKey);

  async function useOrvyn() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ secret: string }>("/api/inference/keys", { body: { name: `Agent · ${agentName || "new agent"}`.slice(0, 60) } });
      onChange({ provider: "orvyn", model, apiKey: r.secret });
      success();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ models: string[] }>("/api/ai/models", { body: { provider, apiKey: key.trim() } });
      setOwnModels(r.models);
      const pref = providers.find((p) => p.id === provider)?.preferredModel;
      const pick = (pref && r.models.includes(pref) && pref) || r.models[0];
      onChange({ provider, model: pick, apiKey: key.trim() });
      success();
    } catch (e) {
      setOwnModels(null);
      onChange(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Choice on={mode === "orvyn"} onPress={() => setMode("orvyn")} icon="sparkles-outline" title="Orvyn AI" meta="Recommended" text="No key needed. Open models with zero data retention, paid from your Orvyn credits." />
      <Choice
        on={mode === "own"}
        onPress={() => {
          setMode("own");
          if (value?.provider === "orvyn") onChange(null);
        }}
        icon="key-outline"
        title="Your own key"
        text="Claude, GPT, Gemini, Grok or any provider you already pay for."
      />
      {mode === "orvyn" ? (
        <Card style={{ gap: 0 }} label="Model">
          {models.map((m, i) => (
            <Pressable
              key={m.id}
              onPress={() => {
                tap();
                setModel(m.id);
                if (ready) onChange({ ...value!, model: m.id });
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}
            >
              <Ionicons name={model === m.id ? "radio-button-on" : "radio-button-off"} size={20} color={model === m.id ? colors.accent : colors.fg3} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.textSemi, color: colors.fg, fontSize: 14 }}>{m.name}</Text>
                <Text style={t.hint}>
                  {m.maker}
                  {m.inputPerMillion !== undefined ? ` · $${m.inputPerMillion} / $${m.outputPerMillion} per 1M tokens` : ""}
                </Text>
              </View>
            </Pressable>
          ))}
          <View style={{ marginTop: 12, gap: 8 }}>
            {ready ? (
              <Notice icon="checkmark-circle" tone="good">
                Orvyn AI is ready. A key for this agent was made; it&apos;s on your Credits page.
              </Notice>
            ) : (
              <Button kind="primary" title="Use Orvyn AI" icon="sparkles" loading={busy} disabled={!model} onPress={() => void useOrvyn()} />
            )}
            {balance !== null && <Text style={[t.hint, balance <= 0 && { color: colors.down }]}>Your Orvyn credits: ${balance.toFixed(2)}{balance <= 0 ? ". Top up on the web before the agent starts working." : ""}</Text>}
          </View>
        </Card>
      ) : (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {providers.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  tap();
                  setProvider(p.id);
                  setOwnModels(null);
                  onChange(null);
                }}
                style={{ paddingHorizontal: 12, height: 34, borderRadius: 17, justifyContent: "center", backgroundColor: provider === p.id ? colors.inverse : colors.card3 }}
              >
                <Text style={{ fontFamily: fonts.textSemi, fontSize: 13, color: provider === p.id ? colors.onInverse : colors.fg }}>{p.label}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="API key" value={key} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Paste your key" onChangeText={(v) => (setKey(v), setOwnModels(null), onChange(null))} />
          <Button title={ownModels ? "Re-check key" : "Verify key"} icon="shield-checkmark-outline" loading={busy} disabled={!key.trim()} onPress={() => void verify()} />
          {ownModels && (
            <View style={{ gap: 6 }}>
              <Text style={t.hint}>Key works · pick a model (it must support tools)</Text>
              <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
                {ownModels.map((m) => (
                  <Pressable key={m} onPress={() => (tap(), onChange({ provider, model: m, apiKey: key.trim() }))} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
                    <Ionicons name={value?.model === m ? "radio-button-on" : "radio-button-off"} size={18} color={value?.model === m ? colors.accent : colors.fg3} />
                    <Text style={{ fontFamily: fonts.mono, color: colors.fg, fontSize: 13 }}>{m}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}
          <Text style={t.hint}>Your key is encrypted and never shown again. You pay the provider for what the agent uses.</Text>
        </Card>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
}
