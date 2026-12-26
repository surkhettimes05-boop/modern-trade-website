'use client';

import Image from 'next/image';
import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { formatPrice, isUnavailable, type Product } from '@/lib/catalog';
import { useShop } from './CommerceClient';

// Prefer a complementary department, then the same department, then featured items.
const pairings = [
  ['rice', 'dal', 'oil', 'spices'],
  ['tea', 'biscuits', 'milk', 'breakfast'],
  ['noodles', 'sauces', 'snacks', 'soft drinks'],
  ['laundry', 'cleaning', 'dishwashing', 'tissue'],
  ['hygiene', 'hair care', 'oral care'],
];

function suggestions(products: Product[], excluded: Set<string>, anchorIds: Set<string>) {
  const departments = new Set(products.filter(p => anchorIds.has(p.id)).map(p => p.category.toLowerCase()));
  const matches = pairings.filter(group => [...departments].some(d => group.some(term => d.includes(term))));
  function score(product: Product) {
    const category = product.category.toLowerCase();
    if (departments.has(category)) return 2;
    if (matches.some(group => group.some(term => category.includes(term)))) return 3;
    return product.featured ? 1 : 0;
  }
  return products.filter(p => !excluded.has(p.id) && !isUnavailable(p) && p.price > 0)
    .map(product => ({ product, rank: score(product) }))
    .sort((a, b) => b.rank - a.rank);
}

export function BasketSuggestions({ purchased }: { purchased?: string[] }) {
  const { items, products, add } = useShop();
  const matches = useMemo(() => {
    const inCart = items.map(item => item.product.id);
    const choices = suggestions(products, new Set(purchased || inCart), new Set(purchased || inCart));
    if (purchased && choices.length && inCart.includes(choices[0].product.id)) return [];
    return choices.slice(0, purchased ? 1 : 3);
  }, [items, products, purchased]);

  if (!matches.length) return null;
  return <section className="basket-extras">
    <h2>{purchased ? 'For your next order' : 'You might also need'}</h2>
    {purchased && <p>Add to your cart for a separate order. This order stays unchanged.</p>}
    {matches.map(({ product }) => <div className="basket-extra" key={product.id}>
      <Image src={product.image} width={50} height={50} alt="" />
      <div><b>{product.name}</b><small>{formatPrice(product.price)}{product.unit && ' · ' + product.unit}</small></div>
      <button type="button" aria-label={'Add ' + product.name} onClick={() => add(product, Boolean(purchased))}>
        <Plus size={16} /> Add
      </button>
    </div>)}
  </section>;
}
