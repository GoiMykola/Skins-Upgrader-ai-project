"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { getStoredBalance } from "@/lib/inventory-storage";
import { getCurrentUser, logoutUser, type UserProfile } from "@/lib/auth-storage";
import { AuthModal } from "@/components/auth-modal";
import { DailyWheelModal } from "@/components/daily-wheel-modal";
import { GameStatsModal } from "@/components/game-stats-modal";
import { AdminVaultModal } from "@/components/admin-vault-modal";
import { playClickSound } from "@/lib/sound-fx";

type NavItem = {
  href: string;
  label: string;
  badge?: string;
  icon: "upgrader" | "cases" | "contracts" | "duel" | "catalog" | "market" | "inventory" | "leaders";
};

const NAV_LINKS: NavItem[] = [
  { href: "/", label: "Апгрейдер", icon: "upgrader" },
  { href: "/cases", label: "Кейси", badge: "NEW", icon: "cases" },
  { href: "/contracts", label: "Контракти", icon: "contracts" },
  { href: "/duel", label: "Дуелі", icon: "duel" },
  { href: "/catalog", label: "Каталог", icon: "catalog" },
  { href: "/market", label: "Ринок", badge: "2.2к", icon: "market" },
  { href: "/inventory", label: "Інвентар", icon: "inventory" },
  { href: "/leaderboard", label: "Лідери", icon: "leaders" },
];

function NavIcon({ kind, className = "size-4" }: { kind: NavItem["icon"]; className?: string }) {
  switch (kind) {
    case "upgrader":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="m7 11 5-5 5 5" />
          <path d="m7 17 5-5 5 5" />
        </svg>
      );
    case "cases":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      );
    case "contracts":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
    case "duel":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
          <path d="M13 19l6-6" />
          <path d="M16 16l4 4" />
          <path d="M19 3h2v2l-5 5" />
          <path d="m5 19 4-4" />
        </svg>
      );
    case "catalog":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "market":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 9h18l-1.5 11a2 2 0 0 1-2 1.7H6.5a2 2 0 0 1-2-1.7L3 9Z" />
          <path d="M8 9V6a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case "inventory":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8Z" />
          <path d="M9 6V4a3 3 0 0 1 6 0v2" />
          <path d="M8 14h8" />
        </svg>
      );
    case "leaders":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </svg>
      );
  }
}

export default function SiteHeader() {
  const pathname = usePathname();
  const [balance, setBalance] = useState(1500);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [isWheelOpen, setIsWheelOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const base = 1180 + Math.floor(Math.random() * 140);
    queueMicrotask(() => setOnlineCount(base));
    const timer = setInterval(() => {
      setOnlineCount((prev) => {
        const current = prev ?? base;
        const delta = Math.floor(Math.random() * 15) - 7;
        return Math.max(980, Math.min(1850, current + delta));
      });
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setBalance(getStoredBalance());
      setCurrentUser(getCurrentUser());
    });

    const handleBal = (e: CustomEvent<number>) => {
      if (typeof e.detail === "number") setBalance(e.detail);
    };
    const handleAuth = (e: CustomEvent<UserProfile | null>) => {
      setCurrentUser(e.detail ?? null);
    };

    window.addEventListener("goi-balance-updated", handleBal as EventListener);
    window.addEventListener("goi-auth-updated", handleAuth as EventListener);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "A" || e.key === "a" || e.code === "KeyA")) {
        e.preventDefault();
        playClickSound();
        setIsAdminOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    const handleClickOutside = (ev: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(ev.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      active = false;
      window.removeEventListener("goi-balance-updated", handleBal as EventListener);
      window.removeEventListener("goi-auth-updated", handleAuth as EventListener);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleLogout = () => {
    playClickSound();
    logoutUser();
    setShowDropdown(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070a10]/92 backdrop-blur-xl select-none">
        <div className="mx-auto flex h-[72px] max-w-[1760px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 xl:px-10">
          {/* Бренд GoiCoins Upgrader + Онлайн платформи */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              onClick={() => playClickSound()}
              className="flex items-center gap-3 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-xl"
              title="На головну сторінку (Апгрейдер CS2)"
            >
              <div className="relative flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-600 text-[#04140d] shadow-[0_0_24px_rgba(16,185,129,0.35)] ring-1 ring-emerald-300/40 transition-transform duration-200 group-hover:scale-105 active:scale-95">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true">
                  <path d="m6 12 6-6 6 6" />
                  <path d="m6 18 6-6 6 6" />
                </svg>
              </div>
              <div className="leading-none">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-base font-black tracking-wider text-white">
                    GOICOINS
                  </span>
                  <span className="hidden sm:inline-block rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-widest text-emerald-400 border border-emerald-500/25">
                    V2
                  </span>
                </div>
                <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 group-hover:text-emerald-400 transition-colors">
                  Upgrader Arena
                </span>
              </div>
            </Link>

            {onlineCount !== null && (
              <div
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-2.5 py-1.5"
                title="Гравців онлайн на платформі"
              >
                <span className="relative flex size-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
                </span>
                <span className="font-mono text-xs font-black tabular-nums text-emerald-300">
                  {onlineCount.toLocaleString("uk-UA")}
                </span>
                <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-wider text-emerald-400/80">
                  онлайн
                </span>
              </div>
            )}
          </div>

          {/* Десктопна навігація */}
          <nav aria-label="Головна навігація" className="hidden xl:flex items-center gap-1 rounded-2xl border border-white/[0.07] bg-[#0b0f18]/90 p-1 shadow-inner">
            {NAV_LINKS.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => playClickSound()}
                  className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    isActive
                      ? "bg-emerald-500 text-[#04140d] shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <NavIcon kind={link.icon} className="size-3.5 shrink-0" />
                  <span>{link.label}</span>
                  {link.badge && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black ${
                        isActive
                          ? "bg-black/20 text-[#04140d]"
                          : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
                      }`}
                    >
                      {link.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Дії праворуч: Колесо + Баланс + Поповнити + Акаунт */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => {
                playClickSound();
                setIsWheelOpen(true);
              }}
              aria-label="Щоденне колесо бонусів"
              className="hidden sm:flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 px-3 py-2 min-h-[40px] text-xs font-extrabold text-amber-300 shadow-[0_0_18px_rgba(245,158,11,0.14)] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4 text-amber-400" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
              </svg>
              <span>Колесо</span>
            </button>

            <div className="flex items-center rounded-xl border border-emerald-500/35 bg-[#0b1713] p-0.5 shadow-[0_0_20px_rgba(16,185,129,0.12)]">
              <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 font-mono text-xs sm:text-sm font-black tabular-nums text-emerald-300">
                <span className="inline-flex size-4 items-center justify-center rounded-full bg-emerald-400 text-[9px] font-black text-[#04140d]">
                  G
                </span>
                <span>{balance.toLocaleString("uk-UA")}</span>
                <span className="text-[10px] text-emerald-400/80">GC</span>
              </div>
              <Link
                href="/topup"
                onClick={() => playClickSound()}
                aria-label="Поповнити баланс GoiCoins"
                title="Поповнити баланс"
                className="flex size-8 items-center justify-center rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04140d] font-black text-base transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                +
              </Link>
            </div>

            {currentUser ? (
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    playClickSound();
                    setShowDropdown(!showDropdown);
                  }}
                  aria-expanded={showDropdown}
                  aria-label="Меню гравця"
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-2.5 sm:px-3 py-1.5 min-h-[40px] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <div className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-teal-500 font-mono text-[11px] font-black text-[#04140d]">
                    {currentUser.avatar || "TH"}
                  </div>
                  <span className="hidden md:block text-xs font-extrabold text-white truncate max-w-[110px]">
                    {currentUser.nickname}
                  </span>
                </button>

                {showDropdown && (
                  <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-white/10 bg-[#0c1018]/98 backdrop-blur-2xl p-2 shadow-2xl z-50 animate-fade-in">
                    <div className="border-b border-white/[0.08] px-3 py-2.5">
                      <p className="text-sm font-black text-white truncate">{currentUser.nickname}</p>
                      <p className="text-xs text-slate-400 truncate">{currentUser.email}</p>
                    </div>

                    <div className="mt-1.5 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDropdown(false);
                          setIsStatsOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-300 hover:bg-white/[0.06] hover:text-white transition"
                      >
                        <NavIcon kind="leaders" className="size-4 text-emerald-400" />
                        <span>Моя статистика та історія</span>
                      </button>
                      <Link
                        href="/inventory"
                        onClick={() => setShowDropdown(false)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-300 hover:bg-white/[0.06] hover:text-white transition"
                      >
                        <NavIcon kind="inventory" className="size-4 text-emerald-400" />
                        <span>Мій інвентар</span>
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/10 transition"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4" aria-hidden="true">
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                          <path d="m16 17 5-5-5-5" />
                          <path d="M21 12H9" />
                        </svg>
                        <span>Вийти з акаунта</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playClickSound();
                  setAuthTab("login");
                  setIsAuthOpen(true);
                }}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 min-h-[40px] text-xs font-black uppercase tracking-wide text-[#04140d] shadow-[0_0_16px_rgba(16,185,129,0.25)] transition active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                Увійти
              </button>
            )}
          </div>
        </div>

        {/* Компактна панель навігації для мобільних і середніх екранів */}
        <nav
          aria-label="Мобільна навігація"
          className="xl:hidden flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.05] px-4 py-2 no-scrollbar"
        >
          {NAV_LINKS.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={`mob-${link.href}`}
                href={link.href}
                onClick={() => playClickSound()}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide transition ${
                  isActive
                    ? "bg-emerald-500 text-[#04140d] font-black"
                    : "bg-white/[0.04] text-slate-300 hover:text-white"
                }`}
              >
                <NavIcon kind={link.icon} className="size-3.5 shrink-0" />
                <span>{link.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <AuthModal isOpen={isAuthOpen} initialTab={authTab} onClose={() => setIsAuthOpen(false)} />
      <DailyWheelModal isOpen={isWheelOpen} onClose={() => setIsWheelOpen(false)} />
      <GameStatsModal isOpen={isStatsOpen} onClose={() => setIsStatsOpen(false)} />
      <AdminVaultModal isOpen={isAdminOpen} onClose={() => setIsAdminOpen(false)} />
    </>
  );
}
