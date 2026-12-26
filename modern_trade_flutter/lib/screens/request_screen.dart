import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/app_config.dart';
import '../models/models.dart';

String _clean(String text) => text.replaceAll(RegExp(r'\s+'), ' ').trim();
String _money(int minor) =>
    (minor / 100).toStringAsFixed(minor % 100 == 0 ? 0 : 2);

Uri requestUrl([String? message]) => Uri.https(
      'wa.me',
      '/${AppConfig.supportPhone.substring(1)}',
      message == null ? null : {'text': message},
    );

Future<String> prepareBasket(
  List<CartLine> lines,
  String name,
  String phone,
  String address,
) async {
  if (lines.isEmpty ||
      lines.any(
        (line) =>
            !line.product.isAvailable ||
            line.quantity < 1 ||
            line.quantity > 999,
      )) {
    throw const FormatException('Check your items and quantities first.');
  }
  final body = [
    'Name: ${_clean(name)}',
    'Phone: $phone',
    '',
    'Items:',
    for (final line in lines) _item(line),
    '',
    'Current subtotal: Rs. ${_money(lines.fold<int>(0, (sum, line) => sum + line.totalMinor))}',
    'Delivery charge: To be confirmed',
    'Final total: To be confirmed',
    '',
    'Address: ${_clean(address)}',
    '',
    'Please confirm stock, final price, delivery charge, payment method, and delivery time.',
  ].join('\n');
  final fingerprint = sha256.convert(utf8.encode(body)).toString();
  final now = DateTime.now();
  final prefs = await SharedPreferences.getInstance();
  const key = 'pasalho.request.v1';
  final saved = prefs.getStringList(key);
  String reference;
  if (saved != null &&
      saved.length == 3 &&
      saved[0] == fingerprint &&
      (int.tryParse(saved[2]) ?? 0) > now.millisecondsSinceEpoch) {
    reference = saved[1];
  } else {
    final random = Random.secure();
    final suffix = List.generate(
      16,
      (_) => random.nextInt(16).toRadixString(16),
    ).join().toUpperCase();
    final date = now.toIso8601String().substring(2, 10).replaceAll('-', '');
    reference = 'WA-$date-$suffix';
    await prefs.setStringList(key, [
      fingerprint,
      reference,
      now.add(const Duration(days: 1)).millisecondsSinceEpoch.toString(),
    ]);
  }
  return 'New order request #$reference\n\n$body';
}

String _item(CartLine line) {
  final product = line.product;
  final unit = _clean(product.unit ?? '');
  final sku = product.sku?.trim() ?? '';
  final code = RegExp(r'^[A-Za-z0-9_.-]{1,80}$').hasMatch(sku) ? sku : '?';
  return '${line.quantity} x ${_clean(product.name)}${unit.isEmpty ? '' : ' ($unit)'} - Rs. ${_money(line.totalMinor)} [SKU:$code]';
}

class RequestScreen extends StatefulWidget {
  const RequestScreen({super.key, required this.lines});
  final List<CartLine> lines;

  @override
  State<RequestScreen> createState() => _RequestScreenState();
}

class _RequestScreenState extends State<RequestScreen> {
  final name = TextEditingController();
  final phone = TextEditingController();
  final address = TextEditingController();
  String? message;
  String? notice;
  bool busy = false;

  @override
  void dispose() {
    name.dispose();
    phone.dispose();
    address.dispose();
    super.dispose();
  }

  Future<void> review() async {
    final digits = phone.text.replaceAll(RegExp(r'[\s()-]'), '');
    if (name.text.trim().isEmpty ||
        address.text.trim().length < 3 ||
        !RegExp(r'^(?:\+?977)?9[6-9]\d{8}$').hasMatch(digits)) {
      setState(
        () => notice =
            'Enter your name, a valid Nepali mobile number and a complete address.',
      );
      return;
    }
    setState(() {
      busy = true;
      notice = null;
    });
    try {
      final text = await prepareBasket(
        widget.lines,
        name.text,
        digits,
        address.text,
      );
      if (mounted) setState(() => message = text);
    } catch (_) {
      if (mounted) {
        setState(
          () => notice =
              'Unable to prepare the request. Check your basket and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> open(Uri url) async {
    try {
      if (await launchUrl(url, mode: LaunchMode.externalApplication)) return;
    } catch (_) {
      // The manual copy option stays available even without a WhatsApp client.
    }
    if (mounted) {
      setState(
        () => notice = 'Copy the request and send it to +977 9713256553.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = message;
    final url = requestUrl(text);
    final large = url.toString().length > 7500;
    return Scaffold(
      appBar: AppBar(title: const Text('WhatsApp request')),
      body: ListView(
        padding: const EdgeInsets.all(18),
        children: [
          const Text(
            'PASALHO · +977 9713256553',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          if (text == null) ...[
            TextField(
              controller: name,
              maxLength: 100,
              decoration: const InputDecoration(labelText: 'Full name'),
            ),
            TextField(
              controller: phone,
              maxLength: 20,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Delivery phone'),
            ),
            TextField(
              controller: address,
              maxLength: 300,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Complete address'),
            ),
            ElevatedButton(
              onPressed: busy ? null : review,
              child: const Text('Review message'),
            ),
          ] else ...[
            SelectableText(text),
            const SizedBox(height: 16),
            const Text(
              'Opening WhatsApp shares these details with WhatsApp. Press Send and wait for staff confirmation. Your basket stays here.',
            ),
            if (large)
              const Text('Copy this long request and paste it into the chat.'),
            ElevatedButton(
              onPressed: () => open(large ? requestUrl() : url),
              child: const Text('Open WhatsApp'),
            ),
            TextButton(
              onPressed: () async {
                try {
                  await Clipboard.setData(ClipboardData(text: text));
                  if (mounted) setState(() => notice = 'Request copied.');
                } catch (_) {
                  if (mounted) {
                    setState(
                      () => notice = 'Select the message to copy it manually.',
                    );
                  }
                }
              },
              child: const Text('Copy request'),
            ),
            TextButton(
              onPressed: () => setState(() {
                message = null;
                notice = null;
              }),
              child: const Text('Edit details'),
            ),
          ],
          if (notice != null) Text(notice!),
        ],
      ),
    );
  }
}
