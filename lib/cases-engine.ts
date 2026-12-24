import type { MarketSkin } from "@/app/data";

export type CaseTier = "budget" | "mid" | "premium" | "elite";

export interface CaseDefinition {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  tier: CaseTier;
  accent: string;
  badge: string;
  categories?: string[];
  targetRtp: number;
  poolSize: number;
  icon: "box" | "bolt" | "shield" | "scope" | "crown" | "blade" | "glove" | "diamond";
}

export interface CasePoolItem extends MarketSkin {
  probability: number; // 0..1
  chancePercent: number; // 0..100 rounded to 2 decimals
  isRare: boolean;
  tierLabel: "Звичайний" | "Середній" | "Рідкісний" | "Джекпот";
}

export interface BuiltCase {
  definition: CaseDefinition;
  items: CasePoolItem[];
  actualRtp: number; // e.g. 0.92
  minPrice: number;
  maxPrice: number;
  coverImage: string;
}

export const TARGET_RTP = 0.92;

export const CASE_DEFINITIONS: CaseDefinition[] = [
  {
    id: "starter",
    name: "Стартовий кейс",
    subtitle: "Ідеальний старт із м'якою просадкою та шансом на x4",
    price: 150,
    tier: "budget",
    accent: "#38bdf8",
    badge: "БЮДЖЕТ",
    targetRtp: TARGET_RTP,
    poolSize: 12,
    icon: "box",
  },
  {
    id: "neon",
    name: "Неоновий кейс",
    subtitle: "Пістолети, ПП та яскраві фініші для швидких спінів",
    price: 350,
    tier: "budget",
    accent: "#a855f7",
    badge: "ХІТ",
    categories: ["pistols", "smgs", "rifles"],
    targetRtp: TARGET_RTP,
    poolSize: 12,
    icon: "bolt",
  },
  {
    id: "operative",
    name: "Оперативний кейс",
    subtitle: "Збалансований мікс гвинтівок і снайперок",
    price: 750,
    tier: "mid",
    accent: "#10b981",
    badge: "БАЛАНС",
    categories: ["rifles", "snipers", "pistols"],
    targetRtp: TARGET_RTP,
    poolSize: 14,
    icon: "shield",
  },
  {
    id: "sniper",
    name: "Снайперський кейс",
    subtitle: "Фокус на AWP, SSG 08 та дальнобійних шедеврах",
    price: 1500,
    tier: "mid",
    accent: "#f59e0b",
    badge: "AWP / SSG",
    categories: ["snipers", "rifles"],
    targetRtp: TARGET_RTP,
    poolSize: 14,
    icon: "scope",
  },
  {
    id: "cyber-elite",
    name: "Кібер-еліта",
    subtitle: "Преміум гвинтівки та топові пістолети для великої гри",
    price: 3000,
    tier: "premium",
    accent: "#ec4899",
    badge: "ПРЕМІУМ",
    categories: ["rifles", "snipers", "pistols"],
    targetRtp: TARGET_RTP,
    poolSize: 14,
    icon: "crown",
  },
  {
    id: "knife-vault",
    name: "Ножовий кейс ★",
    subtitle: "Шанс вибити колекційний ніж із чесними шансами",
    price: 7500,
    tier: "premium",
    accent: "#ef4444",
    badge: "НОЖІ ★",
    categories: ["knives", "rifles", "snipers"],
    targetRtp: TARGET_RTP,
    poolSize: 14,
    icon: "blade",
  },
  {
    id: "glove-box",
    name: "Рукавичковий кейс ★",
    subtitle: "Ексклюзивні рукавички та рідкісні скіни вищого класу",
    price: 12000,
    tier: "elite",
    accent: "#f97316",
    badge: "РУКАВИЧКИ ★",
    categories: ["gloves", "knives", "rifles"],
    targetRtp: TARGET_RTP,
    poolSize: 14,
    icon: "glove",
  },
  {
    id: "imperial",
    name: "Імперський кейс ★",
    subtitle: "Найдорожчі ножі, рукавички та джекпоти симулятора",
    price: 20000,
    tier: "elite",
    accent: "#eab308",
    badge: "ТОП ЛЕГЕНД",
    categories: ["knives", "gloves", "snipers", "rifles"],
    targetRtp: TARGET_RTP,
    poolSize: 14,
    icon: "diamond",
  },
];

function isValidMarketSkin(s: MarketSkin): boolean {
  return (
    Boolean(s.id) &&
    Boolean(s.name) &&
    Boolean(s.weapon) &&
    typeof s.price === "number" &&
    Number.isFinite(s.price) &&
    s.price > 0 &&
    typeof s.image === "string" &&
    s.image.includes("steamstatic.com")
  );
}

function dedupeByWeaponName(items: MarketSkin[]): MarketSkin[] {
  const seen = new Set<string>();
  const result: MarketSkin[] = [];
  for (const item of items) {
    const key = `${item.weapon}|${item.name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function pickEvenly<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  if (count <= 0) return [];
  if (count === 1) return [items[0]];
  const result: T[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.round((i * (items.length - 1)) / (count - 1));
    result.push(items[idx]);
  }
  return result;
}

/**
 * Deterministic seeded sort helper so every case always contains the same
 * curated lineup for all users and tests.
 */
function seededOrder(items: MarketSkin[], seedText: string): MarketSkin[] {
  let seed = 0;
  for (let i = 0; i < seedText.length; i++) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return [...items].sort((a, b) => {
    const hash = (id: string) => {
      let h = seed;
      for (let i = 0; i < id.length; i++) {
        h = (h * 33 ^ id.charCodeAt(i)) >>> 0;
      }
      return h;
    };
    return hash(a.id) - hash(b.id);
  });
}

function selectTieredSkins(
  candidates: MarketSkin[],
  casePrice: number,
  poolSize: number,
  seedId: string,
): MarketSkin[] {
  const unique = dedupeByWeaponName(seededOrder(candidates, seedId)).sort(
    (a, b) => a.price - b.price,
  );

  // 4 balanced bands relative to casePrice:
  // - common (0.35x .. 0.72x): soft misses
  // - mid    (0.80x .. 1.35x): close to break-even
  // - rare   (1.50x .. 3.00x): exciting win
  // - jackpot(3.20x .. 10.0x): huge hype drop
  const bands: [number, number, number][] = [
    [0.35, 0.72, Math.max(4, Math.round(poolSize * 0.36))],
    [0.8, 1.35, Math.max(3, Math.round(poolSize * 0.28))],
    [1.5, 3.0, Math.max(2, Math.round(poolSize * 0.22))],
    [3.2, 10.0, Math.max(2, poolSize - Math.round(poolSize * 0.86))],
  ];

  const chosen: MarketSkin[] = [];
  const usedIds = new Set<string>();

  for (const [minMul, maxMul, targetCount] of bands) {
    const bandItems = unique.filter(
      (s) =>
        !usedIds.has(s.id) &&
        s.price >= casePrice * minMul &&
        s.price <= casePrice * maxMul,
    );
    const picked = pickEvenly(bandItems, targetCount);
    for (const item of picked) {
      usedIds.add(item.id);
      chosen.push(item);
    }
  }

  // Fallback fill if a niche category had fewer skins in a band
  if (chosen.length < poolSize) {
    const remaining = unique.filter(
      (s) => !usedIds.has(s.id) && s.price >= casePrice * 0.3 && s.price <= casePrice * 12,
    );
    const extra = pickEvenly(remaining, poolSize - chosen.length);
    for (const item of extra) {
      usedIds.add(item.id);
      chosen.push(item);
    }
  }

  return chosen.sort((a, b) => a.price - b.price);
}

/**
 * Computes strictly positive drop probabilities via exponential tilting so
 * expected value E[price] matches targetRtp * casePrice (default 92% RTP)
 * while keeping pricier items progressively rarer.
 */
export function solveRtpProbabilities(
  items: MarketSkin[],
  casePrice: number,
  targetRtp = TARGET_RTP,
): number[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [1];

  const targetEv = casePrice * targetRtp;
  const prices = items.map((i) => i.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);

  // If the entire pool sits on one side of targetEv, fall back to inverse-price weights
  if (minPrice >= targetEv || maxPrice <= targetEv) {
    const raw = prices.map((p) => 1 / Math.max(1, Math.pow(p / casePrice, 1.4)));
    const sum = raw.reduce((a, b) => a + b, 0);
    return raw.map((w) => w / sum);
  }

  // Smooth baseline weighting: cheaper skins naturally appear more often
  const baseWeights = prices.map((p) => 1 / Math.max(0.15, Math.pow(p / casePrice, 1.25)));
  const normPrices = prices.map((p) => p / casePrice);

  const computeProbs = (lambda: number): { probs: number[]; ev: number } => {
    const rawLog = normPrices.map((np, idx) => Math.log(baseWeights[idx]) + lambda * np);
    const maxLog = Math.max(...rawLog);
    const exps = rawLog.map((v) => Math.exp(Math.max(-60, v - maxLog)));
    const sum = exps.reduce((a, b) => a + b, 0);
    const probs = exps.map((e) => e / sum);
    const ev = probs.reduce((acc, pr, idx) => acc + pr * prices[idx], 0);
    return { probs, ev };
  };

  // Binary search on lambda because E[price] is strictly increasing in lambda
  let lo = -12;
  let hi = 12;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    const { ev } = computeProbs(mid);
    if (ev < targetEv) lo = mid;
    else hi = mid;
  }

  return computeProbs((lo + hi) / 2).probs;
}

export function isRareCaseDrop(item: { price: number; category?: string }, casePrice: number): boolean {
  return (
    item.price >= casePrice * 1.8 ||
    item.category === "knives" ||
    item.category === "gloves"
  );
}

function getTierLabel(price: number, casePrice: number): CasePoolItem["tierLabel"] {
  const ratio = price / casePrice;
  if (ratio >= 3.0) return "Джекпот";
  if (ratio >= 1.5) return "Рідкісний";
  if (ratio >= 0.8) return "Середній";
  return "Звичайний";
}

export function buildCase(
  definition: CaseDefinition,
  allMarketSkins: MarketSkin[],
): BuiltCase {
  const valid = allMarketSkins.filter(isValidMarketSkin);

  let poolCandidates = valid;
  if (definition.categories && definition.categories.length > 0) {
    const catSet = new Set(definition.categories);
    const filtered = valid.filter((s) => catSet.has(s.category));
    // Ensure we always have enough low-value items for a real 92% RTP
    if (filtered.some((s) => s.price < definition.price * 0.8)) {
      poolCandidates = filtered;
    } else {
      const fillers = valid.filter(
        (s) => s.price >= definition.price * 0.35 && s.price <= definition.price * 0.9,
      );
      poolCandidates = [...filtered, ...fillers];
    }
  }

  const selected = selectTieredSkins(
    poolCandidates,
    definition.price,
    definition.poolSize,
    definition.id,
  );
  const probs = solveRtpProbabilities(selected, definition.price, definition.targetRtp);

  const items: CasePoolItem[] = selected
    .map((skin, idx) => {
      const probability = probs[idx] ?? 0;
      return {
        ...skin,
        probability,
        chancePercent: Math.round(probability * 10000) / 100,
        isRare: isRareCaseDrop(skin, definition.price),
        tierLabel: getTierLabel(skin.price, definition.price),
      };
    })
    .sort((a, b) => b.price - a.price);

  const actualRtp =
    items.reduce((acc, item) => acc + item.probability * item.price, 0) / definition.price;

  const prices = items.map((i) => i.price);
  const coverImage = `/images/cases/${definition.id}.jpg`;

  return {
    definition,
    items,
    actualRtp,
    minPrice: prices.length > 0 ? Math.min(...prices) : 0,
    maxPrice: prices.length > 0 ? Math.max(...prices) : 0,
    coverImage,
  };
}

export function buildAllCases(allMarketSkins: MarketSkin[]): BuiltCase[] {
  return CASE_DEFINITIONS.map((def) => buildCase(def, allMarketSkins));
}

function cryptoRandom(): number {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] / (0xffffffff + 1);
  }
  return Math.random();
}

export function rollCaseItem(items: CasePoolItem[], rng: () => number = cryptoRandom): CasePoolItem {
  if (items.length === 0) {
    throw new Error("Case pool is empty");
  }
  const r = rng();
  let cumulative = 0;
  for (const item of items) {
    cumulative += item.probability;
    if (r <= cumulative) {
      return item;
    }
  }
  return items[items.length - 1];
}

export function buildReelItems(
  pool: CasePoolItem[],
  winner: CasePoolItem,
  length = 42,
  winnerIndex = 34,
): CasePoolItem[] {
  const strip: CasePoolItem[] = [];
  for (let i = 0; i < length; i++) {
    if (i === winnerIndex) {
      strip.push(winner);
    } else {
      // Visual variety across the roulette strip
      const idx = Math.floor(cryptoRandom() * pool.length);
      strip.push(pool[idx]);
    }
  }
  return strip;
}
