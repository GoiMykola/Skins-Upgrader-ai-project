"use client";

import Link from "next/link";
import type { Skin } from "../data";
import { formatCoins } from "../data";
import SkinArt from "./skin-art";

export default function SkinTile({
  skin,
  action = "Обрати ціллю",
  href = "/",
}: {
  skin: Skin;
  action?: string;
  href?: string;
}) {
  const accent = skin.accent || "#10b981";

  const handleSelectAsTarget = () => {
    try {
      localStorage.setItem("goicoins_selected_target", JSON.stringify(skin));
    } catch {}
  };

  return (
    <article className="group relative rounded-2xl border border-white/[0.07] bg-[#0b0f17] p-3.5 transition-all duration-200 hover:-translate-y-1 hover:border-emerald-500/35 hover:shadow-xl hover:shadow-black/60">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          boxShadow: `0 0 24px ${accent}22`,
          border: `1px solid ${accent}40`,
        }}
      />
      <SkinArt skin={skin} />
      <div className="px-1 pb-1 pt-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
              {skin.weapon}
            </p>
            <h3 className="mt-0.5 text-sm font-extrabold text-slate-100 truncate">{skin.name}</h3>
          </div>
          <span
            className="rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-wide shrink-0"
            style={{
              backgroundColor: `${accent}18`,
              color: accent,
              border: `1px solid ${accent}35`,
            }}
          >
            {skin.rarity}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">{skin.wear}</p>
        <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-3">
          <span className="font-mono text-sm font-black tabular-nums text-emerald-400">
            {formatCoins(skin.price)} <span className="text-[10px]">GC</span>
          </span>
          <Link
            href={href}
            onClick={handleSelectAsTarget}
            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-[#04140d] transition active:scale-95"
          >
            {action}
          </Link>
        </div>
      </div>
    </article>
  );
}
