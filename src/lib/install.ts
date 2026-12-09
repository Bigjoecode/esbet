/** Installing the site as an app: the browser's install offer, and whether the install guide is open. */

/** Chrome's install event. Not in the standard DOM types. */
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// the browser offers installation once, possibly before any component mounts, so keep the offer here
let installEvent: InstallEvent | null = null;
let guideOpen = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    guideOpen = false;
    changed();
  });
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** True when the browser can show its own one-tap install prompt. */
export const canPrompt = () => installEvent !== null;
export const guideIsOpen = () => guideOpen;

export function openInstallGuide(open = true) {
  guideOpen = open;
  changed();
}

/** Show the browser's install prompt. Resolves true if the user installed. */
export async function promptInstall() {
  if (!installEvent) return false;
  const event = installEvent;
  await event.prompt();
  const { outcome } = await event.userChoice;
  installEvent = null; // an offer can be used once
  changed();
  return outcome === "accepted";
}

/** True when the site is already running as an installed app. */
export function isInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function devicePlatform(): "ios" | "android" | "other" {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, but a Mac has no touch screen
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "other";
}
