import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { Product } from '@/lib/catalog';

// Older links may identify more than one listing. Let the shopper choose
// explicitly before showing any cart controls.
export function ProductChoices({ products }: { products: Product[] }) {
  return (
    <section className="shell page mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Choose a product or pack size</h1>
      <p className="mt-3 text-slate-700">More than one listing matches this link.</p>
      <ul className="mt-6 grid gap-3">
        {products.map(product => (
          <li key={product.id}>
            <Link className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 hover:bg-emerald-100"
              href={`/product/${product.slug}`}>
              <span>
                <strong>{product.name}</strong>
                <span className="block text-sm text-emerald-900">
                  {[product.brand !== 'Brand not specified' && product.brand, product.unit, product.sku].filter(Boolean).join(' · ')}
                </span>
              </span>
              <ArrowRight aria-hidden size={20} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
