import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { openingProducts } from '@/lib/catalog';
import { getCatalog } from '@/lib/serverCatalog';

const missingProductHtml = `<!doctype html>
<html lang="en-NP">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Product not found | Pasalho</title>
  <style>
    body{margin:0;background:#fff9e9;color:#103d2b;font:16px/1.5 Arial,sans-serif}
    main{box-sizing:border-box;max-width:600px;margin:10vh auto;padding:32px}
    .brand{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:800}
    .brand img{width:44px;height:44px}
    h1{font-size:clamp(2rem,6vw,3.5rem);line-height:1.1;margin:40px 0 16px}
    p{max-width:48ch}
    nav{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}
    a{color:#103d2b}
    nav a{display:inline-block;padding:12px 18px;border:2px solid #103d2b;border-radius:9px;font-weight:700}
    nav a:first-child{background:#ffbd2e}
  </style>
</head>
<body>
  <main>
    <div class="brand"><img src="/pasalho-icon-192.png" alt="">PASALHO</div>
    <h1>We couldn’t find that product</h1>
    <p>It may no longer be in the catalogue. Browse current products or return to the homepage.</p>
    <nav aria-label="Continue browsing"><a href="/shop">Browse products</a><a href="/">Return home</a></nav>
  </main>
</body>
</html>`;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { products, productsAvailable } = await getCatalog();
  const product = products.find((item) => item.id === id);
  if (product) {
    return NextResponse.redirect(new URL(`/product/${encodeURIComponent(product.slug)}`, request.url), 308);
  }
  if (!productsAvailable) {
    const openingProduct = openingProducts.find((item) => item.id === id);
    if (openingProduct) {
      return NextResponse.redirect(new URL(`/product/${encodeURIComponent(openingProduct.slug)}`, request.url), 307);
    }
  }
  return new Response(missingProductHtml, {
    status: 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
