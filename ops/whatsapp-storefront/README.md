# Pasalho public catalogue

The live site is https://pasalholite.pramod-kc-0031.chatgpt.site/. This build is separate from the administrative application and StoreSync. The public web app and the Android WhatsApp build read the same published listings. No private API keys, customer records or stock counts belong in this directory.

## Rebuild

Use Node 22 and Python 3.11 or later. From the repository root, supply a new output path outside the repository in place of PATH.

```text
python ops/whatsapp-storefront/export.py PATH
cd PATH
npm ci
npx next build --webpack
```

From the repository root, run `python ops/whatsapp-storefront/segments.py PATH/out` to supply the flat prefetch filenames for Windows exports. Publish the contents of PATH/out as the existing Site's static directory. Keep the current origin when publishing. Review any origin change in the Android feed, metadata, sitemap and robots file before releasing.

## Catalogue changes

Update catalog.json from verified public product data, confirm the SKU and pack size with the store, then rebuild and deploy. The feed is a snapshot. StoreSync inventory changes do not automatically update the site. A successful empty list withdraws all products for online app users. For the Android build, refresh the bundled offline snapshot and SKU image paths before redistribution.

Use `flutter build apk --release --dart-define=PASALHO_WHATSAPP_ONLY=true` with the existing Android release signing configuration for a request-only build. A standard build tries StoreSync first. If unavailable, only a WhatsApp request can be prepared. Staff check the actual quantity, price and delivery details before creating or accepting an order.
