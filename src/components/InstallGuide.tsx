"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { canPrompt, devicePlatform, guideIsOpen, isInstalled, openInstallGuide, promptInstall, subscribe } from "@/lib/install";
import Icon from "./Icon";

type Platform = "ios" | "android";

const STEPS: Record<Platform, string[]> = {
  ios: ["Open ESBet in Safari and tap •••", "Tap “Share”", "Select “Add to Home Screen”", "Tap “Add”"],
  android: ["Open ESBet in Chrome and tap ⋮", "Tap “Add to Home screen”", "Tap “Install”"],
};

const STEP_MS = 3500;
const SHOWN = "esbet:install-shown";

const ring = "ring-2 ring-volt ring-offset-2 ring-offset-transparent";
const row = "flex items-center gap-2.5 px-3 py-2 text-[13px]";

function Glyph({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={d} />
    </svg>
  );
}
const SHARE = "M12 15V3m0 0L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7";
const ADD_BOX = "M12 8v8m-4-4h8M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z";
const BOOKMARK = "M6 3h12v18l-6-4-6 4z";
const COPY = "M9 9h11v11H9zM5 15V4h11";
const GLOBE = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-9 9h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18";
const SCREEN = "M3 5h18v11H3zm6 15h6";

function AppIcon({ size }: { size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/icons/192" alt="" width={size} height={size} className="shrink-0 rounded-lg" />;
}

/** A drawing of the phone screen at each step, with the thing to tap ringed. */
function Shot({ platform, step, host }: { platform: Platform; step: number; host: string }) {
  if (platform === "ios") {
    if (step === 0) {
      return (
        <div className="flex w-full items-center gap-2 px-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/70">
            <Icon name="back" size={18} />
          </span>
          <span className="flex h-10 min-w-0 flex-1 items-center justify-center rounded-full bg-white/10 px-4 text-sm text-white">
            <span className="truncate">{host}</span>
          </span>
          <span className={`flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-base font-bold tracking-wider text-white ${ring}`}>•••</span>
        </div>
      );
    }
    if (step === 1) {
      return (
        <div className="w-56 overflow-hidden rounded-2xl bg-[#2b2d31] text-white shadow-xl">
          <div className={`${row} m-1.5 rounded-xl bg-white/10 font-semibold ring-2 ring-volt`}>
            <Glyph d={SHARE} /> Share
          </div>
          <div className={`${row} text-white/70`}>
            <Glyph d={BOOKMARK} /> Add to Bookmarks
          </div>
          <div className={`${row} text-white/70`}>
            <Glyph d={ADD_BOX} /> New Tab
          </div>
        </div>
      );
    }
    if (step === 2) {
      return (
        <div className="w-60 overflow-hidden rounded-2xl bg-[#2b2d31] text-white shadow-xl">
          <div className={`${row} text-white/70`}>
            <Glyph d={COPY} /> Copy
          </div>
          <div className={`${row} m-1.5 rounded-xl bg-white/10 font-semibold ring-2 ring-volt`}>
            <Glyph d={ADD_BOX} /> Add to Home Screen
          </div>
          <div className={`${row} text-white/70`}>
            <Glyph d={BOOKMARK} /> Add Bookmark
          </div>
        </div>
      );
    }
    return (
      <div className="w-64 rounded-2xl bg-[#f2f2f7] p-3 text-black shadow-xl">
        <div className="flex items-center justify-between">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/10">
            <Icon name="close" size={16} />
          </span>
          <span className="text-[13px] font-semibold">Add to Home Screen</span>
          <span className={`rounded-full bg-[#0a84ff] px-3.5 py-1.5 text-[13px] font-semibold text-white ${ring}`}>Add</span>
        </div>
        <div className="mt-3 flex items-center gap-3 rounded-xl bg-white p-2.5">
          <AppIcon size={36} />
          <div className="min-w-0">
            <p className="text-sm font-medium">ESBet</p>
            <p className="truncate text-xs text-black/50">{host}</p>
          </div>
        </div>
      </div>
    );
  }

  if (step === 0) {
    return (
      <div className="flex w-full items-center gap-2.5 bg-white px-3 py-2.5 text-black/70">
        <Icon name="home" size={18} />
        <span className="flex h-9 min-w-0 flex-1 items-center rounded-full bg-[#e8eef7] px-3.5 text-sm text-black">
          <span className="truncate">{host}</span>
        </span>
        <Icon name="plus" size={18} />
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border-2 border-current text-[10px] font-bold">1</span>
        <span className={`flex h-9 w-9 items-center justify-center rounded-full bg-black/10 text-lg font-bold leading-none text-black ${ring}`}>⋮</span>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className="w-60 overflow-hidden rounded-xl bg-white py-1 text-black shadow-xl">
        <div className={`${row} text-black/60`}>
          <Glyph d={GLOBE} /> Translate…
        </div>
        <div className={`${row} mx-1.5 rounded-lg bg-black/10 font-semibold ring-2 ring-volt`}>
          <Glyph d={ADD_BOX} /> Add to Home screen
        </div>
        <div className={`${row} text-black/60`}>
          <Glyph d={SCREEN} /> Desktop site
        </div>
      </div>
    );
  }
  return (
    <div className="w-64 rounded-3xl bg-white p-4 text-black shadow-xl">
      <p className="text-base">Install app</p>
      <div className="mt-3 flex items-center gap-3">
        <AppIcon size={36} />
        <div className="min-w-0">
          <p className="text-sm font-medium">ESBet</p>
          <p className="truncate text-xs text-black/50">{host}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-4 text-[13px] font-semibold text-[#0b57d0]">
        <span>Cancel</span>
        <span className={`rounded-full bg-[#d3e3fd] px-4 py-1.5 ${ring}`}>Install</span>
      </div>
    </div>
  );
}

function Guide() {
  const [platform, setPlatform] = useState<Platform>(() => (devicePlatform() === "ios" ? "ios" : "android"));
  const [step, setStep] = useState(0);
  const oneTap = useSyncExternalStore(subscribe, canPrompt, () => false);
  const steps = STEPS[platform];
  const close = () => openInstallGuide(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && openInstallGuide(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, []);

  // walk through the steps; picking a step by hand restarts the wait
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => setStep((s) => (s + 1) % steps.length), STEP_MS);
    return () => clearTimeout(timer);
  }, [step, steps.length]);

  function choose(next: Platform) {
    setPlatform(next);
    setStep(0);
  }

  return (
    <div className="fixed inset-0 z-[56] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <button type="button" aria-label="Close" onClick={close} className="absolute inset-0 animate-fade bg-black/70" />
      <div className="relative max-h-[92dvh] w-full animate-rise overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AppIcon size={32} />
            <h2 id="install-title" className="text-lg font-bold">
              Download ESBet
            </h2>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:text-ink">
            <Icon name="close" size={22} />
          </button>
        </div>

        <div role="tablist" aria-label="Your phone" className="grid grid-cols-2 gap-1 rounded-full bg-bg p-1">
          {(["ios", "android"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={platform === p}
              onClick={() => choose(p)}
              className={`h-11 rounded-full text-sm font-semibold transition-colors ${platform === p ? "bg-surface-3 text-ink" : "text-muted hover:text-ink"}`}
            >
              {p === "ios" ? "iPhone" : "Android"}
            </button>
          ))}
        </div>

        <div aria-hidden="true" className="relative mt-4 flex h-44 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-surface-3 to-bg">
          <span className="absolute left-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl font-bold text-black">{step + 1}</span>
          <div key={`${platform}-${step}`} className="flex w-full animate-fade items-center justify-center">
            <Shot platform={platform} step={step} host={window.location.host} />
          </div>
        </div>

        <ol className="mt-4 space-y-1">
          {steps.map((text, i) => (
            <li key={text}>
              <button
                type="button"
                onClick={() => setStep(i)}
                aria-current={i === step ? "step" : undefined}
                className={`flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm transition-colors ${i === step ? "bg-surface-2 font-semibold text-ink" : "text-muted hover:text-ink"}`}
              >
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i === step ? "bg-volt text-bg" : "border border-line"}`}>{i + 1}</span>
                {text}
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-2 px-2 text-xs text-muted">
          {platform === "ios"
            ? "It must be Safari. On older iPhones the Share button is already at the bottom of the screen, so skip step 1."
            : "Some phones say “Install app” in the menu instead."}
        </p>

        {oneTap && platform === "android" && (
          <button
            type="button"
            onClick={async () => {
              if (await promptInstall()) close();
            }}
            className="mt-4 h-12 w-full rounded-md bg-volt text-base font-bold text-bg hover:bg-volt-dim"
          >
            Install now
          </button>
        )}
        <button type="button" onClick={close} className="mt-3 h-12 w-full rounded-md bg-surface-3 text-base font-semibold text-ink hover:bg-surface-2">
          Close
        </button>
      </div>
    </div>
  );
}

/** The "how to install" popup. Mounted once; opened with openInstallGuide(). */
export default function InstallGuide() {
  const open = useSyncExternalStore(subscribe, guideIsOpen, () => false);

  // show it on every visit to the site, once per visit, until the app is installed
  useEffect(() => {
    if (isInstalled()) return;
    try {
      if (sessionStorage.getItem(SHOWN)) return;
      sessionStorage.setItem(SHOWN, "1");
    } catch {}
    const timer = setTimeout(() => openInstallGuide(), 800);
    return () => clearTimeout(timer);
  }, []);

  return open ? <Guide /> : null;
}
