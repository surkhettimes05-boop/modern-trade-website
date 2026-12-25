import 'package:flutter_test/flutter_test.dart';
import 'package:modern_trade_flutter/models/models.dart';
import 'package:modern_trade_flutter/screens/request_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test(
    'cart draft routes to PASALHO and keeps the reference on retry',
    () async {
      SharedPreferences.setMockInitialValues({});
      final product = Product.fromJson({
        'id': '123',
        'sku': 'PUL-015',
        'name': 'Soybean',
        'pack_size': '1 kg',
        'unit': 'pack',
        'price': '60.00',
        'availability_status': 'AVAILABLE',
      });
      Future<String> review(int qty) => prepareBasket(
            [CartLine(product: product, quantity: qty)],
            'QA',
            '9800000000',
            'Test road, Surkhet',
          );
      final text = await review(1);
      expect(await review(1), text);
      expect(text, contains('1 x Soybean (1 kg pack) - Rs. 60 [SKU:PUL-015]'));
      expect(text, startsWith('New order request #WA-'));
      expect(
        (await review(2)).split('\n').first,
        isNot(text.split('\n').first),
      );
      expect(requestUrl(text).path, '/9779713256553');
      expect(requestUrl(text).queryParameters['text'], text);
      expect(requestUrl(text).host, 'wa.me');
      expect(
        SharedPreferences.getInstance().then(
          (p) => p.getStringList('pasalho.request.v1')!.join(),
        ),
        completion(isNot(contains('Test road'))),
      );
    },
  );
}
