// Temporary ingredient photos for published SKUs without an admin-uploaded image.
// Each source page marks the photo free to use under https://unsplash.com/license.
// Admin image_url or images always takes precedence over these illustrative photos.
export const illustrativeProductImages: Record<string, string> = {
  'PUL-019': '/products/illustrative/chana-dal.webp',
  'PUL-018': '/products/illustrative/masoor-dal.webp',
  'PUL-020': '/products/illustrative/moong-dal-split.webp',
  'PUL-015': '/products/illustrative/soybean.webp',
  SUGAR001: '/products/illustrative/sugar.webp',
};

export const illustrativeImageSources = {
  'PUL-019': 'https://unsplash.com/photos/a-metal-bowl-filled-with-corn-kernels-on-top-of-a-table-onpU_b9FUrQ',
  'PUL-018': 'https://unsplash.com/photos/a-pile-of-red-lentils-sitting-on-top-of-a-table-szIFVLRH-4s',
  'PUL-020': 'https://unsplash.com/photos/a-close-up-of-a-bunch-of-yellow-seeds-dLcveUYk4G0',
  'PUL-015': 'https://unsplash.com/photos/a-bunch-of-small-white-balls-of-food-AlqMN9ub3Aw',
  SUGAR001: 'https://unsplash.com/photos/a-glass-jar-filled-with-white-granular-sugar-AQv1UhsnkqE',
} as const;

// This specific admin import shows a person outdoors instead of sugar.
// A replacement upload at a new URL immediately takes precedence.
export const incorrectImportedImageUrls: Record<string, string> = {
  SUGAR001: 'https://res.cloudinary.com/zpbmmcl8/image/upload/v1791803665/pasalho/products/product-1791803663-0b337a7b-0679-466a-8b01-530a236d100b.jpg',
};
