"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect } from "react";
import { SPORTS, SPORT_ORDER, visibleLeagues } from "@/lib/catalog";
import { money } from "@/lib/format";
import { actions, getState, useStore } from "@/lib/store";
import { Flag } from "./Art";
import { InstallBanner, InstallLink, registerServiceWorker } from "./AppSettings";
import AuthDialog from "./AuthDialog";
import BetSlip from "./BetSlip";
import InstallGuide from "./InstallGuide";
import { DemoContext, useDemo } from "./Demo";
import Icon, { type IconName } from "./Icon";

const NAV = [
  { href: "/", label: "Sports" },
  { href: "/live", label: "Live" },
  { href: "/virtuals", label: "Virtuals" },
  { href: "/promotions", label: "Promotions" },
  { href: "/bets", label: "My Bets" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/sport") || pathname.startsWith("/league");
  return pathname.startsWith(href);
}

function Header() {
  const pathname = usePathname();
  const balance = useStore((s) => s.balance);
  const session = useStore((s) => s.session);
  const user = useStore((s) => s.user);
  const isAdmin = useStore((s) => s.isAdmin);
  const demo = useDemo();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur">
      <p className="bg-surface-2 px-3 py-1 text-center text-xs text-muted">
        {demo ? "Demo mode: play money only, no real stakes or winnings. 18+" : "18+ only. Betting can be addictive. Play responsibly."}
      </p>
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-6 px-3 sm:px-4">
        <Link href="/" aria-label="ESBet home" className="font-display text-2xl font-bold tracking-tight">
          <span className="rounded bg-volt px-1.5 text-bg">ES</span>
          <span className="ml-0.5">BET</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center rounded-md px-3 text-sm font-semibold transition-colors ${
                  active ? "bg-surface-2 text-volt" : "text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {session === "loading" ? (
            <span className="skeleton h-10 w-36 rounded-md" aria-hidden="true" />
          ) : session === "guest" ? (
            <>
              <button
                type="button"
                onClick={() => actions.openAuth("login")}
                className="h-10 rounded-md border border-line px-4 text-sm font-semibold transition-colors hover:border-muted"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => actions.openAuth("register")}
                className="h-10 rounded-md bg-volt px-4 text-sm font-bold text-bg transition-colors hover:bg-volt-dim"
              >
                Join
              </button>
            </>
          ) : (
            <>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="flex h-10 items-center rounded-md border border-gold/50 px-2.5 text-sm font-semibold text-gold hover:bg-gold/10 sm:px-3"
                >
                  Admin
                </Link>
              )}
              <Link
                href="/wallet"
                aria-label={`Wallet, balance ${money(balance)}`}
                className="flex h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm font-semibold tabular-nums hover:border-muted"
              >
                <Icon name="wallet" size={16} className="text-muted" />
                {money(balance)}
              </Link>
              <Link
                href="/wallet"
                className="hidden h-10 items-center gap-1 rounded-md bg-volt px-3 text-sm font-bold text-bg transition-colors hover:bg-volt-dim sm:flex"
              >
                <Icon name="plus" size={16} /> Deposit
              </Link>
              <Link
                href="/wallet"
                aria-label={`Account: ${user?.name}`}
                title={user?.name}
                className="hidden h-10 w-10 items-center justify-center rounded-full bg-surface-3 font-display text-lg font-bold uppercase hover:bg-line md:flex"
              >
                {user?.name.charAt(0)}
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Sidebar({ realOdds }: { realOdds: boolean }) {
  const pathname = usePathname();
  const leagues = visibleLeagues(realOdds);
  return (
    <nav aria-label="Sports and leagues" className="thin-scrollbar h-full overflow-y-auto p-3">
      <Link
        href="/virtuals"
        aria-current={pathname === "/virtuals" ? "page" : undefined}
        className={`mb-4 flex h-10 items-center justify-between rounded-md border border-gold/40 px-2.5 text-sm font-bold transition-colors hover:bg-gold/10 ${
          pathname === "/virtuals" ? "text-volt" : "text-gold"
        }`}
      >
        Virtual League
        <span className="text-xs font-semibold text-muted">every 3 min</span>
      </Link>
      <Link
        href="/specials"
        aria-current={pathname === "/specials" ? "page" : undefined}
        className={`mb-4 flex h-10 items-center gap-2.5 rounded-md px-2 text-sm font-bold transition-colors hover:bg-surface-2 ${
          pathname === "/specials" ? "text-volt" : ""
        }`}
      >
        <Icon name="trophy" size={18} />
        Specials
      </Link>
      {SPORT_ORDER.map((sport) => (
        <div key={sport} className="mb-4">
          <Link
            href={`/sport/${sport}`}
            className={`flex h-10 items-center gap-2.5 rounded-md px-2 text-sm font-bold transition-colors hover:bg-surface-2 ${
              pathname === `/sport/${sport}` ? "text-volt" : ""
            }`}
          >
            <Icon name={sport as IconName} size={18} />
            {SPORTS[sport].name}
          </Link>
          <ul>
            {leagues.filter((l) => l.sport === sport).map((l) => {
              const active = pathname === `/league/${l.id}`;
              return (
                <li key={l.id}>
                  <Link
                    href={`/league/${l.id}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-9 items-center justify-between gap-2 rounded-md py-1.5 pl-2.5 pr-2 text-sm transition-colors hover:bg-surface-2 hover:text-ink ${
                      active ? "bg-surface-2 text-volt" : "text-muted"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Flag cc={l.cc} size={18} />
                      <span className="truncate">{l.name}</span>
                    </span>
                    <span className="shrink-0 text-xs opacity-70">{l.country}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function BottomNav() {
  const pathname = usePathname();
  const count = useStore((s) => s.slip.length);
  const openBets = useStore((s) => s.bets).filter((b) => b.status === "open").length;
  const items: { href: string; label: string; icon: IconName }[] = [
    { href: "/", label: "Sports", icon: "home" },
    { href: "/live", label: "Live", icon: "live" },
  ];
  const tail: { href: string; label: string; icon: IconName; badge?: number }[] = [
    { href: "/bets", label: "My Bets", icon: "bets", badge: openBets },
    { href: "/wallet", label: "Wallet", icon: "wallet" },
  ];
  const link = (item: { href: string; label: string; icon: IconName; badge?: number }) => {
    const active = isActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
          active ? "text-volt" : "text-muted"
        }`}
      >
        <Icon name={item.icon} size={22} />
        {item.label}
        {item.badge ? (
          <span className="absolute right-1/2 top-1.5 translate-x-5 rounded-full bg-surface-3 px-1.5 text-[11px] font-bold text-ink tabular-nums">
            {item.badge}
          </span>
        ) : null}
      </Link>
    );
  };
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 flex h-16 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {items.map(link)}
      <button
        type="button"
        onClick={() => actions.setSlipOpen(true)}
        aria-label={`Open bet slip, ${count} selection${count === 1 ? "" : "s"}`}
        className="relative flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-ink"
      >
        <span className="relative -mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-volt text-bg shadow-lg shadow-black/40">
          <Icon name="slip" size={22} />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-live px-1 text-[11px] font-bold text-white tabular-nums">
              {count}
            </span>
          )}
        </span>
        Bet Slip
      </button>
      {tail.map(link)}
    </nav>
  );
}

function MobileSlip() {
  const open = useStore((s) => s.slipOpen);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && actions.setSlipOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Bet slip">
      <button
        type="button"
        aria-label="Close bet slip"
        onClick={() => actions.setSlipOpen(false)}
        className="absolute inset-0 animate-fade bg-black/60"
      />
      <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] animate-rise flex-col rounded-t-2xl border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <BetSlip onClose={() => actions.setSlipOpen(false)} />
      </div>
    </div>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      {toasts.map((t) => (
        <p
          key={t.id}
          className={`animate-rise rounded-lg border px-4 py-2.5 text-sm font-medium shadow-xl shadow-black/50 ${
            t.kind === "success"
              ? "border-up/40 bg-[#0f2a22] text-up"
              : t.kind === "error"
                ? "border-down/40 bg-[#2d1416] text-down"
                : "border-line bg-surface-3 text-ink"
          }`}
        >
          {t.text}
        </p>
      ))}
    </div>
  );
}

/**
 * Loads the session once, then re-reads the account every 15 seconds while the
 * user has open bets. The server settles finished bets on each read.
 */
function useSession() {
  useEffect(() => {
    actions.hydrate();
    registerServiceWorker();
    // remember the code from a referral link until the visitor signs up
    const ref = new URLSearchParams(window.location.search).get("ref")?.toUpperCase() ?? "";
    if (/^[A-Z0-9]{6,12}$/.test(ref)) localStorage.setItem("esbet:ref", ref);
    const check = () => {
      const { session, bets } = getState();
      if (document.hidden || session !== "user") return;
      if (bets.some((b) => b.status === "open")) void actions.refresh();
    };
    const timer = setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
}

export default function AppShell({ children, realOdds, demo }: { children: React.ReactNode; realOdds: boolean; demo: boolean }) {
  useSession();
  return (
    <DemoContext.Provider value={demo}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-volt focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-bg"
      >
        Skip to main content
      </a>
      {/* navigation reads the URL, so it streams in on routes with runtime params */}
      <Suspense fallback={<div className="h-[84px] border-b border-line" />}>
        <Header />
      </Suspense>
      <div className="mx-auto flex max-w-[1500px]">
        <aside className="sticky top-[84px] hidden h-[calc(100dvh-84px)] w-60 shrink-0 border-r border-line xl:block">
          <Suspense fallback={null}>
            <Sidebar realOdds={realOdds} />
          </Suspense>
        </aside>
        <main id="main" className="min-w-0 flex-1 px-3 pb-28 pt-4 sm:px-4 lg:pb-10">
          <InstallBanner />
          {children}
          <footer className="mt-12 border-t border-line pt-6 text-xs leading-relaxed text-muted">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-muted text-[11px] font-bold">
                18+
              </span>
              <Link href="/responsible-gaming" className="font-semibold text-ink hover:text-volt">
                Responsible gaming
              </Link>
              <Link href="/privacy" className="hover:text-ink">
                Privacy policy
              </Link>
              <Link href="/promotions" className="hover:text-ink">
                Promotions
              </Link>
              <Link href="/wallet" className="hover:text-ink">
                Wallet
              </Link>
              <InstallLink className="font-semibold text-volt hover:underline" />
            </div>
            <p className="mt-4 max-w-2xl">
              {demo
                ? "ESBet is running in demo mode. Fixtures, scores and odds are simulated and all balances are play money with no cash value. "
                : "ESBet is for adults aged 18 and over. "}
              Betting can be addictive. Play responsibly.
            </p>
          </footer>
        </main>
        <aside className="sticky top-[84px] hidden h-[calc(100dvh-84px)] w-[340px] shrink-0 border-l border-line bg-surface lg:block">
          <BetSlip />
        </aside>
      </div>
      <Suspense fallback={null}>
        <BottomNav />
      </Suspense>
      <MobileSlip />
      <AuthDialog />
      <InstallGuide />
      <Toasts />
    </DemoContext.Provider>
  );
}
