"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { FirebaseGoogleSignInButton } from "@/components/GoogleSignInButton";
import { resilientFetch } from "@/lib/resilientFetch";
import BrandLogo from "@/components/BrandLogo";

function nextDestination(): string {
  const requested = new URLSearchParams(window.location.search).get("next");
  return requested && /^\/(?![\/\\])/.test(requested)
    ? requested
    : "/account/dashboard";
}

export default function AccountPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const googleConfigured = Boolean(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);

  const signIn = useCallback(async (credential: string) => {
    setLoading(true);
    setError("");
    try {
      const response = await resilientFetch("/api/auth/google", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.error === "string" ? body.error : "Google sign-in failed.");
      }
      window.dispatchEvent(new Event('pasalho:customer-auth-changed'));
      router.push(nextDestination());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  return <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
    <section className="w-full max-w-md rounded-xl bg-white p-8 shadow-md">
      <div className="mb-5 flex justify-center"><BrandLogo size={48} /></div>
      <h1 className="text-center text-2xl font-bold">Pasalho Account</h1>
      <p className="mb-6 mt-2 text-center text-sm text-gray-600">
        Continue with Google to manage your account and place orders when checkout is open.
      </p>
      {googleConfigured
        ? <FirebaseGoogleSignInButton disabled={loading} onCredential={signIn} onError={setError} />
        : <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Google sign-in is being configured.</p>}
      {loading && <p role="status" className="mt-4 text-center text-sm text-gray-600">Signing in…</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </section>
  </main>;
}
