"use client";

/* eslint-disable @next/next/no-img-element */
import { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import type { Skin, MarketSkin } from "@/app/data";
import { addLiveDrop } from "@/lib/live-drops-storage";
import { triggerConfetti, playJackpotSound } from "@/lib/confetti";
import { logGameRound } from "@/lib/game-history-storage";
import { getCurrentUser } from "@/lib/auth-storage";
import { formatCoins, skins, marketSkinToSkin } from "@/app/data";
import { sanitizeImageUrl } from "@/lib/safe-url";
import SkinArt from "@/app/components/skin-art";
import {
  playClickSound,
  playTickSound,
  playHeartbeatSound,
  playTensionTickSound,
  playWinSound,
  playLossSound,
  toggleMute,
  isMuted,
} from "@/lib/sound-fx";
import {
  getStoredInventory,
  getStoredBalance,
  updateStoredBalance,
  replaceMultipleSkinsInInventory,
  type InventoryItem,
} from "@/lib/inventory-storage";

type SpinMode = "fast" | "normal" | "long" | "suspense";

interface SpinConfig {
  label: string;
  spins: number;
  duration: number;
  description: string;
}

const SPIN_CONFIGS: Record<SpinMode, SpinConfig> = {
  fast: {
    label: "Швидка",
    spins: 3,
    duration: 1600,
    description: "Миттєвий розіграш за 1.6 с",
  },
  normal: {
    label: "Звичайна",
    spins: 6,
    duration: 3800,
    description: "Класичне обертання з плавним гальмуванням",
  },
  long: {
    label: "Довга",
    spins: 10,
    duration: 6400,
    description: "10 обертів із затяжним фіналом",
  },
  suspense: {
    label: "Азартна",
    spins: 8,
    duration: 6200,
    description: "CSPRNG-ентропія + фінальний докат по межі сектора",
  },
};

const MULTIPLIERS = [1.5, 2, 3, 5, 10, 20];

const MARKET_CATEGORIES = [
  { id: "all", label: "Всі" },
  { id: "knives", label: "Ножі ★" },
  { id: "gloves", label: "Рукавички ★" },
  { id: "snipers", label: "Снайперки" },
  { id: "rifles", label: "Гвинтівки" },
  { id: "pistols", label: "Пістолети" },
  { id: "smgs", label: "ПП" },
  { id: "heavy", label: "Важке" },
];

const FALLBACK_IMG =
  "https://community.cloudflare.steamstatic.com/economy/image/-9a81dlWLwJ2UUGcVs_nsVtzdOEdtWwKGZZLQHTxDZ7I56KU0Zwwo4NUX4oFJZEHLbXH5ApeO4YmlhxYQknCRvCo04DEVlxkKgpou-6kejhz2v_Nfz5H_uO1gb-Gw_alIITBhGJf_NZlmOzA-LP5gVO8v11sYmGicY_Dcw43NAyE-gK8lOq5hpO17ZzPyCRj6CR37XfczQv330_07XbHsg/360fx360f";

// Статичні поділки циферблата (48 штрихів), винесені на рівень модуля за Vercel React Best Practices
const WHEEL_TICKS = Array.from({ length: 48 }, (_, i) => {
  const angleDeg = i * 7.5;
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const isMajor = i % 4 === 0;
  const rOuter = 48.2;
  const rInner = isMajor ? 45.2 : 46.5;
  return {
    x1: Math.round((50 + rInner * Math.cos(rad)) * 100) / 100,
    y1: Math.round((50 + rInner * Math.sin(rad)) * 100) / 100,
    x2: Math.round((50 + rOuter * Math.cos(rad)) * 100) / 100,
    y2: Math.round((50 + rOuter * Math.sin(rad)) * 100) / 100,
    isMajor,
  };
});

function DockThumb({
  src,
  weapon,
  name,
  accent,
}: {
  src: string;
  weapon: string;
  name: string;
  accent?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeImageUrl(src);

  if (!safeSrc || failed) {
    return (
      <div className="my-2 flex h-16 items-center justify-center">
        <div
          className="flex flex-col items-center justify-center rounded-xl px-2.5 py-1.5 font-mono text-[10px] font-black uppercase tracking-wider"
          style={{
            backgroundColor: `${accent || "#10b981"}20`,
            color: accent || "#10b981",
            border: `1px solid ${accent || "#10b981"}40`,
          }}
        >
          {weapon.replace("★ ", "").slice(0, 5)}
        </div>
      </div>
    );
  }

  return (
    <div className="my-2 flex h-16 items-center justify-center">
      <img
        src={safeSrc}
        alt={`${weapon} | ${name}`}
        loading="lazy"
        onError={() => setFailed(true)}
        className="max-h-full max-w-full object-contain transition-transform group-hover:scale-105"
      />
    </div>
  );
}

function pluralizeItems(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} предмет`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} предмети`;
  return `${count} предметів`;
}

function getQuantumEntropy(): number {
  if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
    const buffer = new Uint32Array(2);
    window.crypto.getRandomValues(buffer);
    const hi = buffer[0] >>> 5;
    const lo = buffer[1] >>> 6;
    return (hi * 67108864 + lo) / 9007199254740992;
  }
  return Math.random();
}

interface RoundSnapshot {
  skinIds: string[];
  skinsCount: number;
  firstSkinBackup: InventoryItem | null;
  balanceStake: number;
  totalStake: number;
  target: Skin;
  chance: number;
  multiplier: number;
}

export function InteractiveUpgrader() {
  const [userInventory, setUserInventory] = useState<InventoryItem[]>([]);
  const [userBalance, setUserBalance] = useState<number>(1500);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [balanceStake, setBalanceStake] = useState<number>(0);
  const [targetSkin, setTargetSkin] = useState<Skin>(skins[6] || skins[1]);

  const [isSpinning, setIsSpinning] = useState(false);
  const [spinMode, setSpinMode] = useState<SpinMode>("suspense");
  const [isFlipped, setIsFlipped] = useState(false); // Реверс сектора (вгору / вниз)
  const [rotation, setRotation] = useState(0);
  const [spinTransition, setSpinTransition] = useState<string>("none");
  const [outcome, setOutcome] = useState<"win" | "loss" | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [lastRound, setLastRound] = useState<RoundSnapshot | null>(null);
  const [muted, setMuted] = useState(false);
  const [provablyFairSeed, setProvablyFairSeed] = useState<string>("");

  // Фільтри лівого нижнього дока (Мій інвентар)
  const [invSearch, setInvSearch] = useState("");
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [modalInvSearch, setModalInvSearch] = useState("");
  const [modalInvSort, setModalInvSort] = useState<"price_desc" | "price_asc" | "name_asc">("price_desc");

  // Фільтри правого нижнього дока (Прокачати до · 2 246 скінів CS2)
  const [marketSkins, setMarketSkins] = useState<MarketSkin[]>([]);
  const [marketLoading, setMarketLoading] = useState(true);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerCategory, setPickerCategory] = useState("all");
  const [minPriceFilter, setMinPriceFilter] = useState("");
  const [maxPriceFilter, setMaxPriceFilter] = useState("");
  const [pickerSort, setPickerSort] = useState<"price_desc" | "price_asc" | "name_asc">("price_desc");
  const [onlyValidUpgrades, setOnlyValidUpgrades] = useState(true);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const crawlIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const tickIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const marketSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const inv = getStoredInventory();
      setUserInventory(inv);
      setUserBalance(getStoredBalance());
      setMuted(isMuted());

      let initialSelectedId: string | null = inv.length > 0 ? inv[0].instanceId : null;
      try {
        const selectedSourceRaw = localStorage.getItem("goicoins_selected_source");
        if (selectedSourceRaw) {
          const parsed = JSON.parse(selectedSourceRaw);
          const match = inv.find(
            (i) => i.instanceId === parsed.instanceId || (i.finish === parsed.finish && i.name === parsed.name),
          );
          if (match) initialSelectedId = match.instanceId;
          localStorage.removeItem("goicoins_selected_source");
        }
      } catch {}

      setSelectedSourceIds(initialSelectedId ? [initialSelectedId] : []);

      let chosenTarget: Skin = skins[6] || skins[1];
      try {
        const selectedTargetRaw = localStorage.getItem("goicoins_selected_target");
        if (selectedTargetRaw) {
          const parsed = JSON.parse(selectedTargetRaw);
          if (parsed && parsed.name && parsed.price) {
            chosenTarget = parsed;
            localStorage.removeItem("goicoins_selected_target");
          }
        }
      } catch {}

      const initialSourceItem = initialSelectedId ? inv.find((i) => i.instanceId === initialSelectedId) : null;
      if (initialSourceItem && chosenTarget.price <= initialSourceItem.price) {
        const higher = skins.find((s) => s.price >= initialSourceItem.price * 1.35);
        if (higher) chosenTarget = higher;
      }
      setTargetSkin(chosenTarget);
    });

    async function loadMarket() {
      setMarketLoading(true);
      try {
        let text = "";
        let res = await fetch("/data/cs2-market.json");
        if (res.ok) text = await res.text();
        if (!text || text.trim().startsWith("<")) {
          res = await fetch("/api/market");
          if (res.ok) text = await res.text();
        }
        if (text && !text.trim().startsWith("<")) {
          const data = JSON.parse(text);
          if (Array.isArray(data) && data.length > 0) {
            if (active) {
              setMarketSkins(data);
              setMarketLoading(false);
            }
            return;
          }
        }
      } catch {}
      const fallbackList: MarketSkin[] = skins.map((s, idx) => ({
        id: `fb_${s.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}_${idx}`,
        name: s.name,
        weapon: s.weapon,
        fullName: `${s.weapon} | ${s.name}`,
        price: s.price,
        image: s.image,
        category:
          s.category === "knives"
            ? "knives"
            : s.category === "snipers"
              ? "snipers"
              : s.category === "pistols"
                ? "pistols"
                : "rifles",
        rarityUk: s.rarity || "Таємне",
        rarityColor: s.accent || "#eb4b4b",
      }));
      if (active) {
        setMarketSkins(fallbackList);
        setMarketLoading(false);
      }
    }
    loadMarket();

    const handleInvUpdate = (e: CustomEvent<InventoryItem[]>) => {
      if (!e.detail) return;
      setUserInventory(e.detail);
      const validIds = new Set(e.detail.map((item) => item.instanceId));
      setSelectedSourceIds((prev) => prev.filter((id) => validIds.has(id)));
    };

    const handleBalUpdate = (e: CustomEvent<number>) => {
      if (typeof e.detail === "number") {
        setUserBalance(e.detail);
        setBalanceStake((prev) => Math.min(prev, Math.max(0, e.detail)));
      }
    };

    window.addEventListener("goi-inventory-updated", handleInvUpdate as EventListener);
    window.addEventListener("goi-balance-updated", handleBalUpdate as EventListener);

    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (crawlIntervalRef.current) clearInterval(crawlIntervalRef.current);
      if (tickIntervalRef.current) clearInterval(tickIntervalRef.current);
      window.removeEventListener("goi-inventory-updated", handleInvUpdate as EventListener);
      window.removeEventListener("goi-balance-updated", handleBalUpdate as EventListener);
    };
  }, []);

  const selectedSourceItems = useMemo(() => {
    const idSet = new Set(selectedSourceIds);
    return userInventory.filter((item) => idSet.has(item.instanceId));
  }, [userInventory, selectedSourceIds]);

  const modalFilteredInventory = useMemo(() => {
    const q = modalInvSearch.trim().toLowerCase();
    const filtered = q
      ? userInventory.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.weapon.toLowerCase().includes(q),
        )
      : userInventory;
    return [...filtered].sort((a, b) => {
      if (modalInvSort === "price_asc") return a.price - b.price;
      if (modalInvSort === "name_asc") return `${a.weapon} ${a.name}`.localeCompare(`${b.weapon} ${b.name}`);
      return b.price - a.price;
    });
  }, [userInventory, modalInvSearch, modalInvSort]);

  useEffect(() => {
    if (!showInventoryModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowInventoryModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showInventoryModal]);

  const clampedBalanceStake = Math.min(Math.max(0, Math.floor(balanceStake)), userBalance);
  const selectedSkinsSum = useMemo(
    () => selectedSourceItems.reduce((sum, s) => sum + s.price, 0),
    [selectedSourceItems],
  );
  const totalStakePrice = selectedSkinsSum + clampedBalanceStake;
  const primarySourceSkin = selectedSourceItems[0] || null;

  const isNoStake = totalStakePrice <= 0;
  const isDowngrade = isNoStake || targetSkin.price <= totalStakePrice;
  const multiplier = totalStakePrice > 0 ? Math.round((targetSkin.price / totalStakePrice) * 100) / 100 : 0;

  const rawChance = isDowngrade ? 0 : (totalStakePrice / targetSkin.price) * 100 * 0.95;
  const chance = isDowngrade ? 0 : Math.min(95, Math.max(0.5, Math.round(rawChance * 10) / 10));

  const winAngle = (chance / 100) * 360;
  const circleCircumference = 251.33; // 2 * pi * 40
  const winStrokeDash = (winAngle / 360) * circleCircumference;
  const arcBaseRotation = isFlipped ? -90 - winAngle : -90;
  const isSuspense = spinMode === "suspense";
  const currentConfig = SPIN_CONFIGS[spinMode];

  const handleSoundToggle = () => {
    const next = toggleMute();
    setMuted(next);
  };

  const findBestTargetForPrice = (idealPrice: number, minValidPrice: number): Skin | null => {
    const pool = marketSkins.length > 0 ? marketSkins.map(marketSkinToSkin) : skins;
    const validPool = pool.filter((s) => s.price >= minValidPrice * 1.05);
    const searchPool = validPool.length > 0 ? validPool : pool;
    if (searchPool.length === 0) return null;
    return searchPool.reduce((prev, curr) =>
      Math.abs(curr.price - idealPrice) < Math.abs(prev.price - idealPrice) ? curr : prev,
    );
  };

  const handleMultiplierSelect = (mult: number) => {
    if (totalStakePrice <= 0 || isSpinning) return;
    playClickSound();
    const match = findBestTargetForPrice(totalStakePrice * mult, totalStakePrice);
    if (match) setTargetSkin(match);
  };

  const toggleSourceSelection = (item: InventoryItem) => {
    if (isSpinning) return;
    playClickSound();
    setSelectedSourceIds((prev) => {
      const exists = prev.includes(item.instanceId);
      const nextIds = exists ? prev.filter((id) => id !== item.instanceId) : [...prev, item.instanceId];
      const nextSum = userInventory
        .filter((s) => nextIds.includes(s.instanceId))
        .reduce((sum, s) => sum + s.price, 0);
      const nextTotal = nextSum + clampedBalanceStake;
      if (nextTotal > 0 && targetSkin.price <= nextTotal) {
        const autoTarget = findBestTargetForPrice(nextTotal * 1.5, nextTotal);
        if (autoTarget) setTargetSkin(autoTarget);
      }
      return nextIds;
    });
  };

  const handleBalancePercent = (ratio: number) => {
    if (isSpinning) return;
    playClickSound();
    const nextStake = ratio === 0 ? 0 : Math.floor(userBalance * ratio);
    setBalanceStake(nextStake);
    const nextTotal = selectedSkinsSum + nextStake;
    if (nextTotal > 0 && targetSkin.price <= nextTotal) {
      const autoTarget = findBestTargetForPrice(nextTotal * 1.5, nextTotal);
      if (autoTarget) setTargetSkin(autoTarget);
    }
  };

  const handleSelectTargetFromMarket = (item: MarketSkin) => {
    if (isSpinning) return;
    playClickSound();
    setTargetSkin(marketSkinToSkin(item));
  };

  const filteredMarketTargets = useMemo(() => {
    const minP = minPriceFilter.trim() ? Number(minPriceFilter) : null;
    const maxP = maxPriceFilter.trim() ? Number(maxPriceFilter) : null;

    const result = marketSkins.filter((s) => {
      if (onlyValidUpgrades && totalStakePrice > 0 && s.price <= totalStakePrice) {
        return false;
      }
      if (minP !== null && !Number.isNaN(minP) && s.price < minP) return false;
      if (maxP !== null && !Number.isNaN(maxP) && s.price > maxP) return false;
      if (pickerSearch.trim()) {
        const q = pickerSearch.toLowerCase().trim();
        if (!s.fullName.toLowerCase().includes(q) && !s.weapon.toLowerCase().includes(q)) return false;
      }
      if (pickerCategory !== "all" && s.category !== pickerCategory) {
        return false;
      }
      return true;
    });

    result.sort((a, b) => {
      if (pickerSort === "price_desc") return b.price - a.price;
      if (pickerSort === "price_asc") return a.price - b.price;
      return a.fullName.localeCompare(b.fullName);
    });

    return result.slice(0, 80);
  }, [
    marketSkins,
    pickerSearch,
    pickerCategory,
    minPriceFilter,
    maxPriceFilter,
    pickerSort,
    onlyValidUpgrades,
    totalStakePrice,
  ]);

  const filteredUserInventory = useMemo(() => {
    if (!invSearch.trim()) return userInventory;
    const q = invSearch.toLowerCase().trim();
    return userInventory.filter((s) => s.name.toLowerCase().includes(q) || s.weapon.toLowerCase().includes(q));
  }, [userInventory, invSearch]);

  const finishSpin = (isWin: boolean, snapshot: RoundSnapshot) => {
    if (tickIntervalRef.current) clearInterval(tickIntervalRef.current);
    if (crawlIntervalRef.current) clearInterval(crawlIntervalRef.current);
    if (timerRef.current) clearTimeout(timerRef.current);

    setIsSpinning(false);
    setOutcome(isWin ? "win" : "loss");
    setShowResultModal(true);

    const sourceSummaryName =
      snapshot.skinsCount > 1
        ? `${snapshot.skinsCount} скіни${snapshot.balanceStake > 0 ? " + GC" : ""}`
        : snapshot.firstSkinBackup
          ? snapshot.balanceStake > 0
            ? `${snapshot.firstSkinBackup.name} + GC`
            : snapshot.firstSkinBackup.name
          : "Ставка GC";

    if (snapshot.balanceStake > 0) {
      const nextBal = updateStoredBalance(-snapshot.balanceStake);
      setUserBalance(nextBal);
      setBalanceStake(0);
    }

    if (isWin) {
      playWinSound();
      if (snapshot.chance <= 20 || snapshot.target.price >= 30000) {
        triggerConfetti();
        playJackpotSound();
      }

      try {
        logGameRound({
          sourceSkinName: sourceSummaryName,
          sourceSkinPrice: snapshot.totalStake,
          targetSkinName: snapshot.target.name,
          targetSkinPrice: snapshot.target.price,
          targetSkinImage: snapshot.target.image || "",
          chance: Number(snapshot.chance),
          multiplier: Number(snapshot.multiplier),
          outcome: "win",
          profit: snapshot.target.price - snapshot.totalStake,
        });
      } catch {}

      try {
        const u = getCurrentUser();
        addLiveDrop({
          playerName: u?.nickname || "The King Of Goys",
          playerAvatar: u?.avatar || "TH",
          playerRank: u?.rank || "Global Elite",
          weapon: snapshot.target.weapon,
          name: snapshot.target.name,
          price: snapshot.target.price,
          image: snapshot.target.image || "",
          accent: snapshot.target.accent || "#10b981",
          rarity: snapshot.target.rarity || "Таємне",
          chance: `${snapshot.chance}%`,
          multiplier: `×${snapshot.multiplier}`,
        });
      } catch {}

      const updatedInv = replaceMultipleSkinsInInventory(snapshot.skinIds, snapshot.target);
      setUserInventory(updatedInv);
      setSelectedSourceIds(updatedInv[0] ? [updatedInv[0].instanceId] : []);

      if (updatedInv[0]) {
        const nextAuto = findBestTargetForPrice(updatedInv[0].price * 1.5, updatedInv[0].price);
        if (nextAuto) setTargetSkin(nextAuto);
      }
    } else {
      playLossSound();
      try {
        logGameRound({
          sourceSkinName: sourceSummaryName,
          sourceSkinPrice: snapshot.totalStake,
          targetSkinName: snapshot.target.name,
          targetSkinPrice: snapshot.target.price,
          targetSkinImage: snapshot.target.image || "",
          chance: Number(snapshot.chance),
          multiplier: Number(snapshot.multiplier),
          outcome: "loss",
          profit: -snapshot.totalStake,
        });
      } catch {}

      const remaining = replaceMultipleSkinsInInventory(snapshot.skinIds, null);
      setUserInventory(remaining);
      setSelectedSourceIds(remaining[0] ? [remaining[0].instanceId] : []);
    }
  };

  const handleUpgrade = () => {
    if (isSpinning || isDowngrade) return;
    playClickSound();
    setIsSpinning(true);
    setOutcome(null);
    setShowResultModal(false);

    const snapshot: RoundSnapshot = {
      skinIds: selectedSourceItems.map((s) => s.instanceId),
      skinsCount: selectedSourceItems.length,
      firstSkinBackup: primarySourceSkin ? { ...primarySourceSkin } : null,
      balanceStake: clampedBalanceStake,
      totalStake: totalStakePrice,
      target: { ...targetSkin },
      chance,
      multiplier,
    };
    setLastRound(snapshot);

    const randomEntropy = getQuantumEntropy();
    const isWin = randomEntropy * 100 <= chance;
    const hexHash = Array.from({ length: 8 }, () =>
      Math.floor(getQuantumEntropy() * 256)
        .toString(16)
        .padStart(2, "0"),
    ).join("");
    setProvablyFairSeed(`0x${hexHash}`);

    // Кут зупинки з урахуванням реверсу зони виграшу
    let rawAngle: number;
    if (spinMode === "suspense" && getQuantumEntropy() > 0.25) {
      rawAngle = isWin
        ? Math.max(1.5, winAngle - 1.2 - getQuantumEntropy() * 3.5)
        : winAngle + 0.8 + getQuantumEntropy() * 3.5;
    } else if (isWin) {
      const safeMax = Math.max(5, winAngle - 4);
      rawAngle = 3 + getQuantumEntropy() * (safeMax - 3);
    } else {
      const darkSpan = 360 - winAngle - 10;
      rawAngle = winAngle + 6 + getQuantumEntropy() * Math.max(1, darkSpan);
    }

    const targetSectorAngle = isFlipped ? (360 - rawAngle) % 360 : rawAngle;
    const currentBaseCycle = Math.floor(rotation / 360);

    if (tickIntervalRef.current) clearInterval(tickIntervalRef.current);
    if (crawlIntervalRef.current) clearInterval(crawlIntervalRef.current);
    if (timerRef.current) clearTimeout(timerRef.current);

    if (spinMode === "suspense") {
      const randomExtraSpins = 7 + Math.floor(getQuantumEntropy() * 4);
      const totalDegrees = (currentBaseCycle + randomExtraSpins) * 360 + targetSectorAngle;
      const crawlSpan = 110 + Math.floor(getQuantumEntropy() * 35);
      const phase1Degrees = totalDegrees - crawlSpan;
      const phase1Duration = 2300 + Math.floor(getQuantumEntropy() * 300);

      setSpinTransition(`transform ${phase1Duration}ms cubic-bezier(0.12, 0.88, 0.22, 1)`);
      requestAnimationFrame(() => setRotation(phase1Degrees));

      let fastTicks = 0;
      tickIntervalRef.current = setInterval(() => {
        fastTicks++;
        playTickSound(520 + (fastTicks % 6) * 35);
        if (fastTicks >= 16 && tickIntervalRef.current) clearInterval(tickIntervalRef.current);
      }, 130);

      timerRef.current = setTimeout(() => {
        const crawlDuration = 3400 + Math.floor(getQuantumEntropy() * 600);
        setSpinTransition(`transform ${crawlDuration}ms cubic-bezier(0.05, 0.7, 0.35, 1)`);
        setRotation(totalDegrees);

        let crawlStep = 0;
        crawlIntervalRef.current = setInterval(() => {
          crawlStep++;
          if (crawlStep % 2 === 1) playHeartbeatSound();
          else playTensionTickSound(690 - crawlStep * 30);
          if (crawlStep >= 8 && crawlIntervalRef.current) clearInterval(crawlIntervalRef.current);
        }, Math.floor(crawlDuration / 8));

        timerRef.current = setTimeout(() => finishSpin(isWin, snapshot), crawlDuration + 180);
      }, phase1Duration);
    } else {
      const finalDegree = (currentBaseCycle + currentConfig.spins) * 360 + targetSectorAngle;
      const duration = currentConfig.duration;
      const easing =
        spinMode === "fast"
          ? "cubic-bezier(0.2, 0.9, 0.3, 1)"
          : spinMode === "long"
            ? "cubic-bezier(0.08, 0.95, 0.12, 1)"
            : "cubic-bezier(0.1, 0.88, 0.18, 1)";

      setSpinTransition(`transform ${duration}ms ${easing}`);
      requestAnimationFrame(() => setRotation(finalDegree));

      const tickMs = spinMode === "fast" ? 100 : spinMode === "long" ? 320 : 220;
      const maxTicks = Math.floor((duration - 250) / tickMs);
      let tickCount = 0;
      tickIntervalRef.current = setInterval(() => {
        tickCount++;
        playTickSound(520 + (tickCount % 5) * 30);
        if (tickCount >= maxTicks && tickIntervalRef.current) clearInterval(tickIntervalRef.current);
      }, tickMs);

      timerRef.current = setTimeout(() => finishSpin(isWin, snapshot), duration + 100);
    }
  };

  return (
    <div className="space-y-5">
      {/* ГОЛОВНА АРЕНА АПГРЕЙДЕРА */}
      <section
        className={`relative overflow-hidden rounded-3xl border bg-[#0b0f17]/95 p-4 sm:p-6 lg:p-8 shadow-2xl shadow-black/80 backdrop-blur-xl transition-colors duration-500 ${
          isSuspense
            ? "border-amber-500/30 shadow-[0_0_50px_rgba(245,158,11,0.08)]"
            : "border-emerald-500/20 shadow-[0_0_50px_rgba(16,185,129,0.06)]"
        }`}
      >
        {/* Верхня панель режимів і контролів */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`size-2 rounded-full ${
                isSuspense ? "bg-amber-400 shadow-[0_0_10px_#f59e0b]" : "bg-emerald-400 shadow-[0_0_10px_#10b981]"
              }`}
            />
            <h2 className="font-mono text-xs sm:text-sm font-black uppercase tracking-widest text-white">
              UPGRADER ARENA · CSPRNG
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.07] bg-black/50 p-1">
            {(Object.keys(SPIN_CONFIGS) as SpinMode[]).map((mode) => {
              const cfg = SPIN_CONFIGS[mode];
              const active = spinMode === mode;
              return (
                <button
                  key={`mode-${mode}`}
                  type="button"
                  onClick={() => {
                    if (!isSpinning) {
                      playClickSound();
                      setSpinMode(mode);
                    }
                  }}
                  disabled={isSpinning}
                  title={cfg.description}
                  className={`rounded-lg px-3 sm:px-4 py-1.5 text-xs font-extrabold uppercase tracking-wide transition cursor-pointer disabled:opacity-50 ${
                    active
                      ? mode === "suspense"
                        ? "bg-amber-500 text-[#1a1005] shadow-[0_0_16px_rgba(245,158,11,0.3)]"
                        : "bg-emerald-500 text-[#04140d] shadow-[0_0_16px_rgba(16,185,129,0.3)]"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isSpinning) {
                  playClickSound();
                  setIsFlipped((f) => !f);
                }
              }}
              disabled={isSpinning}
              title="Змінити напрямок сектора виграшу (вправо / вліво)"
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 min-h-[36px] text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                isFlipped
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:text-white"
              }`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5" aria-hidden="true">
                <path d="M8 3 4 7l4 4" />
                <path d="M4 7h16" />
                <path d="m16 21 4-4-4-4" />
                <path d="M20 17H4" />
              </svg>
              <span>{isFlipped ? "Реверс: Ліво" : "Сектор: Право"}</span>
            </button>

            <button
              type="button"
              onClick={handleSoundToggle}
              aria-label={muted ? "Увімкнути звук" : "Вимкнути звук"}
              className="flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-3 py-1.5 min-h-[36px] text-xs font-bold text-slate-300 transition cursor-pointer"
            >
              {muted ? "🔇 Вимкн." : "🔊 Звук"}
            </button>
          </div>
        </div>

        {/* 3-КОЛОНКОВА СІТКА АРЕНИ */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-5 lg:gap-7">
          {/* ЛІВА КАРТКА: МУЛЬТИВИБІР СКІНІВ + СТАВКА БАЛАНСОМ */}
          <div className="min-w-0 flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#070a10] p-4 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Твоя ставка ({pluralizeItems(selectedSourceItems.length)})
                  </span>
                  <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                    Обирай скіни з інвентарю або додай баланс GC
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => {
                      playClickSound();
                      setShowInventoryModal(true);
                    }}
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-emerald-300 transition disabled:opacity-40 cursor-pointer"
                  >
                    + З інвентарю
                  </button>
                  <span className="whitespace-nowrap font-mono text-base font-black tabular-nums text-emerald-400">
                    {formatCoins(totalStakePrice)} GC
                  </span>
                </div>
              </div>

              {/* Візуальна зона вибраних предметів */}
              {selectedSourceItems.length === 0 && clampedBalanceStake === 0 ? (
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => {
                    playClickSound();
                    setShowInventoryModal(true);
                  }}
                  className="group relative my-4 flex h-44 w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-emerald-500/30 bg-[#0b1118]/70 p-4 text-center transition hover:border-emerald-400/70 hover:bg-emerald-500/[0.06] cursor-pointer disabled:opacity-50"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="size-9 text-emerald-400/80 mb-2 transition-transform group-hover:scale-110" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  <p className="text-xs font-extrabold text-slate-200 group-hover:text-white transition">
                    Натисніть, щоб обрати скіни з інвентарю
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-slate-500">
                    У вікні показуються лише ваші предмети · або задайте баланс GC
                  </p>
                </button>
              ) : selectedSourceItems.length === 1 ? (
                <div className="my-4">
                  <SkinArt skin={selectedSourceItems[0]} className="h-36 sm:h-40" />
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-black text-white truncate">
                        {selectedSourceItems[0].weapon} | {selectedSourceItems[0].name}
                      </p>
                      <p className="text-[11px] text-slate-400">{selectedSourceItems[0].wear}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleSourceSelection(selectedSourceItems[0])}
                      disabled={isSpinning}
                      className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-rose-500/20 hover:text-rose-300 px-2.5 py-1 text-[11px] font-bold text-slate-400 transition"
                    >
                      Зняти
                    </button>
                  </div>
                </div>
              ) : selectedSourceItems.length > 1 ? (
                <div className="my-4 rounded-2xl border border-emerald-500/20 bg-[#0b1118] p-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto no-scrollbar">
                    {selectedSourceItems.map((item) => (
                      <button
                        key={`sel-${item.instanceId}`}
                        type="button"
                        onClick={() => toggleSourceSelection(item)}
                        disabled={isSpinning}
                        title="Натисніть, щоб прибрати предмет зі ставки"
                        className="group relative flex flex-col items-center rounded-xl border border-white/[0.07] bg-black/50 p-2 hover:border-rose-500/40 transition text-left"
                      >
                        <img
                          src={sanitizeImageUrl(item.image) || FALLBACK_IMG}
                          alt={item.name}
                          className="h-12 w-full object-contain"
                        />
                        <span className="mt-1 w-full truncate font-mono text-[10px] font-bold text-emerald-400 text-center">
                          {formatCoins(item.price)} GC
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
                    <span>Сума предметів: {formatCoins(selectedSkinsSum)} GC</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSourceIds([])}
                      disabled={isSpinning}
                      className="font-bold text-rose-400 hover:underline"
                    >
                      Очистити все
                    </button>
                  </div>
                </div>
              ) : (
                <div className="my-4 flex h-36 flex-col items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-center">
                  <span className="font-mono text-2xl font-black text-emerald-400">
                    {formatCoins(clampedBalanceStake)} GC
                  </span>
                  <span className="mt-1 text-xs font-bold text-slate-300">
                    Ставка чистим балансом GoiCoins
                  </span>
                </div>
              )}
            </div>

            {/* Панель додавання балансу GC до ставки */}
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="gc-stake-input" className="text-[11px] font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap">
                  Баланс (до {formatCoins(userBalance)} GC)
                </label>
                <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/60 px-2 py-1 shrink-0">
                  <input
                    id="gc-stake-input"
                    type="number"
                    min={0}
                    max={userBalance}
                    disabled={isSpinning}
                    value={clampedBalanceStake}
                    onChange={(e) => setBalanceStake(Math.max(0, Math.min(userBalance, Number(e.target.value) || 0)))}
                    className="w-20 bg-transparent text-right font-mono text-xs font-black text-emerald-400 outline-none tabular-nums"
                  />
                  <span className="font-mono text-[10px] font-bold text-slate-500">GC</span>
                </div>
              </div>

              <input
                type="range"
                aria-label="Слайдер ставки балансом GoiCoins"
                min={0}
                max={Math.max(1, userBalance)}
                step={Math.max(1, Math.floor(userBalance / 100))}
                disabled={isSpinning || userBalance <= 0}
                value={clampedBalanceStake}
                onChange={(e) => setBalanceStake(Number(e.target.value))}
                className="w-full h-1.5 rounded-lg appearance-none bg-slate-800 accent-emerald-500 cursor-pointer"
              />

              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { label: "0", ratio: 0 },
                  { label: "10%", ratio: 0.1 },
                  { label: "25%", ratio: 0.25 },
                  { label: "50%", ratio: 0.5 },
                  { label: "MAX", ratio: 1 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isSpinning || (preset.ratio > 0 && userBalance <= 0)}
                    onClick={() => handleBalancePercent(preset.ratio)}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.03] hover:border-emerald-500/40 hover:bg-emerald-500/15 hover:text-emerald-300 py-1 font-mono text-[10px] font-extrabold text-slate-400 transition cursor-pointer disabled:opacity-40"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ЦЕНТРАЛЬНА КОЛОНКА: СЕГМЕНТОВАНЕ КОЛЕСО РУЛЕТКИ + КНОПКА ПОКРАЩИТИ */}
          <div className="flex flex-col items-center justify-center px-1 lg:px-4">
            <div
              className={`relative flex size-64 sm:size-76 lg:size-80 items-center justify-center transition-all duration-500 ${
                isSuspense
                  ? "drop-shadow-[0_0_26px_rgba(245,158,11,0.3)]"
                  : "drop-shadow-[0_0_26px_rgba(16,185,129,0.22)]"
              }`}
            >
              <svg className="size-full" viewBox="0 0 100 100" aria-hidden="true">
                <defs>
                  <linearGradient id="win-arc-emerald" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#34d399" />
                    <stop offset="50%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#2dd4bf" />
                  </linearGradient>
                  <linearGradient id="win-arc-amber" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fbbf24" />
                    <stop offset="50%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#fb7185" />
                  </linearGradient>
                </defs>

                {/* Зовнішня кільцева розмітка (48 поділок) */}
                {WHEEL_TICKS.map((tick, i) => (
                  <line
                    key={`tick-${i}`}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    stroke={tick.isMajor ? "rgba(148, 163, 184, 0.35)" : "rgba(148, 163, 184, 0.14)"}
                    strokeWidth={tick.isMajor ? "0.7" : "0.4"}
                  />
                ))}

                {/* Темна підкладка треку */}
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  stroke="#131926"
                  strokeWidth="6.5"
                  fill="#070a10"
                />

                {/* Тонкий внутрішній обід */}
                <circle
                  cx="50"
                  cy="50"
                  r="33.5"
                  stroke="rgba(255,255,255,0.05)"
                  strokeWidth="0.6"
                  fill="transparent"
                />

                {/* Виграшний сектор */}
                {!isDowngrade && (
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke={isSuspense ? "url(#win-arc-amber)" : "url(#win-arc-emerald)"}
                    strokeWidth="6.5"
                    strokeDasharray={`${winStrokeDash} ${circleCircumference}`}
                    strokeLinecap="butt"
                    fill="transparent"
                    transform={`rotate(${arcBaseRotation} 50 50)`}
                    className="transition-all duration-300"
                  />
                )}
              </svg>

              {/* Обертова стрілка-шеврон */}
              <div
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center will-change-transform"
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transition: spinTransition,
                }}
              >
                <div className="absolute top-[6px] flex flex-col items-center">
                  <div
                    className={`h-4 w-[3px] rounded-full ${
                      isSuspense
                        ? "bg-amber-300 shadow-[0_0_12px_#f59e0b]"
                        : "bg-emerald-300 shadow-[0_0_12px_#10b981]"
                    }`}
                  />
                  <div
                    className={`size-0 border-x-[7px] border-t-[13px] border-x-transparent ${
                      isSuspense
                        ? "border-t-amber-400 drop-shadow-[0_0_10px_#f59e0b]"
                        : "border-t-emerald-400 drop-shadow-[0_0_10px_#34d399]"
                    }`}
                  />
                  <div className="size-1.5 -mt-1 rounded-full bg-white shadow-[0_0_8px_#ffffff]" />
                </div>
              </div>

              {/* Телеметрія в центрі циферблата */}
              <div className="pointer-events-none absolute flex flex-col items-center justify-center text-center max-w-[175px]">
                {isNoStake ? (
                  <>
                    <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                      НЕМАЄ СТАВКИ
                    </span>
                    <span className="mt-1 text-[11px] font-semibold text-slate-400">
                      Обери скін або баланс
                    </span>
                  </>
                ) : isDowngrade ? (
                  <>
                    <span className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                      ДАУНГРЕЙД
                    </span>
                    <span className="mt-1 text-[11px] font-semibold text-slate-300">
                      Ціль дешевша за ставку
                    </span>
                    <span className="mt-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      від {formatCoins(Math.round(totalStakePrice * 1.1))} GC
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-slate-400">
                      ШАНС УСПІХУ
                    </span>
                    <span
                      className={`mt-0.5 font-mono text-4xl sm:text-5xl font-black tabular-nums ${
                        isSuspense ? "text-amber-300" : "text-white"
                      }`}
                    >
                      {chance.toFixed(1)}%
                    </span>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className={`rounded-lg border px-2.5 py-0.5 font-mono text-xs font-black ${
                          isSuspense
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                            : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        ×{multiplier}
                      </span>
                      <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold text-slate-300">
                        {currentConfig.label}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Швидкі множники */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-[#070a10] p-1.5">
              {MULTIPLIERS.map((m) => {
                const isClose = !isDowngrade && Math.abs(multiplier - m) < 0.25;
                return (
                  <button
                    key={`mult-${m}`}
                    type="button"
                    onClick={() => handleMultiplierSelect(m)}
                    disabled={isSpinning || totalStakePrice <= 0}
                    className={`rounded-lg px-3 py-1.5 font-mono text-xs font-black transition cursor-pointer disabled:opacity-40 ${
                      isClose
                        ? isSuspense
                          ? "bg-amber-500/25 text-amber-300 border border-amber-500/40"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "text-slate-400 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    {m}×
                  </button>
                );
              })}
            </div>

            {/* Головна кнопка ПОКРАЩИТИ */}
            <button
              type="button"
              onClick={handleUpgrade}
              disabled={isSpinning || isDowngrade}
              className={`mt-4 w-full min-w-[260px] rounded-2xl py-4 px-8 text-sm sm:text-base font-black uppercase tracking-wider transition-all active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed ${
                isSpinning
                  ? "bg-slate-800 text-slate-500 border border-white/5"
                  : isNoStake
                    ? "bg-slate-800/90 text-amber-300 border border-amber-500/30"
                    : isDowngrade
                      ? "bg-slate-800/90 text-rose-400 border border-rose-500/30"
                      : isSuspense
                        ? "bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:brightness-110 text-[#1a1005] shadow-[0_0_28px_rgba(245,158,11,0.35)]"
                        : "bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 hover:brightness-110 text-[#04140d] shadow-[0_0_28px_rgba(16,185,129,0.35)]"
              }`}
            >
              {isSpinning
                ? "Крутимо рулетку..."
                : isNoStake
                  ? "Оберіть ставку"
                  : isDowngrade
                    ? "Оберіть дорожчу ціль"
                    : "Покращити ⚡"}
            </button>
          </div>

          {/* ПРАВА КАРТКА: БАЖАНА ЦІЛЬ */}
          <div className="min-w-0 flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#070a10] p-4 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Бажаний скін (ціль)
                  </span>
                  {!isDowngrade && (
                    <p className="text-[10px] font-bold text-emerald-400 mt-0.5 truncate">
                      Чистий профіт: +{formatCoins(targetSkin.price - totalStakePrice)} GC
                    </p>
                  )}
                </div>
                <span
                  className={`shrink-0 whitespace-nowrap font-mono text-base font-black tabular-nums ${
                    isDowngrade ? "text-rose-400" : "text-emerald-400"
                  }`}
                >
                  {formatCoins(targetSkin.price)} GC
                </span>
              </div>

              <div
                className="my-4 cursor-pointer"
                onClick={() => marketSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                title="Оберіть іншу ціль у каталозі нижче"
              >
                <SkinArt skin={targetSkin} className="h-36 sm:h-40" />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-black text-white truncate">
                    {targetSkin.weapon} | {targetSkin.name}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{targetSkin.wear}</p>
                </div>
                <span
                  className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-black uppercase"
                  style={{
                    color: targetSkin.accent || "#10b981",
                    backgroundColor: `${targetSkin.accent || "#10b981"}18`,
                    border: `1px solid ${targetSkin.accent || "#10b981"}35`,
                  }}
                >
                  {targetSkin.rarity}
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-white/[0.06] pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Топ цілі одним кліком:
                </span>
                <button
                  type="button"
                  onClick={() => marketSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  До списку 2.2к ↓
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {skins.slice(0, 6).map((s, idx) => (
                  <button
                    key={`quick-target-${s.finish}-${idx}`}
                    type="button"
                    disabled={isSpinning}
                    onClick={() => {
                      playClickSound();
                      setTargetSkin(s);
                    }}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                      targetSkin.finish === s.finish
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-white/[0.06] bg-white/[0.03] text-slate-400 hover:text-white"
                    }`}
                  >
                    {s.weapon}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ПОДВІЙНИЙ НИЖНІЙ ДОК: ТВІЙ ІНВЕНТАР | ПРОКАЧАТИ ДО */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* ЛІВИЙ ДОК (5/12): ЖИВИЙ ІНВЕНТАР */}
        <section className="lg:col-span-5 flex flex-col rounded-3xl border border-white/[0.07] bg-[#0b0f17]/95 p-4 sm:p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="size-4" aria-hidden="true">
                  <path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8Z" />
                  <path d="M9 6V4a3 3 0 0 1 6 0v2" />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-black text-white">
                  Мій інвентар ({userInventory.length})
                </h3>
                <p className="text-[10px] text-slate-400">Клікайте предмети для мультиставки</p>
              </div>
            </div>

            {userInventory.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => {
                    playClickSound();
                    setSelectedSourceIds(userInventory.map((s) => s.instanceId));
                  }}
                  className="rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-2.5 py-1 text-[11px] font-bold text-slate-300 transition cursor-pointer"
                >
                  Усі
                </button>
                <button
                  type="button"
                  disabled={isSpinning || selectedSourceIds.length === 0}
                  onClick={() => {
                    playClickSound();
                    setSelectedSourceIds([]);
                  }}
                  className="rounded-lg border border-white/10 bg-white/[0.04] hover:bg-rose-500/15 hover:text-rose-300 px-2.5 py-1 text-[11px] font-bold text-slate-400 transition cursor-pointer disabled:opacity-40"
                >
                  Скинути
                </button>
              </div>
            )}
          </div>

          <div className="mt-3">
            <input
              type="text"
              value={invSearch}
              onChange={(e) => setInvSearch(e.target.value)}
              placeholder="Пошук в інвентарі..."
              className="w-full rounded-xl border border-white/[0.08] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/60"
            />
          </div>

          <div className="mt-3 h-[340px] overflow-y-auto pr-1">
            {filteredUserInventory.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-black/30 p-6 text-center">
                <p className="text-sm font-bold text-slate-200">
                  {userInventory.length === 0 ? "Інвентар порожній" : "Нічого не знайдено"}
                </p>
                <p className="mt-1 text-xs text-slate-400 max-w-[240px]">
                  {userInventory.length === 0
                    ? "Додайте баланс GC у ставці вище або купіть стартовий скін на Ринку."
                    : "Спробуйте інший запит пошуку."}
                </p>
                {userInventory.length === 0 && (
                  <Link
                    href="/market"
                    className="mt-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-black text-[#04140d] transition"
                  >
                    Відкрити Ринок →
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {filteredUserInventory.map((item) => {
                  const isSelected = selectedSourceIds.includes(item.instanceId);
                  return (
                    <button
                      key={`dock-inv-${item.instanceId}`}
                      type="button"
                      disabled={isSpinning}
                      onClick={() => toggleSourceSelection(item)}
                      className={`group relative flex flex-col justify-between rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        isSelected
                          ? "border-emerald-400 bg-emerald-500/12 shadow-[0_0_16px_rgba(16,185,129,0.2)]"
                          : "border-white/[0.07] bg-[#070a10] hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-black text-emerald-400 tabular-nums">
                          {formatCoins(item.price)}
                        </span>
                        <span
                          className={`flex size-4 items-center justify-center rounded text-[9px] font-black ${
                            isSelected ? "bg-emerald-400 text-[#04140d]" : "bg-white/5 text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                      </div>

                      <DockThumb
                        src={item.image}
                        weapon={item.weapon}
                        name={item.name}
                        accent={item.accent}
                      />

                      <div className="leading-tight">
                        <p className="text-[9px] font-bold uppercase text-slate-500 truncate">{item.weapon}</p>
                        <p className="text-[11px] font-extrabold text-white truncate">{item.name}</p>
                      </div>
                      <span
                        className="mt-1.5 block h-[2px] w-full rounded-full"
                        style={{ backgroundColor: item.accent || "#10b981" }}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ПРАВИЙ ДОК (7/12): ЖИВИЙ КАТАЛОГ «ПРОКАЧАТИ ДО» */}
        <section
          ref={marketSectionRef}
          className="lg:col-span-7 flex flex-col rounded-3xl border border-white/[0.07] bg-[#0b0f17]/95 p-4 sm:p-5 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="size-4" aria-hidden="true">
                  <path d="m7 14 5-5 5 5" />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-black text-white">
                  Прокачати до ({marketLoading ? "..." : marketSkins.length} скінів)
                </h3>
                <p className="text-[10px] text-slate-400">Миттєвий вибір цілі з бази CS2</p>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyValidUpgrades}
                onChange={(e) => setOnlyValidUpgrades(e.target.checked)}
                className="size-3.5 rounded accent-emerald-500"
              />
              <span>Лише дорожчі за ставку</span>
            </label>
          </div>

          {/* Фільтри ринку: Пошук + Від/До ціна + Сортування */}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Пошук: Dragon Lore, Karambit, Asiimov..."
              className="sm:col-span-5 rounded-xl border border-white/[0.08] bg-black/50 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/60"
            />
            <input
              type="number"
              min={0}
              value={minPriceFilter}
              onChange={(e) => setMinPriceFilter(e.target.value)}
              placeholder="від GC"
              aria-label="Мінімальна ціна цілі"
              className="sm:col-span-2 rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/60"
            />
            <input
              type="number"
              min={0}
              value={maxPriceFilter}
              onChange={(e) => setMaxPriceFilter(e.target.value)}
              placeholder="до GC"
              aria-label="Максимальна ціна цілі"
              className="sm:col-span-2 rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/60"
            />
            <select
              value={pickerSort}
              onChange={(e) => setPickerSort(e.target.value as typeof pickerSort)}
              aria-label="Сортування каталогу цілей"
              className="sm:col-span-3 rounded-xl border border-white/[0.08] bg-black/50 px-2.5 py-2 text-xs font-bold text-slate-200 outline-none focus:border-emerald-500/60"
            >
              <option value="price_desc">Ціна: спочатку дорогі</option>
              <option value="price_asc">Ціна: спочатку дешеві</option>
              <option value="name_asc">Назва: А – Я</option>
            </select>
          </div>

          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {MARKET_CATEGORIES.map((c) => (
              <button
                key={`dock-cat-${c.id}`}
                type="button"
                onClick={() => {
                  playClickSound();
                  setPickerCategory(c.id);
                }}
                className={`shrink-0 rounded-lg px-3 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                  pickerCategory === c.id
                    ? "bg-emerald-500 text-[#04140d]"
                    : "border border-white/[0.06] bg-white/[0.03] text-slate-400 hover:text-white"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="mt-3 h-[296px] overflow-y-auto pr-1">
            {filteredMarketTargets.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-white/10 text-xs text-slate-400">
                За такими фільтрами скінів не знайдено
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {filteredMarketTargets.map((item, idx) => {
                  const isActiveTarget = targetSkin.weapon === item.weapon && targetSkin.name === item.name;
                  return (
                    <button
                      key={`dock-mkt-${item.id}-${idx}`}
                      type="button"
                      disabled={isSpinning}
                      onClick={() => handleSelectTargetFromMarket(item)}
                      className={`group relative flex flex-col justify-between rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        isActiveTarget
                          ? "border-emerald-400 bg-emerald-500/12 shadow-[0_0_16px_rgba(16,185,129,0.22)]"
                          : "border-white/[0.07] bg-[#070a10] hover:border-emerald-500/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-black text-emerald-400 tabular-nums">
                          {formatCoins(item.price)}
                        </span>
                        <span
                          className="rounded px-1 text-[8px] font-black uppercase"
                          style={{ color: item.rarityColor }}
                        >
                          {item.rarityUk}
                        </span>
                      </div>

                      <DockThumb
                        src={item.image}
                        weapon={item.weapon}
                        name={item.name}
                        accent={item.rarityColor}
                      />

                      <div className="leading-tight">
                        <p className="text-[9px] font-bold uppercase text-slate-500 truncate">{item.weapon}</p>
                        <p className="text-[11px] font-extrabold text-white truncate">{item.name}</p>
                      </div>
                      <span
                        className="mt-1.5 block h-[2px] w-full rounded-full"
                        style={{ backgroundColor: item.rarityColor || "#10b981" }}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* МОДАЛЬНЕ ВІКНО ВИБОРУ СКІНІВ З ІНВЕНТАРЮ */}
      {showInventoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
          onClick={() => setShowInventoryModal(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-emerald-500/30 bg-[#0b0f18] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Шапка модалки */}
            <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div>
                <h3 className="text-lg sm:text-xl font-black text-white">
                  Вибір скінів з інвентарю
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Оберіть один або кілька предметів для апгрейду (доступно: {userInventory.length})
                </p>
              </div>
              <button
                type="button"
                aria-label="Закрити вікно вибору"
                onClick={() => {
                  playClickSound();
                  setShowInventoryModal(false);
                }}
                className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Панель пошуку, сортування та масових дій */}
            <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] bg-[#080b12] px-5 py-3 sm:px-6">
              <input
                type="text"
                value={modalInvSearch}
                onChange={(e) => setModalInvSearch(e.target.value)}
                placeholder="Пошук за назвою або зброєю..."
                className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <select
                value={modalInvSort}
                onChange={(e) => setModalInvSort(e.target.value as "price_desc" | "price_asc" | "name_asc")}
                className="rounded-xl border border-white/10 bg-[#0d121d] px-3 py-2 text-xs font-bold text-slate-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="price_desc">Спочатку дорожчі</option>
                <option value="price_asc">Спочатку дешевші</option>
                <option value="name_asc">За назвою (А–Я)</option>
              </select>
              <button
                type="button"
                disabled={userInventory.length === 0}
                onClick={() => {
                  playClickSound();
                  setSelectedSourceIds(userInventory.map((s) => s.instanceId));
                }}
                className="rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 transition disabled:opacity-40 cursor-pointer"
              >
                Обрати всі
              </button>
              <button
                type="button"
                disabled={selectedSourceIds.length === 0}
                onClick={() => {
                  playClickSound();
                  setSelectedSourceIds([]);
                }}
                className="rounded-xl border border-white/10 bg-white/[0.04] hover:bg-rose-500/15 hover:text-rose-300 px-3 py-2 text-xs font-bold text-slate-300 transition disabled:opacity-40 cursor-pointer"
              >
                Очистити
              </button>
            </div>

            {/* Сітка скінів інвентарю */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {userInventory.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] py-14 px-6 text-center">
                  <p className="text-base font-black text-white">Ваш інвентар порожній</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Придбайте скіни на Ринку або створіть власні у ШІ-Майстерні.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <Link
                      href="/market"
                      onClick={() => setShowInventoryModal(false)}
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 text-xs font-black text-[#04140d] transition"
                    >
                      Відкрити Ринок →
                    </Link>
                    <Link
                      href="/catalog"
                      onClick={() => setShowInventoryModal(false)}
                      className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-5 py-2.5 text-xs font-bold text-slate-200 transition"
                    >
                      ШІ-Майстерня
                    </Link>
                  </div>
                </div>
              ) : modalFilteredInventory.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  За запитом &laquo;{modalInvSearch}&raquo; нічого не знайдено.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {modalFilteredInventory.map((item) => {
                    const isSelected = selectedSourceIds.includes(item.instanceId);
                    return (
                      <button
                        key={`modal-inv-${item.instanceId}`}
                        type="button"
                        onClick={() => toggleSourceSelection(item)}
                        className={`group relative flex flex-col justify-between rounded-2xl border p-3 text-left transition cursor-pointer ${
                          isSelected
                            ? "border-emerald-400 bg-emerald-500/15 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                            : "border-white/[0.08] bg-[#0e131e] hover:border-emerald-500/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                            {item.weapon}
                          </span>
                          <span
                            className={`flex size-5 shrink-0 items-center justify-center rounded-md border text-[10px] font-black transition ${
                              isSelected
                                ? "border-emerald-400 bg-emerald-400 text-[#04140d]"
                                : "border-white/15 bg-black/40 text-transparent group-hover:border-emerald-400/50"
                            }`}
                          >
                            ✓
                          </span>
                        </div>
                        <DockThumb
                          src={item.image}
                          weapon={item.weapon}
                          name={item.name}
                          accent={item.accent}
                        />
                        <div>
                          <p className="truncate text-xs font-black text-white">{item.name}</p>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="truncate text-[10px] text-slate-500">{item.wear}</span>
                            <span className="shrink-0 font-mono text-xs font-black text-emerald-400">
                              {formatCoins(item.price)} GC
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Нижня панель підтвердження */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#080b12] px-5 py-4 sm:px-6">
              <div className="text-xs text-slate-300">
                Обрано: <strong className="text-white">{pluralizeItems(selectedSourceItems.length)}</strong>
                <span className="mx-2 text-slate-600">·</span>
                Сума:{" "}
                <strong className="font-mono text-emerald-400">
                  {formatCoins(selectedSkinsSum)} GC
                </strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowInventoryModal(false);
                }}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-6 py-2.5 text-xs font-black uppercase tracking-wide text-[#04140d] shadow-lg shadow-emerald-500/20 transition cursor-pointer"
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}

      {/* МОДАЛКА РЕЗУЛЬТАТУ РАУНДУ */}
      {showResultModal && lastRound && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0d111a] p-6 text-center shadow-2xl animate-fade-in">
            {outcome === "win" ? (
              <>
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.4)]">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" className="size-7" aria-hidden="true">
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                </div>
                <h3 className="mt-4 text-2xl font-black text-white">УСПІШНИЙ АПГРЕЙД!</h3>
                <p className="mt-1 text-sm text-emerald-400 font-bold">
                  {lastRound.target.weapon} | {lastRound.target.name} додано в інвентар
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Ставка: {formatCoins(lastRound.totalStake)} GC → Виграш: {formatCoins(lastRound.target.price)} GC
                </p>
                {provablyFairSeed && (
                  <p className="mt-2 font-mono text-[10px] text-slate-500">
                    CSPRNG Seed: {provablyFairSeed}
                  </p>
                )}
                <div className="my-4">
                  <SkinArt skin={lastRound.target} className="h-32" />
                </div>
              </>
            ) : (
              <>
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shadow-[0_0_24px_rgba(244,63,94,0.35)]">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" className="size-7" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </div>
                <h3 className="mt-4 text-2xl font-black text-rose-400">НЕ ПОЩАСТИЛО!</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Стрілка зупинилася поза виграшним сектором. Ставку {formatCoins(lastRound.totalStake)} GC списано.
                </p>
                {provablyFairSeed && (
                  <p className="mt-2 font-mono text-[10px] text-slate-500">
                    CSPRNG Seed: {provablyFairSeed}
                  </p>
                )}
                {lastRound.firstSkinBackup && (
                  <div className="relative my-4 overflow-hidden rounded-2xl border border-rose-500/30 bg-rose-950/20 p-2">
                    <div className="opacity-25 blur-[1px] grayscale">
                      <SkinArt skin={lastRound.firstSkinBackup} className="h-28" />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="rounded-full bg-rose-500/40 px-3 py-1 font-mono text-xs font-black text-rose-100 border border-rose-500/50">
                        −{formatCoins(lastRound.totalStake)} GC
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setShowResultModal(false);
                }}
                className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 py-3 text-sm font-black text-[#04140d] transition cursor-pointer"
              >
                Продовжити гру
              </button>
              {outcome === "win" && (
                <Link
                  href="/inventory"
                  className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-bold text-slate-300 hover:bg-white/10 transition"
                >
                  Відкрити інвентар →
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
