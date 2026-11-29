"use client";

/* eslint-disable @next/next/no-img-element */
import { useState, useEffect } from "react";
import Link from "next/link";
import { formatCoins } from "@/app/data";
import { getStoredLiveDrops, type LiveDrop } from "@/lib/live-drops-storage";
import { playClickSound } from "@/lib/sound-fx";
import { sanitizeImageUrl } from "@/lib/safe-url";

const FALLBACK_SKIN_IMG =
  "https://community.cloudflare.steamstatic.com/economy/image/-9a81dlWLwJ2UUGcVs_nsVtzdOEdtWwKGZZLQHTxDZ7I56KU0Zwwo4NUX4oFJZEHLbXH5ApeO4YmlhxYQknCRvCo04DEVlxkKgpou-6kejhz2v_Nfz5H_uO1gb-Gw_alIITBhGJf_NZlmOzA-LP5gVO8v11sYmGicY_Dcw43NAyE-gK8lOq5hpO17ZzPyCRj6CR37XfczQv330_07XbHsg/360fx360f";

function formatTimeAgo(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return "щойно";
  if (diffSec < 60) return `${diffSec}с`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}хв`;
  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours}год`;
}

export function LiveDropsTicker() {
  const [drops, setDrops] = useState<LiveDrop[]>([]);
  const [newestDropId, setNewestDropId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setDrops(getStoredLiveDrops());
    });

    const handleNewDrop = (e: CustomEvent<LiveDrop>) => {
      if (e.detail) {
        setNewestDropId(e.detail.id);
        setDrops((prev) => [e.detail, ...prev.filter((d) => d.id !== e.detail.id)].slice(0, 50));
        setTimeout(() => setNewestDropId(null), 4000);
      }
    };

    const handleCleared = () => setDrops([]);
    const handleStorage = () => setDrops(getStoredLiveDrops());

    window.addEventListener("goi-live-drop", handleNewDrop as EventListener);
    window.addEventListener("goi-live-drop-cleared", handleCleared as EventListener);
    window.addEventListener("storage", handleStorage);

    const timer = setInterval(() => {
      setDrops(getStoredLiveDrops());
    }, 10000);

    return () => {
      active = false;
      window.removeEventListener("goi-live-drop", handleNewDrop as EventListener);
      window.removeEventListener("goi-live-drop-cleared", handleCleared as EventListener);
      window.removeEventListener("storage", handleStorage);
      clearInterval(timer);
    };
  }, []);

  if (drops.length === 0) return null;

  const repeatMultiplier = Math.max(2, Math.ceil(12 / drops.length));
  const marqueeItems = Array(repeatMultiplier).fill(drops).flat() as LiveDrop[];

  return (
    <div className="relative w-full border-b border-white/[0.06] bg-[#060910]/95 backdrop-blur-xl overflow-hidden z-30 animate-fade-in">
      <div className="flex items-center">
        <div className="flex shrink-0 items-center gap-2 bg-[#060910] z-10 px-4 sm:px-5 py-2 border-r border-white/[0.06]">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-80" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
          </span>
          <span className="font-mono text-[11px] font-black uppercase tracking-wider text-emerald-400 whitespace-nowrap">
            LIVE ({drops.length})
          </span>
        </div>

        <div className="relative flex-1 overflow-hidden py-1.5">
          <div className="animate-ticker flex items-center gap-2.5 w-max">
            {marqueeItems.map((drop, idx) => {
              const isNew = drop.id === newestDropId;
              const safeImg = sanitizeImageUrl(drop.image) || FALLBACK_SKIN_IMG;
              return (
                <Link
                  key={`drop-${drop.id}-${idx}`}
                  href="/"
                  onClick={() => playClickSound()}
                  title={`${drop.playerName}: ${drop.weapon} | ${drop.name} (${drop.chance}, ${drop.multiplier})`}
                  className={`group relative flex shrink-0 items-center gap-2.5 rounded-xl border px-2.5 py-1 transition-all duration-200 hover:border-emerald-400/50 hover:bg-emerald-500/10 ${
                    isNew
                      ? "border-emerald-400 bg-emerald-500/15 shadow-[0_0_16px_rgba(16,185,129,0.3)]"
                      : "border-white/[0.07] bg-white/[0.02]"
                  }`}
                >
                  <div className="flex size-5 items-center justify-center rounded-md bg-emerald-500/20 border border-emerald-500/30 font-mono text-[9px] font-black text-emerald-300 shrink-0">
                    {drop.playerAvatar || "TH"}
                  </div>
                  <span className="text-[11px] font-bold text-slate-300 max-w-[96px] truncate">
                    {drop.playerName}
                  </span>

                  <div className="relative flex h-6 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-black/50 border border-white/[0.05]">
                    <img
                      src={safeImg}
                      alt={drop.name}
                      className="max-h-5 max-w-8 object-contain transition-transform group-hover:scale-110"
                      loading="lazy"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.dataset.fallback) {
                          target.dataset.fallback = "1";
                          target.src = FALLBACK_SKIN_IMG;
                        }
                      }}
                    />
                    <span
                      className="absolute bottom-0 inset-x-0 h-[2px]"
                      style={{ backgroundColor: drop.accent || "#10b981" }}
                    />
                  </div>

                  <div className="flex flex-col leading-none shrink-0">
                    <span className="text-[9px] font-bold text-slate-500 uppercase truncate max-w-[100px]">
                      {drop.weapon}
                    </span>
                    <span className="text-[11px] font-extrabold text-white truncate max-w-[115px] mt-0.5">
                      {drop.name}
                    </span>
                  </div>

                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums text-emerald-400 border border-emerald-500/25 whitespace-nowrap">
                    {formatCoins(drop.price)} GC
                  </span>

                  <span className="font-mono text-[10px] font-bold text-slate-500 whitespace-nowrap">
                    {drop.multiplier} · {formatTimeAgo(drop.timestamp)}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
