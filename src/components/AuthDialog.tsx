"use client";

import { useEffect, useRef, useState } from "react";
import { LIMITS, money } from "@/lib/format";
import { useDemo } from "./Demo";
import { actions, post, useStore } from "@/lib/store";
import Icon from "./Icon";

const input =
  "h-12 w-full rounded-md border bg-bg px-3 text-base placeholder:text-muted/60 aria-[invalid=true]:border-down border-line";

function Form({ mode }: { mode: "login" | "register" }) {
  const demo = useDemo();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  // a referral link (/?ref=CODE) leaves its code here for the sign-up form
  const [ref, setRef] = useState(() => (typeof window === "undefined" ? "" : (localStorage.getItem("esbet:ref") ?? "")));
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
    const result = await actions.authenticate(mode, register ? { name, phone, email, password, adult, ref } : { phone, password });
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
        <p id="auth-phone-hint" className="mb-1.5 text-xs text-muted">
          Include your country code, for example +1 or +44.
        </p>
        <input
          id="auth-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+1 202 555 0123"
          autoComplete="tel"
          aria-describedby="auth-phone-hint"
          aria-invalid={invalid("phone")}
          className={input}
        />
      </div>
      {register && (
        <div>
          <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium">
            Email address
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            aria-invalid={invalid("email")}
            aria-describedby="auth-email-help"
            className={input}
          />
          <p id="auth-email-help" className="mt-1.5 text-xs text-muted">
            Used to verify your account and reset your password.
          </p>
        </div>
      )}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="auth-password" className="block text-sm font-medium">
            Password
          </label>
          {!register && (
            <button
              type="button"
              onClick={() => actions.openAuth("reset")}
              className="text-sm font-semibold text-volt hover:underline"
            >
              Forgot password?
            </button>
          )}
        </div>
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
        <div>
          <label htmlFor="auth-ref" className="mb-1.5 block text-sm font-medium">
            Referral code <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="auth-ref"
            name="ref"
            value={ref}
            onChange={(e) => setRef(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            aria-invalid={invalid("ref")}
            className={`${input} font-mono tracking-widest`}
          />
        </div>
      )}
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
          <span>{demo ? "I am 18 or older and I understand this is a demo with play money." : "I am 18 or older."}</span>
        </label>
      )}
      {register && (
        <p className="text-xs text-muted">
          By joining you agree to our{" "}
          <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-ink underline hover:text-volt">
            privacy policy
          </a>
          .
        </p>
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

/** Password reset: ask for a code by phone or email, then set a new password with it. */
function ResetForm() {
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post("/api/auth/reset", sent ? { identifier, code, password } : { identifier });
      if (!ok) setError(data.error ?? "That did not work. Try again.");
      else if (!sent) setSent(true);
      else {
        actions.applyAccount(data.account);
        actions.openAuth(null);
        actions.toast("Password changed. You are logged in.", "success");
      }
    } catch {
      setError("Connection problem. Check your network and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label htmlFor="reset-id" className="mb-1.5 block text-sm font-medium">
          Mobile number or email
        </label>
        <input
          id="reset-id"
          name="identifier"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          readOnly={sent}
          autoComplete="username"
          placeholder="+1 202 555 0123"
          className={`${input} read-only:text-muted`}
        />
      </div>
      {sent && (
        <>
          <p role="status" className="rounded-md bg-surface-2 px-3 py-2 text-sm text-muted">
            If that account has a verified email, we have sent it a 6-digit code. It expires in 15 minutes.
          </p>
          <div>
            <label htmlFor="reset-code" className="mb-1.5 block text-sm font-medium">
              Code from the email
            </label>
            <input
              id="reset-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${input} tracking-[0.4em] tabular-nums`}
            />
          </div>
          <div>
            <label htmlFor="reset-password" className="mb-1.5 block text-sm font-medium">
              New password
            </label>
            <input
              id="reset-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="reset-password-help"
              className={input}
            />
            <p id="reset-password-help" className="mt-1.5 text-xs text-muted">
              At least 8 characters.
            </p>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-down/10 px-3 py-2 text-sm text-down">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-md bg-volt text-base font-bold text-bg transition-colors hover:bg-volt-dim disabled:opacity-50"
      >
        {busy ? "Please wait…" : sent ? "Change password" : "Send reset code"}
      </button>
    </form>
  );
}

export default function AuthDialog() {
  const demo = useDemo();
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
              {register ? "Join ESBet" : mode === "reset" ? "Reset password" : "Log in"}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {register
                ? demo
                  ? `Start with ${money(LIMITS.startingBalance).replace(".00", "")} in demo credits.`
                  : "Create your account to start betting."
                : mode === "reset"
                  ? "We will email a code to the address on your account."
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
        {mode === "reset" ? <ResetForm /> : <Form key={mode} mode={mode} />}
        <p className="mt-4 text-center text-sm text-muted">
          {register ? "Already have an account?" : mode === "reset" ? "Remembered it?" : "New to ESBet?"}{" "}
          <button
            type="button"
            onClick={() => actions.openAuth(mode === "login" ? "register" : "login")}
            className="min-h-11 font-semibold text-volt hover:underline"
          >
            {mode === "login" ? "Create an account" : "Log in"}
          </button>
        </p>
      </div>
    </div>
  );
}
