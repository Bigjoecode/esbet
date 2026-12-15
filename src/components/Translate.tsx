"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Icon from "./Icon";

/**
 * One-tap translation into any language, free, via Google's website translate element.
 * Our own globe menu sets the target language (stored in the `googtrans` cookie Google
 * reads) and reloads; the element then translates the page on load. English visitors never
 * load Google's script, so they stay on clean React. A first-visit banner offers to
 * translate when the browser's language is one we list.
 *
 * Google Translate rewrites text nodes, which can trip React's DOM clean-up; the guard
 * below makes removeChild/insertBefore tolerant so that never throws.
 */

interface GoogleTranslate {
  TranslateElement: new (opts: { pageLanguage: string; autoDisplay: boolean }, el: string) => void;
}
declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: { translate: GoogleTranslate };
    __esbetTxGuard?: boolean;
  }
}

// Languages offered in the picker (native names). Google can translate well beyond these.
const LANGS: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "fr", name: "Français" },
  { code: "es", name: "Español" },
  { code: "pt", name: "Português" },
  { code: "ar", name: "العربية" },
  { code: "de", name: "Deutsch" },
  { code: "it", name: "Italiano" },
  { code: "nl", name: "Nederlands" },
  { code: "ru", name: "Русский" },
  { code: "tr", name: "Türkçe" },
  { code: "zh-CN", name: "中文" },
  { code: "ja", name: "日本語" },
  { code: "ko", name: "한국어" },
  { code: "hi", name: "हिन्दी" },
  { code: "ur", name: "اردو" },
  { code: "id", name: "Bahasa Indonesia" },
  { code: "sw", name: "Kiswahili" },
  { code: "ha", name: "Hausa" },
  { code: "yo", name: "Yorùbá" },
  { code: "ig", name: "Igbo" },
  { code: "am", name: "አማርኛ" },
  { code: "pt-PT", name: "Português (Portugal)" },
  { code: "th", name: "ไทย" },
  { code: "vi", name: "Tiếng Việt" },
  { code: "fil", name: "Filipino" },
  { code: "pl", name: "Polski" },
  { code: "uk", name: "Українська" },
  { code: "ro", name: "Română" },
  { code: "el", name: "Ελληνικά" },
  { code: "fa", name: "فارسی" },
];
const NAME = new Map(LANGS.map((l) => [l.code, l.name]));

/** Make DOM clean-up tolerant of the text nodes Google Translate swaps out. Runs once. */
function installGuard() {
  if (typeof window === "undefined" || window.__esbetTxGuard) return;
  window.__esbetTxGuard = true;
  const rm = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) return child;
    return rm.call(this, child) as T;
  };
  const ins = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(node: T, ref: Node | null): T {
    if (ref && ref.parentNode !== this) return node;
    return ins.call(this, node, ref) as T;
  };
}

function currentLang(): string {
  if (typeof document === "undefined") return "en";
  const m = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  const code = m ? decodeURIComponent(m[1]).split("/")[2] : "";
  return code || "en";
}

function setLang(code: string) {
  const host = location.hostname;
  const expire = "expires=Thu, 01 Jan 1970 00:00:00 GMT";
  // clear any previous value (host-only and domain-wide), then set the new one
  document.cookie = `googtrans=; path=/; ${expire}`;
  document.cookie = `googtrans=; path=/; domain=.${host}; ${expire}`;
  if (code !== "en") {
    const val = encodeURIComponent(`/en/${code}`);
    document.cookie = `googtrans=${val}; path=/`;
    document.cookie = `googtrans=${val}; path=/; domain=.${host}`;
  }
  location.reload();
}

function loadWidget() {
  if (document.getElementById("google-translate-script")) return;
  window.googleTranslateElementInit = () => {
    if (window.google?.translate) new window.google.translate.TranslateElement({ pageLanguage: "en", autoDisplay: false }, "google_translate_element");
  };
  const s = document.createElement("script");
  s.id = "google-translate-script";
  s.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
  document.body.appendChild(s);
}

export default function Translate() {
  const lang = useSyncExternalStore(() => () => {}, currentLang, () => "en");
  const [open, setOpen] = useState(false);
  const [suggest, setSuggest] = useState<string | null>(null);

  // load Google's widget (and the DOM guard it needs) only when a translation is active
  useEffect(() => {
    if (lang !== "en") {
      installGuard();
      loadWidget();
    }
  }, [lang]);

  // first visit in a non-English browser language we support: offer to translate
  useEffect(() => {
    if (lang !== "en") return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem("esbet:lang-offered") === "1";
    } catch {}
    if (dismissed) return;
    const nav = (navigator.language || "").toLowerCase();
    const code = LANGS.find((l) => l.code !== "en" && (nav === l.code.toLowerCase() || nav.split("-")[0] === l.code.split("-")[0]))?.code;
    if (!code) return;
    const t = setTimeout(() => setSuggest(code), 1200);
    return () => clearTimeout(t);
  }, [lang]);

  const dismissSuggest = () => {
    try {
      localStorage.setItem("esbet:lang-offered", "1");
    } catch {}
    setSuggest(null);
  };

  return (
    <>
      <div className="relative" translate="no">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Choose language"
          className="flex h-10 items-center gap-1 rounded-md border border-line px-2 text-sm font-semibold text-muted transition-colors hover:border-muted hover:text-ink"
        >
          <Icon name="globe" size={18} />
          <span className="hidden sm:inline">{(lang === "en" ? "EN" : lang).toUpperCase().slice(0, 5)}</span>
        </button>
        {open && (
          <>
            <button type="button" aria-hidden="true" tabIndex={-1} onClick={() => setOpen(false)} className="fixed inset-0 z-40 cursor-default" />
            <div className="absolute right-0 z-50 mt-1 max-h-80 w-52 overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-xl shadow-black/40">
              {LANGS.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLang(l.code)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface-2 ${l.code === lang ? "text-volt" : "text-ink"}`}
                >
                  {l.name}
                  {l.code === lang && <Icon name="check" size={15} />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {suggest && (
        <div translate="no" className="fixed inset-x-0 bottom-0 z-[60] flex items-center gap-3 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl shadow-black/50 lg:bottom-4 lg:left-1/2 lg:right-auto lg:w-[26rem] lg:-translate-x-1/2 lg:rounded-xl lg:border">
          <Icon name="globe" size={20} className="shrink-0 text-volt" />
          <p className="flex-1 text-sm">View ESBet in <b>{NAME.get(suggest)}</b>?</p>
          <button type="button" onClick={dismissSuggest} className="h-9 rounded-md px-3 text-sm font-semibold text-muted hover:text-ink">No thanks</button>
          <button type="button" onClick={() => setLang(suggest)} className="h-9 rounded-md bg-volt px-3 text-sm font-bold text-bg hover:bg-volt-dim">Translate</button>
        </div>
      )}

      <div id="google_translate_element" className="sr-only" aria-hidden="true" />
    </>
  );
}
