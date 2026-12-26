import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:modern_trade_flutter/repositories/storefront_feed.dart';
import 'package:modern_trade_flutter/screens/request_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('Do not revive unpublished items or send credentials', () async {
    final rows = await loadPublishedListings(
        fetch: true,
        client: MockClient((req) async {
          expect(req.url.toString(), '$storefrontOrigin/catalog.json');
          expect(req.headers.containsKey('cookie'), isFalse);
          return http.Response('[]', 200);
        }));
    expect(rows, isEmpty);
  });
  test('Public feed products produce valid requests', () async {
    final data = [
      {
        'id': 'product',
        'sku': 'REAL',
        'name': 'Lentils',
        'price': '90',
        'currency_code': 'NPR',
        'availability_status': 'AVAILABLE'
      }
    ];
    final items = await loadPublishedListings(
        fetch: true,
        client: MockClient((_) async => http.Response(jsonEncode(data), 200)));
    expect(items.single.sku, 'REAL');
    expect(() => publishedListings([...data, ...data]), throwsFormatException);
  });
  test('429 falls back only to the published packs for WhatsApp', () async {
    SharedPreferences.setMockInitialValues({});
    final items = await loadPublishedListings(
        fetch: true,
        client: MockClient((_) async => http.Response('limited', 429)));
    expect(
        items.map((p) => p.sku),
        unorderedEquals(
            ['PUL-019', 'PUL-018', 'PUL-020', 'PUL-015', 'SUGAR001']));
    expect(requestUrl().path, '/9779713256553');
    expect(items.first.imageUrl, startsWith(storefrontOrigin));
  });
}
