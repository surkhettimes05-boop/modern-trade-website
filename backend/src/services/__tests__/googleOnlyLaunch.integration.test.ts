import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { query } from "../../database/connection.js";
import { findOrCreateFirebaseGoogleCustomer } from "../firebaseCustomerIdentityService.js";
import { CreatorGoogleAccessError, findOrLinkCreatorGoogleIdentity } from "../creatorGoogleIdentityService.js";
import { createMemberPricingQuote } from "../memberPricingQuoteService.js";

test("verified Google identity creates one phone-free customer", async () => {
  const subject = `qa-${randomUUID()}`;
  const identity = {
    subject,
    email: `qa-${randomUUID()}@example.invalid`,
    emailVerified: true,
    displayName: "Google Customer",
  };
  let customerId = "";
  try {
    const first = await findOrCreateFirebaseGoogleCustomer(identity);
    customerId = first.customerId;
    expect(first.created).toBe(true);
    const second = await findOrCreateFirebaseGoogleCustomer(identity);
    expect(second).toEqual({ customerId, created: false });
    const customer = await query(
      "SELECT phone_normalized, phone_hash, verification_status FROM customers WHERE id = $1",
      [customerId],
    );
    expect(customer.rows[0]).toMatchObject({
      phone_normalized: null,
      phone_hash: null,
      verification_status: "VERIFIED",
    });
    await expect(findOrCreateFirebaseGoogleCustomer({ ...identity, emailVerified: false }))
      .rejects.toThrow("verified Google email");
  } finally {
    if (customerId) {
      await query("DELETE FROM customer_audit_log WHERE customer_id = $1", [customerId]);
      await query("DELETE FROM customer_external_identities WHERE customer_id = $1", [customerId]);
      await query("DELETE FROM customers WHERE id = $1", [customerId]);
    }
  }
});

test("Google-only customer can receive a signed web price quote", async () => {
  process.env.MEMBER_PRICING_QUOTE_SECRET ||= "test-only-member-pricing-quote-secret-at-least-32-bytes";
  await query(await readFile("../database/development_seed.sql", "utf8"));
  const identity = {
    subject: `qa-${randomUUID()}`,
    email: `quote-${randomUUID()}@example.invalid`,
    emailVerified: true,
  };
  const { customerId } = await findOrCreateFirebaseGoogleCustomer(identity);
  try {
    const catalog = await query(
      `SELECT s.id AS store_id, p.sku FROM stores s
         JOIN product_prices pp ON pp.store_id = s.id AND pp.active = TRUE
         JOIN products p ON p.id = pp.product_id AND p.status = 'PUBLISHED'
        WHERE s.name_en = 'Pasalho Birendranagar' LIMIT 1`,
    );
    expect(catalog.rowCount).toBe(1);
    const quote = await createMemberPricingQuote({
      channel: "WEB",
      storeReference: catalog.rows[0].store_id,
      customerReference: customerId,
      customerPhoneReference: `google:${identity.subject}`,
      items: [{ sku: catalog.rows[0].sku, quantity: "1" }],
    });
    expect(quote.customerReference).toBe(customerId);
    expect(quote.signedQuoteToken.length).toBeGreaterThan(20);
    await query("DELETE FROM member_pricing_quotes WHERE id = $1", [quote.quoteId]);
  } finally {
    await query("DELETE FROM customer_audit_log WHERE customer_id = $1", [customerId]);
    await query("DELETE FROM customer_external_identities WHERE customer_id = $1", [customerId]);
    await query("DELETE FROM customers WHERE id = $1", [customerId]);
  }
});

test("creator Google access binds only one active staff-created profile", async () => {
  const id = randomUUID();
  const email = `creator-${randomUUID()}@example.invalid`;
  const firstSubject = `qa-${randomUUID()}`;
  const identity = { subject: firstSubject, email, emailVerified: true };
  await query(
    `INSERT INTO creators
       (id, creator_code, display_name, contact_email, status, referral_slug, created_by)
     VALUES ($1, $2, 'Google Creator', $3, 'ACTIVE', $4, 'QA')`,
    [id, `QA-${randomUUID().slice(0, 8)}`, email, `qa-${randomUUID()}`],
  );
  try {
    await expect(findOrLinkCreatorGoogleIdentity(identity)).resolves.toBe(id);
    await expect(findOrLinkCreatorGoogleIdentity(identity)).resolves.toBe(id);
    await expect(findOrLinkCreatorGoogleIdentity({ ...identity, subject: `qa-${randomUUID()}` }))
      .rejects.toMatchObject({ statusCode: 409 } satisfies Partial<CreatorGoogleAccessError>);
    await expect(findOrLinkCreatorGoogleIdentity({ ...identity, emailVerified: false }))
      .rejects.toMatchObject({ statusCode: 403 } satisfies Partial<CreatorGoogleAccessError>);
    await query("UPDATE creators SET status = 'PAUSED' WHERE id = $1", [id]);
    await expect(findOrLinkCreatorGoogleIdentity(identity))
      .rejects.toMatchObject({ statusCode: 403 } satisfies Partial<CreatorGoogleAccessError>);
  } finally {
    await query("DELETE FROM creator_external_identities WHERE creator_id = $1", [id]);
    await query("DELETE FROM creators WHERE id = $1", [id]);
  }
});
