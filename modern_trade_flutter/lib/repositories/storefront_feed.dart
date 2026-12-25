import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import '../models/models.dart';

const storefrontOrigin = 'https://pasalholite.pramod-kc-0031.chatgpt.site';
const _pictures = {
  'PUL-019': 'chana-dal',
  'PUL-018': 'masoor-dal',
  'PUL-020': 'moong-dal-split',
  'PUL-015': 'soybean',
  'SUGAR001': 'sugar'
};

// Last published listings for a manual enquiry. Never use for priced checkout.
const _snapshot = [
  {
    'id': '0b00b23f-1db5-46c1-bc9e-bf10cf2e740d',
    'sku': 'PUL-019',
    'name': 'Chana Dal 500 g',
    'description':
        'Chana Dal 500 g · 500 g pack. Ask us on WhatsApp for product details.',
    'category_id': '39f5e380-51a2-40c6-adcb-24680659c0ea',
    'category_name': 'Pulses',
    'pack_size': '500 g',
    'unit': 'pack',
    'price': '200.00',
    'currency_code': 'NPR',
    'availability_status': 'AVAILABLE'
  },
  {
    'id': 'efbb1f9c-27c4-4d86-9e14-ed0dfedcc32b',
    'sku': 'PUL-018',
    'name': 'Masoor Dal 500 g',
    'description':
        'Masoor Dal 500 g · 500 g pack. Ask us on WhatsApp for product details.',
    'category_id': '39f5e380-51a2-40c6-adcb-24680659c0ea',
    'category_name': 'Pulses',
    'pack_size': '500 g',
    'unit': 'pack',
    'price': '180.00',
    'currency_code': 'NPR',
    'availability_status': 'AVAILABLE'
  },
  {
    'id': '49b0a2c8-1eb9-4f8c-97bd-1eb0f081aecc',
    'sku': 'PUL-020',
    'name': 'Moong Dal Split 500 g',
    'description':
        'Moong Dal Split 500 g · 500 g pack. Ask us on WhatsApp for product details.',
    'category_id': '39f5e380-51a2-40c6-adcb-24680659c0ea',
    'category_name': 'Pulses',
    'pack_size': '500 g',
    'unit': 'pack',
    'price': '150.00',
    'currency_code': 'NPR',
    'availability_status': 'AVAILABLE'
  },
  {
    'id': '3d6cfbda-468e-4ac6-9ed7-d8b8e12031e4',
    'sku': 'PUL-015',
    'name': 'Soybean',
    'description':
        'Soybean · 1 kg pack. Ask us on WhatsApp for product details.',
    'category_id': '39f5e380-51a2-40c6-adcb-24680659c0ea',
    'category_name': 'Pulses',
    'pack_size': '1 kg',
    'unit': 'pack',
    'price': '60.00',
    'currency_code': 'NPR',
    'availability_status': 'AVAILABLE'
  },
  {
    'id': '4f3b502f-a27f-4ad5-8231-b9cdeaed1af5',
    'sku': 'SUGAR001',
    'name': 'Sugar 1 kg',
    'description': 'White granulated sugar, 1 kg pack',
    'category_id': 'pantry',
    'category_name': 'Pantry',
    'pack_size': '1 kg',
    'unit': 'pack',
    'price': '120.00',
    'currency_code': 'NPR',
    'availability_status': 'AVAILABLE'
  }
];

List<Product> publishedListings(Object? data) {
  if (data is! List || data.length > 2500) {
    throw const FormatException('Invalid catalogue');
  }
  final ids = <String>{}, codes = <String>{};
  return data.map<Product>((raw) {
    if (raw is! Map<String, dynamic>) {
      throw const FormatException('Invalid product');
    }
    final sku = raw['sku'];
    if (sku is! String ||
        !RegExp(r'^[A-Za-z0-9_.-]{1,80}$').hasMatch(sku) ||
        !codes.add(sku) ||
        raw['currency_code'] != 'NPR' ||
        raw['id'] is! String ||
        (raw['id'] as String).isEmpty ||
        !ids.add(raw['id'] as String) ||
        raw['name'] is! String ||
        (raw['name'] as String).trim().isEmpty ||
        raw['availability_status'] is! String) {
      throw const FormatException('Invalid SKU or listing');
    }
    final photo = _pictures[sku];
    final product = Product.fromJson({
      ...raw,
      'images': null,
      'image_url': photo == null
          ? ''
          : '$storefrontOrigin/products/illustrative/$photo.webp'
    });
    if (!product.price.isFinite || product.price <= 0) {
      throw const FormatException('Invalid price');
    }
    return product;
  }).toList(growable: false);
}

Future<List<Product>> loadPublishedListings(
    {required bool fetch, http.Client? client}) async {
  if (fetch) {
    // Deliberately separate from ApiClient. Never forward a customer cookie.
    final httpClient = client ?? http.Client();
    try {
      final response = await httpClient
          .get(Uri.parse('$storefrontOrigin/catalog.json'))
          .timeout(const Duration(seconds: 5));
      if (response.statusCode == 200 && response.bodyBytes.length <= 2000000) {
        return publishedListings(jsonDecode(utf8.decode(response.bodyBytes)));
      }
    } on Exception {
      /* Network outage or invalid response. The snapshot remains request-only. */
    } finally {
      if (client == null) httpClient.close();
    }
  }
  return publishedListings(_snapshot);
}
