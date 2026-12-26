"use client";

import { FormEvent, useEffect, useState } from "react";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { MARKET } from "@/lib/market";
import { resilientFetch } from "@/lib/resilientFetch";

type Month = { month: string; profit_npr: string; visitors: number };
type Feedback = { submitted_at: string; motivation: string; hesitation: string };
type Insights = { months: Month[]; feedback: Feedback[]; more: boolean };

const currency = new Intl.NumberFormat(MARKET.locale, { style: "currency", currency: MARKET.currencyCode });
const endpoint = "/api/admin/storefront-insights";
const fieldStyle = "mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2";
const panel = "min-w-0 rounded-xl border border-slate-200 bg-white p-5 text-sm shadow-sm";

function lastMonth() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: MARKET.timezone, year: "numeric", month: "numeric",
  }).formatToParts(new Date());
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return new Date(Date.UTC(part("year"), part("month") - 2, 1)).toISOString().slice(0, 7);
}

function Calculator({ months, onSave }: { months: Month[]; onSave: (month: Month) => void }) {
  const [month, setMonth] = useState(lastMonth);
  const saved = months.find(item => item.month === month);
  const [profit, setProfit] = useState(saved?.profit_npr || "");
  const [visitors, setVisitors] = useState(saved ? String(saved.visitors) : "");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = profit !== "" && Number.isFinite(Number(profit)) && Number.isInteger(Number(visitors)) && Number(visitors) > 0;

  function choose(value: string) {
    const entry = months.find(item => item.month === value);
    setMonth(value);
    setProfit(entry?.profit_npr || "");
    setVisitors(entry ? String(entry.visitors) : "");
    setStatus("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setStatus("");
    try {
      const response = await resilientFetch(endpoint, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": decodeURIComponent(document.cookie.match(/(?:^|; )csrf_token=([^;]+)/)?.[1] || ""),
        },
        body: JSON.stringify({ month, profit_npr: profit, visitors: Number(visitors) }),
      });
      if (!response.ok) throw new Error();
      onSave(await response.json());
      setStatus("Month saved.");
    } catch {
      setStatus("Could not save this month. Check your entries and retry.");
    } finally {
      setBusy(false);
    }
  }

  return <section className={panel}>
    <h2 className="text-base font-semibold">Profit per visitor</h2>
    <p className="mt-1 text-slate-600">All website sales · Enter profit after product, shipping and return costs, and unique visitors for the same month.</p>
    <form onSubmit={save} className="mt-4 space-y-4">
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">Month
          <input className={fieldStyle} type="month" required min="2000-01" max="2099-12" value={month} onChange={e => choose(e.target.value)} />
        </label>
        <label>Profit (NPR)
          <input className={fieldStyle} type="number" step="0.01" required value={profit} onChange={e => { setProfit(e.target.value); setStatus(""); }} />
        </label>
        <label>Unique visitors
          <input className={fieldStyle} type="number" min="1" max="2147483647" required value={visitors} onChange={e => { setVisitors(e.target.value); setStatus(""); }} />
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <output className="text-lg font-bold text-emerald-800">{valid ? currency.format(Number(profit) / Number(visitors)) : "—"} per visitor</output>
        <button disabled={busy || !valid} className="rounded-lg bg-emerald-900 px-4 py-3 font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : saved ? "Update month" : "Save month"}
        </button>
      </div>
      {status && <p role="status">{status}</p>}
    </form>
    {months.length > 0 && <div className="mt-4 max-h-48 overflow-auto">
      {months.map(entry => <button key={entry.month} disabled={busy} onClick={() => choose(entry.month)} className="flex w-full justify-between border-t border-slate-200 py-3 text-left hover:bg-slate-50">
        <span>{entry.month}</span><b>{currency.format(Number(entry.profit_npr) / entry.visitors)} / visitor</b>
      </button>)}
    </div>}
  </section>;
}

function Results() {
  const [data, setData] = useState<Insights>();
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    resilientFetch(endpoint + "?offset=" + offset, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (controller.signal.aborted) return;
        setData(body);
        setError(false);
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [offset, attempt]);
  if (error) return <p role="alert">Could not load website results. <button className="underline" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>;
  if (!data) return <p>Loading website results…</p>;
  return <div className="grid gap-4 xl:grid-cols-2">
    <Calculator months={data.months} onSave={entry => setData(current => current && ({
      ...current,
      months: [entry, ...current.months.filter(item => item.month !== entry.month)].sort((a, b) => b.month.localeCompare(a.month)),
    }))} />
    <section className={panel}>
      <h2 className="text-base font-semibold">Buyer feedback</h2>
      <p className="mt-1 text-slate-600">Latest responses across all website orders</p>
      <div className="mt-3 max-h-80 overflow-auto">
        {data.feedback.length === 0 && <p>No responses yet.</p>}
        {data.feedback.map((entry, i) => <article key={i} className="space-y-2 border-t border-slate-200 py-3 [overflow-wrap:anywhere]">
          <time className="text-xs text-slate-500">{new Date(entry.submitted_at).toLocaleString(MARKET.locale, { timeZone: MARKET.timezone })}</time>
          {entry.motivation && <p><b>What made you buy today?</b><br />{entry.motivation}</p>}
          {entry.hesitation && <p><b>What almost stopped you?</b><br />{entry.hesitation}</p>}
        </article>)}
      </div>
      <div className="mt-3 flex gap-4 font-semibold text-emerald-800">
        {offset > 0 && <button onClick={() => setOffset(offset - 10)}>Newer responses</button>}
        {data.more && <button onClick={() => setOffset(offset + 10)}>Older responses</button>}
      </div>
    </section>
  </div>;
}

export function StorefrontInsights() {
  const { session } = useStaffSession();
  if (session?.scope?.type !== "GLOBAL" || !(session.role?.key === "platform_admin" || session.capabilities?.includes("system.manage"))) return null;
  return <Results />;
}
