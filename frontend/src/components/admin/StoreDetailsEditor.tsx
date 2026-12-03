"use client";

import { FormEvent, useState } from "react";
import { AdminRecord, apiErrorMessage, asText } from "@/components/admin/AdminDataTable";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { resilientFetch } from "@/lib/resilientFetch";
import { storeWeekdays } from "@/lib/catalog";

function csrfToken() {
  return decodeURIComponent(document.cookie.split("; ").find((entry) => entry.startsWith("csrf_token="))?.split("=").slice(1).join("=") || "");
}

export function StoreDetailsEditor({ id, record, onUpdated }: {
  id: string;
  record: AdminRecord;
  onUpdated: (record: AdminRecord) => void;
}) {
  const { hasCapability } = useStaffSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!hasCapability("stores.manage")) return null;

  const existingHours = record.hours_en && typeof record.hours_en === "object" && !Array.isArray(record.hours_en)
    ? record.hours_en as Record<string, unknown> : {};

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const hours = Object.fromEntries(storeWeekdays.map((day) => [day, String(form.get(`hours_${day}`) || "").trim()]));
    const hoursEntered = Object.values(hours).filter(Boolean).length;
    if (hoursEntered > 0 && hoursEntered < storeWeekdays.length) {
      setError("Enter hours or Closed for every day of the week.");
      return;
    }
    const payload: Record<string, unknown> = {
      name_en: String(form.get("name_en") || "").trim(),
      address_en: String(form.get("address_en") || "").trim(),
      landmark_en: String(form.get("landmark_en") || "").trim() || null,
      phone: String(form.get("phone") || "").trim(),
      email: String(form.get("email") || "").trim() || null,
      map_url: String(form.get("map_url") || "").trim() || null,
    };
    if (hoursEntered === storeWeekdays.length) payload.hours_en = hours;
    setBusy(true);
    setError("");
    try {
      const response = await resilientFetch(`/api/admin/stores/${id}`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify(payload),
      });
      const body = await response.json() as AdminRecord;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Unable to update store"));
      onUpdated({ ...record, ...body });
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update store");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={() => { setError(""); setOpen(true); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800">Edit store details</button>
    {open && <div className="fixed inset-0 z-[90] flex justify-end bg-slate-950/50" onMouseDown={(event) => { if (event.currentTarget === event.target && !busy) setOpen(false); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="edit-store-title" className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Store details</p><h2 id="edit-store-title" className="mt-1 text-xl font-semibold text-slate-950">Edit store</h2><p className="mt-1 text-sm text-slate-600">Confirm the public address, contact details, and weekly hours with the store operator before saving.</p></div>
          <button type="button" onClick={() => setOpen(false)} disabled={busy} aria-label="Close editor" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">×</button>
        </div>
        <form onSubmit={save} className="mt-7 space-y-5">
          <label className="block text-sm font-medium text-slate-800">Store name *<input name="name_en" required maxLength={255} defaultValue={asText(record.name_en, "")} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block text-sm font-medium text-slate-800">Exact public address *<textarea name="address_en" required rows={3} defaultValue={asText(record.address_en, "")} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block text-sm font-medium text-slate-800">Landmark<input name="landmark_en" maxLength={255} defaultValue={asText(record.landmark_en, "")} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block text-sm font-medium text-slate-800">Public phone *<input name="phone" required maxLength={20} defaultValue={asText(record.phone, "")} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block text-sm font-medium text-slate-800">Public email<input name="email" type="email" defaultValue={asText(record.email, "")} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <label className="block text-sm font-medium text-slate-800">Directions URL (HTTPS)<input name="map_url" type="url" defaultValue={asText(record.map_url, "")} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <fieldset className="space-y-3 border-t border-slate-200 pt-5"><legend className="text-sm font-semibold text-slate-950">Weekly hours</legend><p className="text-xs text-slate-600">Enter a time range or Closed for all seven days. Leave every field blank to keep the existing hours.</p>
            {storeWeekdays.map((day) => <label key={day} className="block text-sm font-medium capitalize text-slate-800">{day}<input name={`hours_${day}`} maxLength={100} defaultValue={typeof existingHours[day] === "string" ? String(existingHours[day]) : ""} placeholder="09:00–18:00 or Closed" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>)}
          </fieldset>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-5"><button type="button" onClick={() => setOpen(false)} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save store details"}</button></div>
        </form>
      </div>
    </div>}
  </>;
}
