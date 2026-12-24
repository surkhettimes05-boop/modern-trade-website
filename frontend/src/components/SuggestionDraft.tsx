'use client';

import Link from 'next/link';
import { createContext, useContext, useState } from 'react';

type Draft = { product: string; pack: string; pending: string };
const empty: Draft = { product: '', pack: '', pending: '' };
const Context = createContext<{
  draft: Draft;
  update: (changes: Partial<Draft>) => void;
} | null>(null);

// Keep the handoff in this tab's React tree. A reload discards the draft.
export function SuggestionProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState(empty);
  const update = (changes: Partial<Draft>) => setDraft(previous => ({ ...previous, ...changes }));
  return <Context.Provider value={{ draft, update }}>{children}</Context.Provider>;
}

export function useSuggestion() {
  const value = useContext(Context);
  if (!value) throw new Error('SuggestionProvider is missing');
  return value;
}

export function SuggestProductLink({ query, onSelect }: { query: string; onSelect?: () => void }) {
  const { draft, update } = useSuggestion();
  return (
    <Link className="inline-block px-4 py-3 font-bold text-emerald-900 underline" href="/#suggest"
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const product = query.trim();
        if (product && product !== draft.product.trim()) {
          if (draft.product.trim() || draft.pack.trim()) update({ pending: product });
          else update({ product, pending: '' });
        }
        onSelect?.();
      }}>
      Suggest a product
    </Link>
  );
}
