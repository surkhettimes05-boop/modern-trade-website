"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { apiErrorMessage, dateTime } from "@/components/admin/AdminDataTable";
import { resilientFetch } from "@/lib/resilientFetch";

type AuditEvent = {
  id: string;
  created_at: string;
  event_type: string;
  actor_name: string | null;
  actor_role: string | null;
  changes: unknown;
};

export function AuditHistoryDrawer({
  entityId,
  onClose,
}: {
  entityId: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await resilientFetch(
          `/api/admin/audit?entity_id=${encodeURIComponent(entityId)}&limit=50`,
          { credentials: "include", cache: "no-store", signal: controller.signal },
        );
        const body = (await response.json()) as { items?: AuditEvent[]; error?: string };
        if (!response.ok)
          throw new Error(apiErrorMessage(body, "Unable to load audit history"));
        if (!controller.signal.aborted) setEvents(body.items || []);
      } catch (loadError) {
        if (!controller.signal.aborted)
          setError(loadError instanceof Error ? loadError.message : "Unable to load audit history");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [entityId]);

  useEffect(() => {
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="audit-history-title" className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 p-5">
          <div>
            <h2 id="audit-history-title" className="text-lg font-semibold text-slate-950">Audit history</h2>
            <p className="mt-1 break-all text-xs text-slate-500">Record {entityId}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close audit history" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5" aria-live="polite">
          {loading ? <p className="text-sm text-slate-600">Loading audit history…</p>
            : error ? <p role="alert" className="text-sm text-red-700">{error}</p>
              : events.length === 0 ? <p className="text-sm text-slate-600">No audit events recorded for this record.</p>
                : <ol className="space-y-4">
                  {events.map((event) => (
                    <li key={event.id} className="rounded-xl border border-slate-200 p-4">
                      <p className="font-semibold text-slate-950">{event.event_type}</p>
                      <p className="mt-1 text-xs text-slate-600">{dateTime(event.created_at)} · {event.actor_name || "System"}{event.actor_role ? ` (${event.actor_role})` : ""}</p>
                      {event.changes != null && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{JSON.stringify(event.changes, null, 2)}</pre>}
                    </li>
                  ))}
                </ol>}
          {events.length === 50 && <p className="mt-4 text-xs text-slate-500">Showing the latest 50 events.</p>}
        </div>
      </div>
    </div>
  );
}
