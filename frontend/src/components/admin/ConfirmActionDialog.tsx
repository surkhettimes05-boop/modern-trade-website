"use client";

import { useEffect, useRef, useState } from "react";

export function ConfirmActionDialog({
  title,
  description,
  confirmLabel,
  confirmationPhrase,
  reasonLabel,
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  confirmationPhrase?: string;
  reasonLabel?: string;
  busy?: boolean;
  onConfirm: (reason: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [typedPhrase, setTypedPhrase] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const allowed = (!confirmationPhrase || typedPhrase.trim() === confirmationPhrase) &&
    (!reasonLabel || reason.trim().length > 0);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-action-title"
      aria-describedby="confirm-action-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-200 bg-white p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/60"
    >
      <div className="p-6">
        <h2 id="confirm-action-title" className="text-lg font-semibold">{title}</h2>
        <p id="confirm-action-description" className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
        {reasonLabel && (
          <label className="mt-5 block text-sm font-semibold text-slate-800">
            {reasonLabel}
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-emerald-700" />
          </label>
        )}
        {confirmationPhrase && (
          <label className="mt-5 block text-sm font-semibold text-slate-800">
            Type {confirmationPhrase} to confirm
            <input value={typedPhrase} onChange={(event) => setTypedPhrase(event.target.value)} autoComplete="off" className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-emerald-700" />
          </label>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Keep as is</button>
          <button type="button" onClick={() => void onConfirm(reason.trim())} disabled={!allowed || busy} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Saving…" : confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
