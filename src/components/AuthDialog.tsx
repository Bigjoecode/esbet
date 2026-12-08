"use client";

import { useEffect, useRef, useState } from "react";
import { LIMITS, naira } from "@/lib/format";
import { actions, useStore } from "@/lib/store";
import Icon from "./Icon";

const input =
  "h-12 w-full rounded-md border bg-bg px-3 text-base placeholder:text-muted/60 aria-[invalid=true]:border-down border-line";

function Form({ mode }: { mode: "login" | "register" }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [adult, setAdult] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ error: string; field?: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const register = mode === "register";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const result = await actions.authenticate(mode, register ? { name, phone, password, adult } : { phone, password });
    setBusy(false);
    setError(result);
    if (result?.field) formRef.current?.querySelector<HTMLElement>(`[name="${result.field}"]`)?.focus();
  }

  const invalid = (field: string) => (error?.field === field ? true : undefined);

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
      {register && (
        <div>
          <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium">
            Full name
          </label>
          <input
            id="auth-name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            aria-invalid={invalid("name")}
            className={input}
          />
        </div>
      )}
      <div>
        <label htmlFor="auth-phone" className="mb-1.5 block text-sm font-medium">
          Mobile number
        </label>
        <input
          id="auth-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="0803 123 4567"
          autoComplete="tel"
          aria-invalid={invalid("phone")}
          className={input}
        />
      </div>
      <div>
        <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium">
          Password
        </label>
        <div className="relative">
          <input
            id="auth-password"
            name="password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={register ? "new-password" : "current-password"}
            aria-invalid={invalid("password")}
            aria-describedby={register ? "auth-password-help" : undefined}
            className={`${input} pr-16`}
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            aria-pressed={show}
            className="absolute inset-y-0 right-0 px-3 text-sm font-semibold text-muted hover:text-ink"
          >
            {show ? "Hide" : "Show"}
          </button>
        </div>
        {register && (
          <p id="auth-password-help" className="mt-1.5 text-xs text-muted">
            At least 8 characters.
          </p>
        )}
      </div>
      {register && (
        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="adult"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            aria-invalid={invalid("adult")}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#c8f53c]"
          />
          <span>I am 18 or older and I understand this is a demo with play money.</span>
        </label>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-down/10 px-3 py-2 text-sm text-down">
          {error.error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-md bg-volt text-base font-bold text-bg transition-colors hover:bg-volt-dim disabled:opacity-50"
      >
        {busy ? "Please wait…" : register ? "Create account" : "Log in"}
      </button>
    </form>
  );
}

export default function AuthDialog() {
  const mode = useStore((s) => s.authOpen);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && actions.openAuth(null);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("input")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mode]);

  if (!mode) return null;
  const register = mode === "register";
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button
        type="button"
        aria-label="Close"
        onClick={() => actions.openAuth(null)}
        className="absolute inset-0 animate-fade bg-black/70"
      />
      <div
        ref={panel}
        className="relative max-h-[92dvh] w-full animate-rise overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="auth-title" className="font-display text-3xl font-bold uppercase tracking-wide">
              {register ? "Join ESBet" : "Log in"}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {register
                ? `Start with ${naira(LIMITS.startingBalance).replace(".00", "")} in demo credits.`
                : "Welcome back. Your bets and balance are saved to your account."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => actions.openAuth(null)}
            aria-label="Close"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:text-ink"
          >
            <Icon name="close" />
          </button>
        </div>
        {/* key resets the fields when switching between log in and register */}
        <Form key={mode} mode={mode} />
        <p className="mt-4 text-center text-sm text-muted">
          {register ? "Already have an account?" : "New to ESBet?"}{" "}
          <button
            type="button"
            onClick={() => actions.openAuth(register ? "login" : "register")}
            className="min-h-11 font-semibold text-volt hover:underline"
          >
            {register ? "Log in" : "Create an account"}
          </button>
        </p>
      </div>
    </div>
  );
}
