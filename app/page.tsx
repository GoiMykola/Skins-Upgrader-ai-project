import Link from "next/link";
import { skins } from "./data";
import { LiveDropsTicker } from "@/components/live-drops-ticker";
import { InteractiveUpgrader } from "@/components/interactive-upgrader";
import { AiMemorial } from "@/components/ai-memorial";
import SkinTile from "./components/skin-tile";

export default function Home() {
  return (
    <div className="min-h-screen pb-16">
      <LiveDropsTicker />

      <main className="mx-auto max-w-[1760px] px-4 pt-5 sm:px-6 lg:px-8 xl:px-10 space-y-6">
        {/* Компактний кіберспортивний промо-банер (Banner Design: безпечна зона + єдиний CTA) */}
        <section
          aria-label="Сезонна акція Upgrader Arena"
          className="relative overflow-hidden rounded-2xl border border-emerald-500/25 bg-[#091214] px-5 py-4 sm:px-7 sm:py-5 shadow-[0_0_40px_rgba(16,185,129,0.08)]"
        >
          {/* Сітка та меш-градієнт банера */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                "radial-gradient(circle at 12% 50%, rgba(16, 185, 129, 0.25), transparent 48%), radial-gradient(circle at 88% 30%, rgba(45, 212, 191, 0.16), transparent 44%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
              backgroundSize: "100% 100%, 100% 100%, 28px 28px, 28px 28px",
            }}
          />

          <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4">
              <div className="hidden sm:flex size-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.25)]">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="size-6" aria-hidden="true">
                  <path d="m6 12 6-6 6 6" />
                  <path d="m6 18 6-6 6 6" />
                </svg>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-400" />
                    SEASON 04 · ARENA V2
                  </span>
                  <span className="font-mono text-[11px] font-bold text-slate-400">
                    2 246 скінів · Мультиставка + Баланс GC
                  </span>
                </div>
                <h1 className="mt-1.5 text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
                  Твій наступний скін —{" "}
                  <span className="text-emerald-400 drop-shadow-[0_0_20px_rgba(52,211,153,0.3)]">
                    за крок від тебе.
                  </span>
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/catalog"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] px-4 py-2.5 min-h-[44px] text-xs font-extrabold uppercase tracking-wide text-slate-200 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <span>ШІ-Майстерня</span>
              </Link>
              <Link
                href="/market"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 min-h-[44px] text-xs font-black uppercase tracking-wide text-[#04140d] shadow-[0_0_20px_rgba(16,185,129,0.3)] transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <span>Ринок 2.2к</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Апгрейдер + Подвійний док інвентаря й ринку */}
        <InteractiveUpgrader />

        {/* Трендові скіни каталогу */}
        <section className="pt-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4 mb-5">
            <div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                Трендові скіни каталогу
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Клікніть картку, щоб одразу встановити скін як ціль апгрейду
              </p>
            </div>
            <Link
              href="/market"
              className="text-xs font-extrabold text-emerald-400 hover:text-emerald-300 transition"
            >
              Відкрити весь Ринок →
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {skins.slice(0, 8).map((skin, idx) => (
              <SkinTile
                key={`trending-skin-${skin.finish}-${idx}`}
                skin={skin}
                action="Обрати ціллю"
                href="/"
              />
            ))}
          </div>
        </section>
      </main>
      <AiMemorial />
    </div>
  );
}
