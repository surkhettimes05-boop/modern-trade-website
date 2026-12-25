class AppConfig {
  static const maxCartQuantity =
      int.fromEnvironment('MAX_CART_QUANTITY', defaultValue: 99);
  static const supportPhone = '+9779713256553';
  static const privacyUrl = String.fromEnvironment('PRIVACY_POLICY_URL');
  static const termsUrl = String.fromEnvironment('TERMS_URL');
}
