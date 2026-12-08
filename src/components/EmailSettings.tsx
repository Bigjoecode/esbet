"use client";

import { useState } from "react";
import { actions, post, useStore } from "@/lib/store";

const input = "h-11 w-full rounded-md border border-line bg-bg px-3 text-sm placeholder:text-muted/60";
const primary = "h-11 shrink-0 rounded-md bg-volt px-4 text-sm font-bold text-bg hover:bg-volt-dim disabled:opacity-50";
const secondary = "h-11 shrink-0 rounded-md border border-line px-4 text-sm font-semibold hover:border-muted disabled:opacity-50";

/** The account's email address: verify it with an emailed code, or change it. */
export default function EmailSettings() {
  const user = useStore((s) => s.user);
  const emailOn = useStore((s) => s.emailOn);
  const [code, setCode] = useState("");
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  async function send(url: string, body: Record<string, unknown>, done: string) {
    setBusy(true);
    setError(null);
    try {
      const { ok, data } = await post(url, body);
      if (ok) {
        actions.applyAccount(data.account);
        actions.toast(done, "success");
      } else setError(data.error ?? "That did not work. Try again.");
      setBusy(false);
      return ok;
    } catch {
      setError("Connection problem. Check your network and try again.");
      setBusy(false);
      return false;
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (await send("/api/auth/verify", { code }, "Email address verified.")) setCode("");
  }
  async function change(e: React.FormEvent) {
    e.preventDefault();
    const sent = await send("/api/auth/email", { email, password }, emailOn ? "We emailed you a verification code." : "Email address saved.");
    if (!sent) return;
    setEditing(false);
    setEmail("");
    setPassword("");
  }

  return (
    <div className="mt-2 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{user.email ?? "No email address"}</p>
          <p className={`text-xs ${user.emailVerified ? "text-up" : "text-muted"}`}>
            {user.emailVerified
              ? "Verified. Used to reset your password."
              : !user.email
                ? "Add one so you can reset your password."
                : emailOn
                  ? "Not verified yet."
                  : "Email verification is not switched on yet."}
          </p>
        </div>
        <button
          type="button"
          className={secondary}
          onClick={() => {
            setEditing(!editing);
            setError(null);
          }}
        >
          {editing ? "Cancel" : user.email ? "Change" : "Add email"}
        </button>
      </div>

      {editing ? (
        <form onSubmit={change} className="mt-3 space-y-2" noValidate>
          <label className="block text-xs font-medium text-muted">
            New email address
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`${input} mt-1 text-ink`}
            />
          </label>
          {user.emailVerified && (
            <label className="block text-xs font-medium text-muted">
              Your password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${input} mt-1 text-ink`}
              />
            </label>
          )}
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Saving…" : "Save email"}
          </button>
        </form>
      ) : (
        emailOn &&
        user.email &&
        !user.emailVerified && (
          <form onSubmit={verify} className="mt-3" noValidate>
            <label htmlFor="verify-code" className="mb-1 block text-xs font-medium text-muted">
              Enter the 6-digit code we emailed to you
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="verify-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className={`${input} w-36 tracking-[0.3em] tabular-nums`}
              />
              <button type="submit" disabled={busy || code.length !== 6} className={primary}>
                Verify
              </button>
              <button
                type="button"
                disabled={busy}
                className={secondary}
                onClick={() => send("/api/auth/email", {}, "We emailed you a new code.")}
              >
                Send a new code
              </button>
            </div>
          </form>
        )
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-md bg-down/10 px-3 py-2 text-sm text-down">
          {error}
        </p>
      )}
    </div>
  );
}
