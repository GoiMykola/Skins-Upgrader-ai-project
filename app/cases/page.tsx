"use client";

/* eslint-disable @next/next/no-img-element */
import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { LiveDropsTicker } from "@/components/live-drops-ticker";
import { formatCoins, type MarketSkin } from "@/app/data";
import {
  buildAllCases,
  buildReelItems,
  rollCaseItem,
  type BuiltCase,
  type CasePoolItem,
  type CaseTier,
} from "@/lib/cases-engine";
import {
  getStoredBalance,
  updateStoredBalance,
  addSkinToInventory,
  removeSkinFromInventory,
} from "@/lib/inventory-storage";
import { addLiveDrop } from "@/lib/live-drops-storage";
import { getCurrentUser } from "@/lib/auth-storage";
import { logGameRound } from "@/lib/game-history-storage";
import { triggerConfetti, playJackpotSound } from "@/lib/confetti";
import { playClickSound, playTickSound, playWinSound, playLossSound } from "@/lib/sound-fx";
import { sanitizeImageUrl } from "@/lib/safe-url";

const MULTI_COUNTS = [1, 2, 3, 4, 5] as const;
const REEL_LENGTH = 42;
const WINNER_INDEX = 34;
const CARD_WIDTH = 136; // px
const CARD_GAP = 10; // px
const STEP_PX = CARD_WIDTH + CARD_GAP;

type OpenedDrop = {
  instanceId: string;
  item: CasePoolItem;
  sold: boolean;
};

type ReelLane = {
  id: number;
  items: CasePoolItem[];
  winner: CasePoolItem;
  jitterPx: number;
};

const TIER_FILTERS: { id: "all" | CaseTier; label: string }[] = [
  { id: "all", label: "Всі кейси" },
  { id: "budget", label: "Бюджет" },
  { id: "mid", label: "Середні" },
  { id: "premium", label: "Преміум" },
  { id: "elite", label: "Еліта ★" },
];

function getTierBadgeClasses(label: CasePoolItem["tierLabel"]): string {
  switch (label) {
    case "Джекпот":
      return "border-amber-400/50 bg-amber-500/20 text-amber-300";
    case "Рідкісний":
      return "border-rose-400/45 bg-rose-500/15 text-rose-300";
    case "Середній":
      return "border-emerald-400/40 bg-emerald-500/15 text-emerald-300";
    default:
      return "border-white/10 bg-white/[0.05] text-slate-400";
  }
}

export default function CasesPage() {
  const [marketSkins, setMarketSkins] = useState<MarketSkin[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [balance, setBalance] = useState(1500);
  const [tierFilter, setTierFilter] = useState<"all" | CaseTier>("all");

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [openCount, setOpenCount] = useState<number>(1);
  const [isOpening, setIsOpening] = useState(false);
  const [isSpinActive, setIsSpinActive] = useState(false);
  const [lanes, setLanes] = useState<ReelLane[]>([]);
  const [results, setResults] = useState<OpenedDrop[] | null>(null);
  const [lastTotalCost, setLastTotalCost] = useState(0);
  const [showResultModal, setShowResultModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setBalance(getStoredBalance());
    });

    const handleBal = (e: CustomEvent<number>) => {
      if (typeof e.detail === "number") setBalance(e.detail);
    };
    window.addEventListener("goi-balance-updated", handleBal as EventListener);

    fetch("/api/market")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: MarketSkin[]) => {
        if (!active) return;
        setMarketSkins(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "Не вдалося завантажити базу скінів");
        setLoading(false);
      });

    return () => {
      active = false;
      window.removeEventListener("goi-balance-updated", handleBal as EventListener);
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
      if (tickTimerRef.current) clearInterval(tickTimerRef.current);
    };
  }, []);

  const allCases = useMemo<BuiltCase[]>(() => {
    if (marketSkins.length === 0) return [];
    return buildAllCases(marketSkins);
  }, [marketSkins]);

  const filteredCases = useMemo(() => {
    if (tierFilter === "all") return allCases;
    return allCases.filter((c) => c.definition.tier === tierFilter);
  }, [allCases, tierFilter]);

  const activeCase = useMemo(
    () => allCases.find((c) => c.definition.id === selectedCaseId) ?? null,
    [allCases, selectedCaseId],
  );

  const totalCost = activeCase ? activeCase.definition.price * openCount : 0;

  const finalizeDrops = (targetCase: BuiltCase, winners: CasePoolItem[], spent: number) => {
    const user = getCurrentUser();
    const nickname = user?.nickname || "Гість";

    const opened: OpenedDrop[] = winners.map((item) => {
      const saved = addSkinToInventory({
        name: item.name,
        weapon: item.weapon,
        price: item.price,
        image: item.image,
        rarity: item.rarityUk || item.rarity || "Рідкісне",
        accent: item.rarityColor || targetCase.definition.accent,
        wear: "Прямо із заводу",
        floatValue: Number((0.01 + Math.random() * 0.06).toFixed(4)),
      });

      addLiveDrop({
        player: nickname,
        item: `${item.weapon} | ${item.name}`,
        price: item.price,
        type: "upgrade",
        accent: item.rarityColor || targetCase.definition.accent,
        rarity: item.rarityUk || item.rarity,
      });

      return {
        instanceId: saved.instanceId,
        item,
        sold: false,
      };
    });

    const totalWon = winners.reduce((acc, w) => acc + w.price, 0);
    const hasRare = winners.some((w) => w.isRare);

    logGameRound({
      sourceSkin: targetCase.definition.name,
      targetSkin: winners.length === 1 ? `${winners[0].weapon} | ${winners[0].name}` : `${winners.length} скінів`,
      outcome: totalWon >= spent ? "win" : "loss",
      stake: spent,
      prize: totalWon,
      chance: 92,
      multiplier: Math.round((totalWon / Math.max(1, spent)) * 100) / 100,
    });

    if (hasRare) {
      playJackpotSound();
      triggerConfetti();
    } else if (totalWon >= spent) {
      playWinSound();
    } else {
      playLossSound();
    }

    setLastTotalCost(spent);
    setResults(opened);
    setShowResultModal(true);
    setIsOpening(false);
    setIsSpinActive(false);
  };

  const handleOpenCase = (fast: boolean) => {
    if (!activeCase || isOpening) return;
    setErrorMsg(null);

    const cost = activeCase.definition.price * openCount;
    const currentBalance = getStoredBalance();
    if (currentBalance < cost) {
      playLossSound();
      setErrorMsg(
        `Недостатньо балансу! Потрібно ${formatCoins(cost)} GC, у тебе ${formatCoins(currentBalance)} GC.`,
      );
      return;
    }

    playClickSound();
    const newBal = updateStoredBalance(-cost);
    setBalance(newBal);
    setIsOpening(true);
    setShowResultModal(false);

    const winners = Array.from({ length: openCount }, () => rollCaseItem(activeCase.items));

    if (fast) {
      setLanes([]);
      finalizeDrops(activeCase, winners, cost);
      return;
    }

    // Build visual horizontal reels
    const nextLanes: ReelLane[] = winners.map((winner, idx) => ({
      id: Date.now() + idx,
      items: buildReelItems(activeCase.items, winner, REEL_LENGTH, WINNER_INDEX),
      winner,
      jitterPx: Math.round((Math.random() - 0.5) * 44),
    }));

    setLanes(nextLanes);
    setIsSpinActive(false);

    // Trigger CSS transition on the next animation frame
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setIsSpinActive(true);
      });
    });

    let ticks = 0;
    tickTimerRef.current = setInterval(() => {
      ticks++;
      if (ticks <= 16 || ticks % 2 === 0) {
        playTickSound();
      }
      if (ticks >= 28 && tickTimerRef.current) {
        clearInterval(tickTimerRef.current);
      }
    }, 150);

    spinTimerRef.current = setTimeout(() => {
      if (tickTimerRef.current) clearInterval(tickTimerRef.current);
      finalizeDrops(activeCase, winners, cost);
    }, 4600);
  };

  const handleSellOne = (drop: OpenedDrop) => {
    if (drop.sold) return;
    playWinSound();
    removeSkinFromInventory(drop.instanceId);
    const newBal = updateStoredBalance(drop.item.price);
    setBalance(newBal);
    setResults((prev) =>
      prev ? prev.map((d) => (d.instanceId === drop.instanceId ? { ...d, sold: true } : d)) : prev,
    );
  };

  const handleSellAllUnsold = () => {
    if (!results) return;
    const unsold = results.filter((d) => !d.sold);
    if (unsold.length === 0) return;
    playWinSound();
    let refund = 0;
    for (const d of unsold) {
      removeSkinFromInventory(d.instanceId);
      refund += d.item.price;
    }
    const newBal = updateStoredBalance(refund);
    setBalance(newBal);
    setResults(results.map((d) => ({ ...d, sold: true })));
  };

  const totalResultValue = results ? results.reduce((acc, r) => acc + r.item.price, 0) : 0;
  const unsoldRefund = results
    ? results.filter((r) => !r.sold).reduce((acc, r) => acc + r.item.price, 0)
    : 0;
  const profitDelta = totalResultValue - lastTotalCost;
  const hasRareResult = results ? results.some((r) => r.item.isRare) : false;

  return (
    <div className="min-h-screen bg-[#070910] pb-20">
      <LiveDropsTicker />

      <main className="mx-auto max-w-[1760px] px-4 pt-6 sm:px-6 lg:px-8 xl:px-10">
        {!activeCase ? (
          <>
            {/* Шапка каталогу кейсів */}
            <section className="relative mb-8 overflow-hidden rounded-3xl border border-amber-500/25 bg-[#0e111a] p-6 sm:p-8 shadow-2xl">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 12% 50%, rgba(245, 158, 11, 0.2), transparent 48%), radial-gradient(circle at 88% 30%, rgba(16, 185, 129, 0.16), transparent 46%)",
                }}
              />
              <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <span className="size-1.5 rounded-full bg-amber-400" />
                    ЧЕСТНА ЕКОНОМІКА · RTP 92%
                  </span>
                  <h1 className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white">
                    Кейси CS2
                  </h1>
                  <p className="mt-2 max-w-2xl text-sm text-slate-400">
                    8 збалансованих кейсів на реальній базі скінів. Відкривай по 1–5 штук,
                    дивись точні шанси кожного дропу, а на рідкісних випадах лови конфетті!
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {TIER_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        playClickSound();
                        setTierFilter(f.id);
                      }}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide transition cursor-pointer ${
                        tierFilter === f.id
                          ? "border-emerald-400 bg-emerald-500 text-[#04140d]"
                          : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {loading ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-80 animate-pulse rounded-3xl border border-white/[0.06] bg-[#0c1018]"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center text-sm text-rose-300">
                Помилка завантаження кейсів: {loadError}
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredCases.map((built) => {
                  const { definition } = built;
                  const coverSrc = sanitizeImageUrl(built.coverImage);
                  return (
                    <button
                      key={definition.id}
                      type="button"
                      onClick={() => {
                        playClickSound();
                        setSelectedCaseId(definition.id);
                        setLanes([]);
                        setResults(null);
                        setErrorMsg(null);
                      }}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0c101a] p-5 text-left transition duration-200 hover:-translate-y-1 hover:border-white/25 cursor-pointer"
                      style={{
                        boxShadow: `0 0 0 1px rgba(255,255,255,0.02), 0 12px 36px -18px ${definition.accent}55`,
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-20 right-0 size-48 rounded-full opacity-20 blur-3xl transition-opacity group-hover:opacity-35"
                        style={{ backgroundColor: definition.accent }}
                      />

                      <div className="relative flex items-center justify-between gap-2">
                        <span
                          className="rounded-lg border px-2.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest"
                          style={{
                            borderColor: `${definition.accent}55`,
                            backgroundColor: `${definition.accent}20`,
                            color: definition.accent,
                          }}
                        >
                          {definition.badge}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          RTP {(built.actualRtp * 100).toFixed(1)}%
                        </span>
                      </div>

                      <div className="relative my-4 flex h-44 items-center justify-center overflow-hidden rounded-2xl bg-[#0c101a]">
                        {coverSrc && (
                          <img
                            src={coverSrc}
                            alt={definition.name}
                            className="h-full w-full object-contain mix-blend-lighten transition-transform duration-300 group-hover:scale-110"
                          />
                        )}
                      </div>

                      <div className="relative">
                        <h2 className="text-lg font-black text-white">{definition.name}</h2>
                        <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                          {definition.subtitle}
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3.5">
                          <div>
                            <span className="block text-[10px] font-bold uppercase text-slate-500">
                              Дроп
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-300">
                              {formatCoins(built.minPrice)} – {formatCoins(built.maxPrice)} GC
                            </span>
                          </div>
                          <span className="rounded-xl bg-emerald-500 px-3.5 py-2 font-mono text-xs font-black text-[#04140d] shadow-md shadow-emerald-500/20 transition group-hover:bg-emerald-400">
                            {formatCoins(definition.price)} GC
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* СТОРІНКА ВІДКРИТТЯ КОНКРЕТНОГО КЕЙСУ */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                disabled={isOpening}
                onClick={() => {
                  playClickSound();
                  setSelectedCaseId(null);
                  setLanes([]);
                  setResults(null);
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-4 py-2 text-xs font-bold text-slate-200 transition disabled:opacity-40 cursor-pointer"
              >
                ← Усі кейси
              </button>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono font-bold text-slate-300">
                  RTP: <strong className="text-emerald-400">{(activeCase.actualRtp * 100).toFixed(2)}%</strong>
                </span>
                <span className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono font-bold text-slate-300">
                  Баланс: <strong className="text-emerald-400">{formatCoins(balance)} GC</strong>
                </span>
              </div>
            </div>

            {/* Панель кейсу + Рулетка */}
            <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#0b0f18] p-5 sm:p-7 shadow-2xl">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-white/[0.07] pb-5">
                <div>
                  <span
                    className="inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest"
                    style={{
                      borderColor: `${activeCase.definition.accent}55`,
                      backgroundColor: `${activeCase.definition.accent}20`,
                      color: activeCase.definition.accent,
                    }}
                  >
                    {activeCase.definition.badge}
                  </span>
                  <h1 className="mt-1.5 text-2xl sm:text-3xl font-black text-white">
                    {activeCase.definition.name}
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">{activeCase.definition.subtitle}</p>
                </div>

                {/* Вибір кількості кейсів x1..x5 */}
                <div className="flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-black/40 p-1.5">
                  {MULTI_COUNTS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={isOpening}
                      onClick={() => {
                        playClickSound();
                        setOpenCount(cnt);
                        setErrorMsg(null);
                      }}
                      className={`min-w-[44px] rounded-xl px-3 py-2 font-mono text-xs font-black transition cursor-pointer disabled:opacity-40 ${
                        openCount === cnt
                          ? "bg-emerald-500 text-[#04140d] shadow-md shadow-emerald-500/25"
                          : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
                      }`}
                    >
                      x{cnt}
                    </button>
                  ))}
                </div>
              </div>

              {errorMsg && (
                <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300">
                  {errorMsg}{" "}
                  <Link href="/topup" className="underline text-amber-300 ml-1">
                    Поповнити баланс →
                  </Link>
                </div>
              )}

              {/* Рулетка */}
              <div className="my-6 space-y-3">
                {lanes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#070a10] py-10 px-4 text-center">
                    {sanitizeImageUrl(activeCase.coverImage) && (
                      <img
                        src={sanitizeImageUrl(activeCase.coverImage)}
                        alt={activeCase.definition.name}
                        className="h-44 rounded-2xl object-contain mix-blend-lighten"
                      />
                    )}
                    <p className="mt-3 text-xs font-bold text-slate-400">
                      Натисни «Відкрити» для анімації рулетки або «Швидке відкриття» для миттєвого дропу
                    </p>
                  </div>
                ) : (
                  lanes.map((lane) => {
                    const targetTranslateX = -(WINNER_INDEX * STEP_PX + CARD_WIDTH / 2 + lane.jitterPx);
                    return (
                      <div
                        key={lane.id}
                        className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#06090f] py-3"
                      >
                        {/* Центральна лінія-покажчик */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-[3px] -translate-x-1/2 bg-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.9)]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-[#06090f] to-transparent"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-[#06090f] to-transparent"
                        />

                        <div
                          className="flex"
                          style={{
                            marginLeft: "50%",
                            gap: `${CARD_GAP}px`,
                            transform: isSpinActive
                              ? `translate3d(${targetTranslateX}px, 0, 0)`
                              : "translate3d(0px, 0, 0)",
                            transition: isSpinActive
                              ? "transform 4.5s cubic-bezier(0.12, 0.85, 0.14, 1)"
                              : "none",
                          }}
                        >
                          {lane.items.map((item, idx) => {
                            const safeImg = sanitizeImageUrl(item.image);
                            return (
                              <div
                                key={`${lane.id}-${idx}`}
                                className="flex shrink-0 flex-col justify-between rounded-xl border bg-[#0d121d] p-2.5"
                                style={{
                                  width: `${CARD_WIDTH}px`,
                                  borderColor: item.isRare
                                    ? `${item.rarityColor || "#f59e0b"}88`
                                    : "rgba(255,255,255,0.08)",
                                  borderBottomWidth: "3px",
                                  borderBottomColor: item.rarityColor || "#10b981",
                                }}
                              >
                                <div className="flex h-16 items-center justify-center">
                                  {safeImg && (
                                    <img
                                      src={safeImg}
                                      alt={item.name}
                                      className="h-14 w-full object-contain"
                                    />
                                  )}
                                </div>
                                <p className="mt-1 truncate text-[10px] font-bold text-slate-400">
                                  {item.weapon}
                                </p>
                                <p className="truncate text-[11px] font-black text-white">
                                  {item.name}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Кнопки відкриття */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isOpening || balance < totalCost}
                  onClick={() => handleOpenCase(false)}
                  className="rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 px-8 py-4 text-sm font-black uppercase tracking-wide text-[#04140d] shadow-lg shadow-emerald-500/25 transition active:scale-95 disabled:opacity-40 cursor-pointer"
                >
                  {isOpening
                    ? "Відкриваємо..."
                    : `Відкрити (${openCount}×) · ${formatCoins(totalCost)} GC`}
                </button>
                <button
                  type="button"
                  disabled={isOpening || balance < totalCost}
                  onClick={() => handleOpenCase(true)}
                  className="rounded-2xl border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 px-6 py-4 text-sm font-black uppercase tracking-wide text-amber-300 shadow-lg shadow-amber-500/15 transition active:scale-95 disabled:opacity-40 cursor-pointer"
                >
                  ⚡ Швидке відкриття
                </button>
              </div>
            </section>

            {/* Вміст кейсу і точні шанси */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#0b0f18] p-5 sm:p-7">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-4">
                <div>
                  <h2 className="text-xl font-black text-white">
                    Вміст кейсу ({activeCase.items.length} скінів)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Кожен відсоток розрахований автоматично під чесний RTP{" "}
                    {(activeCase.actualRtp * 100).toFixed(2)}%
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-slate-400">
                  Рідкий дроп (конфетті): ≥ {formatCoins(Math.round(activeCase.definition.price * 1.8))} GC або ★
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
                {activeCase.items.map((item) => {
                  const safeImg = sanitizeImageUrl(item.image);
                  const mult = (item.price / activeCase.definition.price).toFixed(2);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border bg-[#0e131e] p-3"
                      style={{
                        borderColor: item.isRare
                          ? `${item.rarityColor || "#f59e0b"}66`
                          : "rgba(255,255,255,0.08)",
                        borderBottomWidth: "3px",
                        borderBottomColor: item.rarityColor || "#10b981",
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase ${getTierBadgeClasses(item.tierLabel)}`}
                        >
                          {item.tierLabel}
                        </span>
                        <span className="font-mono text-[10px] font-black text-emerald-300">
                          {item.chancePercent.toFixed(item.chancePercent < 1 ? 2 : 1)}%
                        </span>
                      </div>

                      <div className="my-2 flex h-20 items-center justify-center">
                        {safeImg && (
                          <img
                            src={safeImg}
                            alt={item.name}
                            className="h-18 w-full object-contain"
                          />
                        )}
                      </div>

                      <div>
                        <p className="truncate text-[10px] font-bold uppercase text-slate-400">
                          {item.weapon}
                        </p>
                        <p className="truncate text-xs font-black text-white">{item.name}</p>
                        <div className="mt-1.5 flex items-center justify-between">
                          <span className="font-mono text-xs font-black text-emerald-400">
                            {formatCoins(item.price)} GC
                          </span>
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            ×{mult}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* МОДАЛКА РЕЗУЛЬТАТУ ВІДКРИТТЯ */}
      {showResultModal && results && activeCase && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in"
          onClick={() => setShowResultModal(false)}
        >
          <div
            className="w-full max-w-3xl rounded-3xl border border-white/15 bg-[#0b0f18] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center">
              <span
                className={`inline-block rounded-full border px-3 py-1 font-mono text-[10px] font-black uppercase tracking-widest ${
                  hasRareResult
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                    : profitDelta >= 0
                      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                {hasRareResult
                  ? "🎉 РІДКИЙ ДРОП!"
                  : profitDelta >= 0
                    ? "ВИГІДНЕ ВІДКРИТТЯ!"
                    : "РЕЗУЛЬТАТ ВІДКРИТТЯ"}
              </span>
              <h3 className="mt-2 text-2xl font-black text-white">
                {activeCase.definition.name} (×{results.length})
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Витрачено:{" "}
                <strong className="font-mono text-white">{formatCoins(lastTotalCost)} GC</strong>
                <span className="mx-2 text-slate-600">·</span>
                Випало на:{" "}
                <strong className="font-mono text-emerald-400">
                  {formatCoins(totalResultValue)} GC
                </strong>
                <span className="mx-2 text-slate-600">·</span>
                <strong
                  className={`font-mono ${profitDelta >= 0 ? "text-emerald-400" : "text-rose-400"}`}
                >
                  {profitDelta >= 0 ? `+${formatCoins(profitDelta)}` : formatCoins(profitDelta)} GC
                </strong>
              </p>
            </div>

            <div className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {results.map((drop) => {
                const safeImg = sanitizeImageUrl(drop.item.image);
                return (
                  <div
                    key={drop.instanceId}
                    className={`flex flex-col justify-between rounded-2xl border p-3 text-center ${
                      drop.sold
                        ? "border-white/5 bg-white/[0.02] opacity-60"
                        : "bg-[#0e131e]"
                    }`}
                    style={
                      !drop.sold
                        ? {
                            borderColor: drop.item.isRare
                              ? `${drop.item.rarityColor || "#f59e0b"}88`
                              : "rgba(255,255,255,0.12)",
                            borderBottomWidth: "3px",
                            borderBottomColor: drop.item.rarityColor || "#10b981",
                          }
                        : undefined
                    }
                  >
                    <div className="flex h-20 items-center justify-center">
                      {safeImg && (
                        <img
                          src={safeImg}
                          alt={drop.item.name}
                          className="h-18 w-full object-contain"
                        />
                      )}
                    </div>
                    <p className="mt-1 truncate text-[10px] font-bold text-slate-400">
                      {drop.item.weapon}
                    </p>
                    <p className="truncate text-xs font-black text-white">{drop.item.name}</p>
                    <p className="mt-1 font-mono text-xs font-black text-emerald-400">
                      {formatCoins(drop.item.price)} GC
                    </p>
                    <button
                      type="button"
                      disabled={drop.sold}
                      onClick={() => handleSellOne(drop)}
                      className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.05] hover:bg-amber-500/20 hover:text-amber-300 py-1.5 text-[10px] font-black transition disabled:opacity-50 cursor-pointer"
                    >
                      {drop.sold ? "Продано ✓" : "Продати"}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {unsoldRefund > 0 && (
                <button
                  type="button"
                  onClick={handleSellAllUnsold}
                  className="rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-5 py-2.5 text-xs font-black text-amber-300 transition cursor-pointer"
                >
                  Продати всі (+{formatCoins(unsoldRefund)} GC)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowResultModal(false);
                }}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-6 py-2.5 text-xs font-black text-[#04140d] transition cursor-pointer"
              >
                В інвентар / Продовжити
              </button>
              <Link
                href="/inventory"
                className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-5 py-2.5 text-xs font-bold text-slate-200 transition"
              >
                До інвентарю →
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
