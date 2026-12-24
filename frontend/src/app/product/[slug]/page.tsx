import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import { ProductCard } from '@/components/CommerceClient';
import { BuyBox, ProductDetailFallback, ProductGallery } from '@/components/ProductDetailClient';
import { ProductChoices } from '@/components/ProductChoices';
import { choicesForSlug, formatPrice } from '@/lib/catalog';
import { isBrowseOnly } from '@/lib/publicLaunch';
import { getWebCheckoutEnabled } from '@/lib/webCheckoutStatus';
import { absoluteUrl, breadcrumbSchema, buildMetadata, SITE } from '@/lib/seo';
import { getCatalog, getProductBySlug } from '@/lib/serverCatalog';

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = true;
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    const choices = choicesForSlug((await getCatalog()).products, slug);
    return buildMetadata({
      title: choices.length ? 'Choose a product or pack size' : 'Product not found',
      description: choices.length ? 'Choose the listing that matches your shopping list.' : 'The requested product could not be found.',
      path: `/product/${slug}`, noIndex: true,
    });
  }
  const description = product.description.trim();
  const metaDescription = isBrowseOnly()
    ? await getWebCheckoutEnabled()
      ? `${product.name} is listed in PASALHO's Birendranagar catalogue. Place a cash-on-delivery order online; current price, stock, and fulfilment are checked at checkout.`
      : `${product.name} is listed in the PASALHO catalogue preview for Birendranagar, Surkhet. Send a manual WhatsApp request; price, stock, and fulfilment require store confirmation.`
    : description.length >= 70 ? description : `${description}${description ? ' ' : ''}Shop ${product.name}${product.brand === 'Brand not specified' ? '' : ` from ${product.brand}`} with Pasalho in Birendranagar, Surkhet. Check current NPR pricing and store availability.`;
  return buildMetadata({ title: product.name, description: metaDescription, path: `/product/${product.slug}`, image: product.imageIllustrative ? undefined : product.image });
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    const { productsAvailable, products } = await getCatalog();
    const choices = choicesForSlug(products, slug);
    if (choices.length) return <ProductChoices products={choices} />;
    return productsAvailable ? notFound() : <ProductDetailFallback slug={slug} />;
  }
  const browseOnly = isBrowseOnly();
  const webCheckoutEnabled = await getWebCheckoutEnabled();
  const { products, categories } = await getCatalog();
  const category = categories.find((item) => item.id === product.categoryId || item.name.toLowerCase() === product.category.toLowerCase());
  const related = products.filter((item) => item.id !== product.id && (item.categoryId === product.categoryId || item.category === product.category)).slice(0, 5);
  const productSchema = {
    '@context': 'https://schema.org', '@type': 'Product', '@id': `${absoluteUrl(`/product/${product.slug}`)}#product`,
    name: product.name, description: product.description, image: product.imageIllustrative ? undefined : [absoluteUrl(product.image)], sku: product.sku,
    ...(product.brand !== 'Brand not specified' ? { brand: { '@type': 'Brand', name: product.brand } } : {}), category: product.category,
    ...(!browseOnly ? { offers: { '@type': 'Offer', url: absoluteUrl(`/product/${product.slug}`), priceCurrency: SITE.currency, price: product.price, availability: product.availability.toLowerCase().includes('out') ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition' } } : {}),
  };
  const crumbs = breadcrumbSchema([
    { name: 'Home', path: '/' }, { name: 'Shop', path: '/shop' },
    ...(category ? [{ name: category.name, path: `/category/${category.slug}` }] : []),
    { name: product.name, path: `/product/${product.slug}` },
  ]);
  return <div className="shell page">
    <JsonLd data={[productSchema, crumbs]} />
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span>›</span><Link href="/shop">Shop</Link>{category && <><span>›</span><Link href={`/category/${category.slug}`}>{category.name}</Link></>}<span>›</span><span aria-current="page">{product.name}</span></nav>
    <div className="pdp"><ProductGallery product={product} /><BuyBox product={product} /></div>
    <div className="pdp-info"><section><h2>Product details</h2><p>{product.description}</p><p>{product.name} is listed in PASALHO&apos;s {product.category.toLowerCase()} catalogue for Birendranagar, Surkhet.</p></section><section><h2>Specifications</h2>{Object.entries(product.specifications).map(([key, value]) => <p key={key}><span>{key}</span><b>{value}</b></p>)}</section><section><h2>Price and fulfilment</h2><p>{formatPrice(product.price)}. {browseOnly ? webCheckoutEnabled ? 'This is an indicative listing price; checkout confirms the current total, stock, and delivery or pickup before you place the order.' : 'Indicative price only. The store confirms stock, final pricing, and delivery or pickup before accepting a request.' : 'Store availability and fulfilment options are based on your selected store.'}</p><p><Link href="/guides/safer-grocery-storage">Safer grocery handling guide</Link></p></section></div>
    {related.length > 0 && <section className="section"><div className="section-title"><h2>More from {product.category}</h2>{category && <Link href={`/category/${category.slug}`}>View category</Link>}</div><div className="product-scroll">{related.map((item) => <ProductCard product={item} key={item.id} />)}</div></section>}
  </div>;
}
