"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { resilientFetch } from "@/lib/resilientFetch";

function csrfToken() {
  return decodeURIComponent(
    document.cookie
      .split("; ")
      .find((entry) => entry.startsWith("csrf_token="))
      ?.split("=")
      .slice(1)
      .join("=") || "",
  );
}

export function StaffMfaSetup() {
  const router = useRouter();
  const { session } = useStaffSession();
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!session) return null;

  async function startSetup() {
    setBusy(true);
    setError("");
    try {
      const response = await resilientFetch("/api/operations-auth/mfa/setup", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "x-csrf-token": csrfToken() },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start setup");
      setSecret(result.secret);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start setup");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const response = await resilientFetch("/api/operations-auth/mfa/confirm", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken(),
        },
        body: JSON.stringify({
          secret,
          code: data.get("code"),
          password: data.get("password"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not enable MFA");
      form.reset();
      setSecret("");
      await resilientFetch("/api/operations-auth/logout", {
        method: "POST",
        credentials: "include",
        headers: { "x-csrf-token": csrfToken() },
      }).catch(() => null);
      router.replace("/staff-login?next=%2Fadmin%2Fmarketing%2Fcreators");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enable MFA");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold text-slate-950">Admin account security</h2>
      {session.mfa?.enabled ? (
        <p className="mt-2 text-sm text-slate-700">
          {session.mfa.verified
            ? "Authenticator verification is active for this session."
            : "Authenticator is enabled. Sign out and sign in with a code to use creator management."}
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-slate-700">
            Creator management requires an authenticator app. Set it up once
            using Google Authenticator, Microsoft Authenticator, or another TOTP app.
          </p>
          {!secret ? (
            <button
              type="button"
              onClick={() => void startSetup()}
              disabled={busy}
              className="mt-4 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Starting…" : "Set up authenticator"}
            </button>
          ) : (
            <form onSubmit={confirmSetup} className="mt-5 max-w-lg space-y-4">
              <p className="text-sm text-slate-700">
                In your authenticator app, add an account manually. Choose a
                time-based code and enter this setup key:
              </p>
              <p className="break-all rounded-lg bg-slate-100 px-4 py-3 font-mono text-base tracking-widest text-slate-950">
                {secret}
              </p>
              <p className="text-sm text-slate-600">
                Keep this key private. It disappears after setup or when you leave this page.
              </p>
              <label className="block text-sm font-medium text-slate-800">
                Six-digit code from the app
                <input
                  name="code"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-slate-800">
                Your staff password
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <button
                disabled={busy}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Verifying…" : "Verify and finish setup"}
              </button>
              <p className="text-sm text-slate-600">
                You will sign in again with your password and an authenticator code.
              </p>
            </form>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    </section>
  );
}
