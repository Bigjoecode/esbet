"use client";

import { useEffect, useState } from "react";
import { actions } from "@/lib/store";

/** Chrome's install event. Not in the standard DOM types. */
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// the browser offers installation once, possibly before this component mounts, so keep the offer here
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
    listeners.forEach((fn) => fn());
  });
}

/** Register the service worker that shows notifications. Safe to call on every page load. */
export function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }
}

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

const DISMISSED = "esbet:install-dismissed";
const DISMISS_DAYS = 14;

/**
 * Offer to install the app, at the top of every page. Chrome and Android browsers get a
 * one-tap Install button. Safari on iPhone has no install prompt, so it gets the steps.
 * Hidden once installed, and for two weeks after "Not now".
 */
export function InstallBanner() {
  const [mode, setMode] = useState<"hidden" | "prompt" | "ios">("hidden");

  useEffect(() => {
    const update = () => {
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      let dismissed = 0;
      try {
        dismissed = Number(localStorage.getItem(DISMISSED) ?? 0);
      } catch {}
      if (standalone || Date.now() - dismissed < DISMISS_DAYS * 86_400_000) return setMode("hidden");
      const ua = navigator.userAgent;
      // iPadOS reports itself as a Mac, but a Mac has no touch screen
      const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      const safari = ios && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
      setMode(installEvent ? "prompt" : safari ? "ios" : "hidden");
    };
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  if (mode === "hidden") return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED, String(Date.now()));
    } catch {}
    setMode("hidden");
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    listeners.forEach((fn) => fn());
  }

  return (
    <aside aria-label="Install the app" className="mb-4 flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/192" alt="" width={40} height={40} className="shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Get the ESBet app</p>
        <p className="text-xs text-muted">
          {mode === "prompt"
            ? "Install it on your phone. Opens full screen, no app store needed."
            : "Tap the Share button in Safari, then “Add to Home Screen”."}
        </p>
      </div>
      {mode === "prompt" && (
        <button type="button" onClick={install} className="h-11 shrink-0 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim">
          Install
        </button>
      )}
      <button type="button" onClick={dismiss} className="h-11 shrink-0 rounded-md px-2 text-sm font-medium text-muted hover:text-ink">
        Not now
      </button>
    </aside>
  );
}

const button = "h-11 shrink-0 rounded-md border border-line px-4 text-sm font-semibold hover:border-muted disabled:opacity-50";

/** Install the site as an app, and switch bet-result notifications on or off for this device. */
export default function AppSettings() {
  const [canInstall, setCanInstall] = useState(false);
  const [state, setState] = useState<"loading" | "unsupported" | "blocked" | "off" | "on">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const update = () => setCanInstall(installEvent !== null);
    update();
    listeners.add(update);

    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState("unsupported");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const registration = await navigator.serviceWorker.ready;
      setState((await registration.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));

    return () => {
      listeners.delete(update);
    };
  }, []);

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    setCanInstall(false);
  }

  async function turnOn() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setState(Notification.permission === "denied" ? "blocked" : "off");
        return;
      }
      const { publicKey } = await (await fetch("/api/push", { cache: "no-store" })).json();
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      });
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      if (!res.ok) {
        await subscription.unsubscribe();
        throw new Error("not saved");
      }
      setState("on");
      actions.toast("Notifications are on for this device.", "success");
    } catch {
      actions.toast("Notifications could not be turned on. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setState("off");
      actions.toast("Notifications are off for this device.", "info");
    } catch {
      actions.toast("Notifications could not be turned off. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 space-y-3 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Bet result notifications</p>
          <p className="text-xs text-muted">
            {state === "on"
              ? "On for this device. We tell you when a bet wins, loses or is void."
              : state === "blocked"
                ? "Blocked in this browser. Allow notifications for this site in your browser settings."
                : state === "unsupported"
                  ? "Not available in this browser. On iPhone, add ESBet to your Home Screen first, then open it from there."
                  : "Get a message when your bet is settled, even with the site closed."}
          </p>
        </div>
        {(state === "on" || state === "off") && (
          <button type="button" disabled={busy} onClick={state === "on" ? turnOff : turnOn} className={button}>
            {busy ? "Please wait…" : state === "on" ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      {canInstall && (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Install the ESBet app</p>
            <p className="text-xs text-muted">Opens full screen from your home screen. No app store needed.</p>
          </div>
          <button type="button" onClick={install} className="h-11 shrink-0 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim">
            Install
          </button>
        </div>
      )}
    </div>
  );
}
