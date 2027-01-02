import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const origin = 'https://modern-trade-website.surkhettimes05.workers.dev';
const paths = ['/pasalho-release.json', '/shop', '/api/public/products?limit=2500', '/api/public/categories'];
const named = value => typeof value === 'string' && value.trim().length > 0;

export async function verify(revision, read = fetch) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Missing expected revision');
  const [release, shop, products, categories] = await Promise.all(paths.map(async path => {
    const response = await read(origin + path, {
      method: 'GET', redirect: 'error', credentials: 'omit',
      cache: 'no-store', signal: AbortSignal.timeout(15000)
    });
    if (response.status !== 200) throw Error(path + ' HTTP ' + response.status);
    const type = response.headers.get('content-type') || '';
    if (path === '/shop') {
      if (!type.includes('text/html')) throw Error('Unexpected shop response');
      return response.text();
    }
    if (!type.includes('application/json')) throw Error(path + ' expected JSON');
    return response.json();
  }));
  if (release?.revision !== revision || release.channel !== 'prelaunch') throw Error('Release mismatch');
  if (!shop.includes('Browse published products')) throw Error('Missing shop heading');
  if (!Array.isArray(products) || !Array.isArray(categories)) throw Error('Invalid catalogue response');
  const visible = products.filter(p => p?.id && named(p.name) && Number.isFinite(Number(p.price)) && Number(p.price) > 0);
  if (!visible.length) throw Error('No priced products');
  const groups = categories.filter(c => c?.id && named(c.name || c.name_en));
  if (!groups.length) throw Error('No categories');
  if (!visible.some(p => groups.some(c => String(c.id) === String(p.category_id) ||
    (named(p.category_name) && p.category_name.toLowerCase() === (c.name || c.name_en).toLowerCase()))))
    throw Error('No product matches a category');
  return { products: visible.length, categories: groups.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const delay of [0, 10000, 30000, 50000]) {
    if (delay) await sleep(delay);
    try {
      console.log('Live storefront verified', await verify(process.argv[2]));
      process.exitCode = 0;
      break;
    } catch (error) {
      // Do not log response bodies, customer records or arbitrary upstream text.
      const message = String(error.message).split('\n')[0];
      console.warn('Post-deploy probe', error instanceof SyntaxError ? 'Malformed JSON' : message.slice(0,100));
      process.exitCode = 1;
    }
  }
}
