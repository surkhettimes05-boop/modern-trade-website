"use client";
import { FirebaseGoogleSignInButton } from "@/components/GoogleSignInButton";
import { useEffect, useState, type FormEvent } from "react";

type Member = {
  founder_number: number;
  pass: string | null;
  acquisition_source: string;
};
export default function FounderForm() {
  const [member, setMember] = useState<Member | null>(null);
  const [state, change] = useState<
    "loading" | "login" | "ready" | "saving" | "failed"
  >("loading");
  const [notice, display] = useState("");
  const [leaving, setLeaving] = useState(false);
  async function signOut() {
    setLeaving(true);
    display("");
    try {
      const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || "");
      const response = await fetch("/api/auth/logout", {
        method: "POST", credentials: "same-origin", headers: { "x-csrf-token": csrf },
      });
      if (!response.ok && response.status !== 401) throw Error();
      setMember(null);
      change("login");
      window.location.reload();
    } catch {
      display("Could not confirm sign-out. Please try again before sharing this device.");
      setLeaving(false);
    }
  }
  const logout = <button type="button" disabled={leaving || (state === "saving" && !member)}
    className="min-h-11 underline" onClick={signOut}>{leaving ? "Signing out…" : "Sign out"}</button>;
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("pageshow", restore);
    let live = true;
    fetch("/api/founders/me", { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json();
        if (!live) return;
        if (r.ok && data.member) setMember(data.member);
        else
          change(
            r.status === 401 ? "login" : r.status === 404 ? "ready" : "failed",
          );
      })
      .catch(() => {
        if (live) change("failed");
      });
    return () => {
      window.removeEventListener("pageshow", restore);
      live = false;
    };
  }, []);
  async function join(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (leaving || state !== "ready") return;
    const body = Object.fromEntries(new FormData(e.currentTarget));
    change("saving");
    display("");
    try {
      const csrf = decodeURIComponent(
        document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || "",
      );
      const r = await fetch("/api/founders/join", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (r.ok && data.member) { setMember(data.member); change("ready"); }
      else {
        change(r.status === 401 ? "login" : "ready");
        display(
          typeof data.error === "string" ? data.error : "Please try again.",
        );
      }
    } catch {
      change("ready");
      display("Connection interrupted. Retry to retrieve your membership.");
    }
  }
  if (member)
    return (
      <div className="mt-5 space-y-3">
        <p className="text-sm">Your membership is saved. Use the same Google account to return to your pass.</p>
        <h2 className="font-bold">Founding member #{String(member.founder_number).padStart(4, "0")}</h2>
        <p>{member.acquisition_source === "creator"
          ? "Creator referral linked. Joining is free. Commission applies only to eligible purchases."
          : "No creator referral is linked to this membership."}</p>
        {member.pass ? (
          <>
            <p>
              Show this private pass and verify your mobile with the store owner
              before your first purchase.
            </p>
            <textarea
              className="w-full rounded p-3 text-black"
              aria-label="Membership pass"
              readOnly
              value={member.pass}
              onFocus={(e) => e.target.select()}
            />
            <button
              className="underline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(member.pass!);
                  display("Copied");
                } catch {
                  display("Select and copy the pass above.");
                }
              }}
            >
              Copy pass
            </button>
          </>
        ) : (
          <p>Contact the store about your existing membership.</p>
        )}
        {logout}
        <p role="status">{notice}</p>
      </div>
    );
  if (state === "loading") return <p role="status">Checking membership…</p>;
  if (state === "failed")
    return <p role="alert">Membership is unavailable. Please reload later.</p>;
  if (state === "login")
    return <section className="mt-6 space-y-3">
      <p>Use your verified Google account to join or retrieve your founding pass.</p>
      <FirebaseGoogleSignInButton onError={display} onCredential={async credential=>{
        change("loading");
        try{
          const result=await fetch("/api/auth/google",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({credential})});
          if(!result.ok || !(await result.json()).success)throw Error();
          window.location.reload();
        }catch{display("Sign-in unavailable. Please retry later.");change("login")}
      }}/>
      <p role="alert">{notice}</p>
    </section>;
  return (
    <form onSubmit={join} className="mt-5 grid gap-4">
      <label>
        Name
        <input
          className="block w-full rounded p-2 text-black"
          required
          minLength={2}
          maxLength={120}
          name="display_name"
        />
      </label>
      <label>
        Ward
        <input
          className="block w-full rounded p-2 text-black"
          required
          maxLength={80}
          name="ward"
        />
      </label>
      <label>
        Nepal mobile (10 digits)
        <input
          className="block w-full rounded p-2 text-black"
          required
          autoComplete="tel-national"
          name="mobile"
          inputMode="tel"
          pattern="9[6-9][0-9]{8}"
        />
      </label>
      <p>
        We use your number to prevent duplicate membership and match your
        in-store account. Confirm it carefully before joining.
      </p>
      <button
        className="rounded-xl bg-amber-300 py-3 font-bold text-black"
        disabled={leaving || state === "saving"}
      >
        {state === "saving" ? "Joining…" : "Join Founding 1000 — FREE"}
      </button>
      {logout}
      <p role="status">{notice}</p>
    </form>
  );
}
