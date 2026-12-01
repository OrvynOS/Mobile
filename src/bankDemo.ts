// The card and multi-currency account preview: sample money at made-up, fixed prices. It never talks
// to Orvyn's servers, a wallet, a bank or a broker. The web and mobile apps each have a copy of this
// file (web: bank/demo.ts, mobile: src/bankDemo.ts): keep them the same.

export type Who = "you" | "agent";
export type Kind = "cash" | "stable" | "crypto" | "stock";

export interface Asset {
  id: string;
  kind: Kind;
  name: string;
  /** Goes before amounts; without one, the id goes after them. */
  sign?: string;
  /** Amounts are whole numbers of the smallest unit, 10^-decimals. */
  decimals: number;
  /** The sample price of one, in US cents. */
  price: number;
}

export const ASSETS: Asset[] = [
  { id: "USD", kind: "cash", name: "US dollar", sign: "$", decimals: 2, price: 100 },
  { id: "EUR", kind: "cash", name: "Euro", sign: "€", decimals: 2, price: 110 },
  { id: "GBP", kind: "cash", name: "British pound", sign: "£", decimals: 2, price: 130 },
  { id: "JPY", kind: "cash", name: "Japanese yen", sign: "¥", decimals: 0, price: 0.7 },
  { id: "BRL", kind: "cash", name: "Brazilian real", sign: "R$", decimals: 2, price: 20 },
  { id: "USDC", kind: "stable", name: "USDC", decimals: 2, price: 100 },
  { id: "USDT", kind: "stable", name: "USDT", decimals: 2, price: 100 },
  { id: "BTC", kind: "crypto", name: "Bitcoin", decimals: 6, price: 10_000_000 },
  { id: "ETH", kind: "crypto", name: "Ether", decimals: 5, price: 400_000 },
  { id: "BNB", kind: "crypto", name: "BNB", decimals: 5, price: 100_000 },
  // Not real companies or funds.
  { id: "Stock A", kind: "stock", name: "Sample stock A", decimals: 4, price: 20_000 },
  { id: "Fund B", kind: "stock", name: "Sample fund B", decimals: 4, price: 50_000 },
];
export const KINDS: { id: Kind; name: string }[] = [
  { id: "cash", name: "Currencies" },
  { id: "stable", name: "Stablecoins" },
  { id: "crypto", name: "Crypto" },
  { id: "stock", name: "Stocks" },
];
export const CURRENCIES = ASSETS.filter((a) => a.kind === "cash");

/** Pay in whatever currency the purchase is in, from that currency's balance. */
export const MATCH = "match";

/** A purchase or a payment: an amount of a currency, in its smallest unit. */
export interface Item {
  name: string;
  currency: string;
  amount: number;
}

export interface Entry {
  id: number;
  text: string;
  note: string;
  amount: string;
  kind: "spent" | "declined" | "received";
}

export interface Demo {
  held: Record<string, number>;
  /** How each card pays (an asset's id, or MATCH), its limit per purchase in US cents, and whether it's frozen. */
  cards: Record<Who, { from: string; limit: number; frozen: boolean }>;
  /** What the agent may still spend, in US cents. */
  budget: number;
  /** The percentage of each payment that's added to the agent's budget. */
  share: number;
  /** Turn each payment into USDC as it arrives. */
  convert: boolean;
  log: Entry[];
  next: number;
}

export type Action =
  | { type: "buy"; who: Who; item: Item }
  | { type: "receive"; item: Item }
  | { type: "from"; who: Who; id: string }
  | { type: "limit"; who: Who; cents: number }
  | { type: "freeze"; who: Who }
  | { type: "share"; percent: number }
  | { type: "convert"; on: boolean }
  | { type: "reset" };

export const LIMITS: Record<Who, number[]> = { you: [5_000, 25_000, 100_000], agent: [2_000, 5_000, 20_000] };
export const SHARES = [0, 10, 25];
export const PURCHASES: Record<Who, Item[]> = {
  you: [
    { name: "Coffee", currency: "EUR", amount: 420 },
    { name: "Train", currency: "JPY", amount: 14_000 },
    { name: "Flight", currency: "GBP", amount: 24_000 },
  ],
  agent: [
    { name: "Data feed", currency: "USD", amount: 1_200 },
    { name: "Server time", currency: "EUR", amount: 3_800 },
    { name: "Drone parts", currency: "USD", amount: 18_000 },
  ],
};
/** Sample payments in each currency: from a friend, a client and an employer. */
const PAID: Record<string, number[]> = { USD: [60, 1_200, 2_400], EUR: [50, 1_100, 2_200], GBP: [45, 950, 1_900], JPY: [8_000, 170_000, 340_000], BRL: [300, 6_000, 12_000] };
export const payments = (currency: string): Item[] => ["Friend", "Client", "Salary"].map((name, i) => ({ name, currency, amount: PAID[currency][i] * 10 ** asset(currency).decimals }));

export const demoStart: Demo = {
  held: { USD: 85_000, EUR: 42_000, GBP: 31_000, JPY: 45_000, BRL: 90_000, USDC: 50_000, USDT: 12_000, BTC: 4_000, ETH: 15_000, BNB: 60_000, "Stock A": 25_000, "Fund B": 12_000 },
  cards: { you: { from: MATCH, limit: 25_000, frozen: false }, agent: { from: "USDC", limit: 5_000, frozen: false } },
  budget: 10_000,
  share: 10,
  convert: false,
  log: [],
  next: 1,
};

export const asset = (id: string): Asset => ASSETS.find((a) => a.id === id) ?? ASSETS[0];

const commas = (n: string) => n.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** An amount in the asset's smallest unit, as people write it: €4.20, 0.00046 BTC. */
export function money(id: string, amount: number): string {
  const a = asset(id);
  const [whole, part = ""] = (amount / 10 ** a.decimals).toFixed(a.decimals).split(".");
  // Currencies and stablecoins keep their cents unless there are none; the rest drop spare zeros.
  const shown = a.kind === "cash" || a.kind === "stable" ? (/^0*$/.test(part) ? "" : part) : part.replace(/0+$/, "");
  const n = commas(whole) + (shown && `.${shown}`);
  return a.sign ? a.sign + n : `${n} ${a.kind === "stock" ? `of ${a.name.toLowerCase().replace(/ ([ab])$/, (_, c: string) => ` ${c.toUpperCase()}`)}` : a.id}`;
}
export const dollars = (cents: number) => money("USD", cents);

/** An amount's value in US cents, at the sample prices. */
export const value = (id: string, amount: number) => Math.round((amount / 10 ** asset(id).decimals) * asset(id).price);
/** How much of an asset is worth this many US cents, rounded up so it always covers it. */
const worth = (id: string, cents: number) => Math.ceil((cents / asset(id).price) * 10 ** asset(id).decimals - 1e-6);

export const total = (s: Demo, kind?: Kind) => ASSETS.filter((a) => !kind || a.kind === kind).reduce((sum, a) => sum + value(a.id, s.held[a.id]), 0);

/** What a purchase would take, and why it would be declined (null if it wouldn't). */
export function quote(s: Demo, who: Who, item: Item) {
  const card = s.cards[who];
  const from = card.from === MATCH ? item.currency : card.from;
  const cents = value(item.currency, item.amount);
  const amount = from === item.currency ? item.amount : worth(from, cents);
  const why = card.frozen
    ? "The card is frozen"
    : cents > card.limit
      ? `Over the ${dollars(card.limit)} limit`
      : who === "agent" && cents > s.budget
        ? `Over the ${dollars(s.budget)} left in its budget`
        : amount > s.held[from]
          ? `Not enough ${asset(from).name}`
          : null;
  return { from, amount, cents, why };
}

export function demoStep(s: Demo, a: Action): Demo {
  const log = (e: Omit<Entry, "id">) => ({ log: [{ id: s.next, ...e }, ...s.log].slice(0, 5), next: s.next + 1 });
  const card = (who: Who, change: Partial<Demo["cards"][Who]>) => ({ ...s, cards: { ...s.cards, [who]: { ...s.cards[who], ...change } } });
  switch (a.type) {
    case "buy": {
      const q = quote(s, a.who, a.item);
      const whose = a.who === "you" ? "Your card" : "Agent's card";
      const amount = money(a.item.currency, a.item.amount);
      if (q.why) return { ...s, ...log({ text: a.item.name, note: `${whose}. ${q.why}`, amount, kind: "declined" }) };
      const kind = asset(q.from).kind;
      const paid = money(q.from, q.amount);
      const how = q.from === a.item.currency ? `Paid from your ${asset(q.from).name} balance` : kind === "cash" || kind === "stable" ? `Used ${paid}` : `Sold ${paid}`;
      return {
        ...s,
        held: { ...s.held, [q.from]: s.held[q.from] - q.amount },
        budget: a.who === "agent" ? s.budget - q.cents : s.budget,
        ...log({ text: a.item.name, note: `${whose}. ${how}`, amount, kind: "spent" }),
      };
    }
    case "receive": {
      const { name, currency, amount } = a.item;
      const cents = value(currency, amount);
      const extra = Math.round((cents * s.share) / 100);
      const to = s.convert ? "USDC" : currency;
      const got = s.convert ? cents : amount;
      const notes = [s.convert ? `Turned into ${money("USDC", got)}` : `Kept in ${asset(currency).name}`, ...(extra ? [`${dollars(extra)} added to your agent's budget`] : [])];
      return { ...s, held: { ...s.held, [to]: s.held[to] + got }, budget: s.budget + extra, ...log({ text: name, note: notes.join(". "), amount: money(currency, amount), kind: "received" }) };
    }
    case "from":
      return card(a.who, { from: a.id });
    case "limit":
      return card(a.who, { limit: a.cents });
    case "freeze":
      return card(a.who, { frozen: !s.cards[a.who].frozen });
    case "share":
      return { ...s, share: a.percent };
    case "convert":
      return { ...s, convert: a.on };
    case "reset":
      return demoStart;
  }
}
