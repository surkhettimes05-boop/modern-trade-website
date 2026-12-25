import sys, json, shutil, re
from pathlib import Path
here=Path(__file__).resolve().parent
source=here.parents[1]/'frontend'
dest=Path(sys.argv[1]).resolve()
if dest.exists() and not (dest/'.pasalho-export').is_file(): raise SystemExit('Use an empty new directory outside the repository')
dest.mkdir(exist_ok=True)
(dest/'.pasalho-export').touch()
def edit(file,old,new):
 p=dest/file
 s=p.read_text(encoding='utf-8')
 if old not in s: raise ValueError((p,old))
 p.write_text(s.replace(old,new),encoding='utf-8')
def write(file,s):
 (dest/file).write_text(s,encoding='utf-8')
for f in ['tsconfig.json','package.json','package-lock.json','postcss.config.mjs','next-env.d.ts']:
 shutil.copy2(source/f,dest/f)
for d in ['src/components','src/lib','public']:
 shutil.copytree(source/d,dest/d,dirs_exist_ok=True)
app=dest/'src/app'
app.mkdir(exist_ok=True)
for path in (source/'src/app').iterdir():
 if path.name in 'shop cart whatsapp-order product category privacy terms faq about contact stores editorial-policy launch-info services guides'.split():
  shutil.copytree(path,app/path.name,dirs_exist_ok=True)
 elif path.name in 'globals.css layout.tsx not-found.tsx favicon.ico manifest.ts'.split(): shutil.copy2(path,app)
write('next.config.mjs',"""export default {
 output: 'export', trailingSlash:true, images:{unoptimized:true}, experimental:{cpus:2},
 env:{NEXT_PUBLIC_SITE_URL:'https://pasalholite.pramod-kc-0031.chatgpt.site', NEXT_PUBLIC_PRELAUNCH_LOCK:'true'}
};""")
rows=json.loads((here/'catalog.json').read_text())
assert rows and len(set(row['sku'] for row in rows))==len(rows)
write('public/catalog.json',json.dumps(rows,ensure_ascii=False))
p=dest/'src/lib/serverCatalog.ts'
s=p.read_text()
write('src/lib/serverCatalog.ts',s[:s.index('type PublicRows')]+"""
import rows from '../../public/catalog.json';
export const getCatalog = cache(async ():Promise<CatalogData>=>{
 const products=publishedProducts(rows);
 const departments=new Map(products.map(p=>[p.category,p.categoryId]));
 const categories=Array.from(departments,([name,id])=>mapCategory({id:id||name,name}));
 return {products,productsAvailable:true,categories,stores:[],offers:[],campaigns:[]};
});
"""+s[s.index('export const getProductBySlug'):])
edit('src/app/layout.tsx',"export const dynamic = 'force-dynamic';","export const dynamic = 'force-static';")
edit('src/app/layout.tsx','<WebVitals />','')
edit('src/app/manifest.ts','export default function',"export const dynamic='force-static';\nexport default function")
for kind,key in [('product','products'),('category','categories')]:
 path=f'src/app/{kind}/[slug]/page.tsx'
 edit(path,"export const dynamicParams = true;","export const dynamicParams = false;")
 edit(path,"export const dynamic = 'force-dynamic';","export async function generateStaticParams(){return (await getCatalog())."+key+".map(({slug})=>({slug}));}")
edit('src/components/CommerceClient.tsx','if (!browseOnly && initialStores.length) return;', "if (browseOnly || initialStores.length) return;")
edit('src/components/CommerceClient.tsx','if (initialProducts.length && initialCategories.length && initialStores.length && initialCampaigns.length) return;', "if (initialProducts.length) return;")
edit('src/components/RouteChrome.tsx',"PASALHO catalogue preview — browse products or send a manual request through WhatsApp. Store location and opening details are to be announced. PASALHO must confirm stock, price, delivery, and acceptance.", "WhatsApp requests are open. We’ll confirm stock, prices and delivery before accepting your order.")
edit('src/app/shop/page.tsx','PASALHO CATALOGUE PREVIEW','BIRENDRANAGAR · SURKHET')
edit('src/app/shop/page.tsx','Browse published products','Groceries and daily essentials')
edit('src/app/shop/page.tsx','Explore PASALHO listings and prepare a manual WhatsApp request. Prices are indicative; the store confirms stock, final price, and delivery or pickup before accepting it.', 'Add products to your cart and send your list on WhatsApp. Prices are estimates.')
write('src/app/page.tsx',"""import Shop from './shop/page';
import Link from 'next/link';
export default function Home(){return <><section className="lite-intro shell"><div><p className="eyebrow">PASALHO · SURKHET</p><h1>Groceries for your home</h1><p>Choose your essentials and send us your list on WhatsApp. We’ll confirm availability and delivery in Birendranagar.</p><Link className="primary-btn" href="/cart">Review your cart</Link></div></section><Shop/></>}""")
with (app/'globals.css').open('a',encoding='utf8') as f:f.write("""
.lite-intro{margin-top:1.4rem;border-radius:1.4rem;overflow:hidden;background:#fff6df url('/brand/surkhet-campaign-v2.webp') right 35% /54% auto no-repeat;color:#123d2b}
.lite-intro>div{padding:clamp(1.25rem,4vw,3.25rem);width:58%;background:linear-gradient(90deg,#fff6df 82%,transparent)}
.lite-intro h1{font-size:clamp(2rem,4vw,3.5rem);line-height:1.07;letter-spacing:-.04em;font-weight:800;margin:.6rem 0}
.lite-intro p:not(.eyebrow){font-size:1rem;max-width:32em;line-height:1.5;margin:1rem 0}
@media(max-width:750px){.lite-intro{background-size:auto 100%;background-position:right bottom}.lite-intro>div{width:100%;background:linear-gradient(90deg,#fff6df 40%,#fff6dfd9 80%,#fff6df91)}.lite-intro h1{max-width:12ch}.lite-intro p:not(.eyebrow){max-width:24em}}
""")
write('src/app/robots.ts',"""export const dynamic='force-static';export default function robots(){return {rules:{userAgent:'*',allow:'/',disallow:['/cart/','/whatsapp-order/']},sitemap:'https://pasalholite.pramod-kc-0031.chatgpt.site/sitemap.xml'}}""")
write('src/app/sitemap.ts',"""import {getCatalog} from '@/lib/serverCatalog';export const dynamic='force-static';export default async function sitemap(){const {products,categories}=await getCatalog();return ['','shop/','about/','contact/','faq/',...products.map(p=>'product/'+p.slug+'/'),...categories.map(c=>'category/'+c.slug+'/')].map(path=>({url:'https://pasalholite.pramod-kc-0031.chatgpt.site/'+path}))}""")
