import { query, getPool } from "../database/connection.js";
import { CustomerService } from "./customerService.js";
import { RuleEngineService } from "./ruleEngineService.js";
import { LedgerService } from "./ledgerService.js";
import { EarnLotsService } from "./earnLotsService.js";
import { normalizePhone } from "../utils/phoneNormalization.js";
import { MARKET } from "../config/market.js";
import {
  calculatePricedLine,
  centsMoney,
  moneyCents,
  resolveMemberPricing,
} from "./memberPricingService.js";

const customerService = new CustomerService();
const ruleEngineService = new RuleEngineService();
const ledgerService = new LedgerService();
const earnLotsService = new EarnLotsService();

interface QuoteRequest {
  customer_id?: string;
  items: Array<{
    product_id: string;
    sku?: string;
    category_id?: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  total_amount: number;
  store_id: string;
  channel: string;
}

interface QuoteResponse {
  customer_id?: string;
  points_earned: number;
  points_available: number;
  applied_rules: any[];
  calculation_trace: any[];
  explanation: string;
}

interface CreateSaleInput {
  sale_number: string;
  customer_id?: string;
  store_id: string;
  total_amount: number;
  currency?: string;
  payment_method?: string;
  items: Array<{
    product_id?: string;
    sku?: string;
    product_name?: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    discount_amount?: number;
    points_eligible?: boolean;
  }>;
  created_by: string;
  idempotency_key?: string;
}

export class POSService {
  /**
   * Lookup customer by phone for POS
   */
  async lookupCustomer(phone: string) {
    try {
      const phoneNormalized = normalizePhone(phone);
      const customer = await customerService.findByPhone(phoneNormalized);

      if (!customer) {
        return {
          found: false,
          message: "Customer not found",
        };
      }

      // Get current balance
      const balance = await ledgerService.calculateBalance(customer.id);

      return {
        found: true,
        customer: {
          id: customer.id,
          phone_masked: customer.phone_masked,
          preferred_name: customer.preferred_name,
          verification_status: customer.verification_status,
          language: customer.language,
        },
        balance,
      };
    } catch {
      throw new Error("Failed to lookup customer");
    }
  }

  /**
   * Enroll new customer from POS
   */
  async enrollCustomer(input: {
    phone: string;
    preferred_name?: string;
    email?: string;
    language?: string;
    store_id: string;
    enrolled_by: string;
  }) {
    try {
      const customer = await customerService.createCustomer({
        phone: input.phone,
        preferred_name: input.preferred_name,
        email: input.email,
        language: input.language || "en",
        home_store_id: input.store_id,
        enrollment_source: "POS",
        enrollment_location_id: input.store_id,
        enrollment_channel: "IN_STORE",
        enrolled_by: input.enrolled_by,
      });

      // Get balance (will be 0 for new customer)
      const balance = await ledgerService.calculateBalance(customer.id);

      return {
        success: true,
        customer: {
          id: customer.id,
          phone_masked: customer.phone_masked,
          preferred_name: customer.preferred_name,
          verification_status: customer.verification_status,
        },
        balance,
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes("already exists")) {
        return {
          success: false,
          error: "Customer with this phone number already exists",
        };
      }
      throw new Error("Failed to enroll customer");
    }
  }

  /**
   * Quote points for a sale (before completion)
   */
  async quotePoints(request: QuoteRequest): Promise<QuoteResponse> {
    try {
      // Calculate points using rule engine
      const calculation = await ruleEngineService.calculatePoints({
        items: request.items,
        total_amount: request.total_amount,
        customer_id: request.customer_id,
        store_id: request.store_id,
        channel: request.channel,
      });

      // Get current balance if customer provided
      let pointsAvailable = 0;
      if (request.customer_id) {
        const balance = await ledgerService.calculateBalance(
          request.customer_id,
        );
        pointsAvailable = balance.available;
      }

      return {
        customer_id: request.customer_id,
        points_earned: calculation.points,
        points_available: pointsAvailable,
        applied_rules: calculation.applied_rules,
        calculation_trace: calculation.calculation_trace,
        explanation: calculation.explanation,
      };
    } catch {
      throw new Error("Failed to quote points");
    }
  }

  /**
   * Create a sale (draft)
   */
  async createSale(
    input: CreateSaleInput,
  ): Promise<{
    success: boolean;
    sale_id: string;
    sale_number: string;
    sale_status: string;
    error?: string;
  }> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      if (input.currency && input.currency !== MARKET.currencyCode)
        throw new Error("NPR is required");
      if (input.payment_method && input.payment_method !== "CASH")
        throw new Error("Cash POS only");
      if (!input.items.length || input.items.length > 100)
        throw new Error("Invalid sale items");
      if (!input.idempotency_key)
        throw new Error("An idempotency key is required");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `pos:${input.idempotency_key}`,
      ]);
      const existing = await client.query(
        "SELECT * FROM sales WHERE idempotency_key = $1",
        [input.idempotency_key],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].store_id !== input.store_id)
          throw new Error("Idempotency key conflict");
        await client.query("COMMIT");
        return {
          success: true,
          sale_id: existing.rows[0].id,
          sale_number: existing.rows[0].sale_number,
          sale_status: existing.rows[0].sale_status,
        };
      }
      for (const item of input.items) {
        if (
          !item.product_id ||
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 999
        ) {
          throw new Error("Invalid sale quantity or product");
        }
      }
      const prices = await resolveMemberPricing(client, {
        storeId: input.store_id,
        customerId: input.customer_id,
        channel: "POS",
        productIds: input.items.map((item) => String(item.product_id)),
      });
      const pricesByProduct = new Map(
        prices.map((price) => [price.product_id, price]),
      );
      const priced = [];
      let totalPaisa = 0n;
      let discountPaisa = 0n;
      for (const item of input.items) {
        if (!item.product_id) {
          throw new Error("Invalid sale product");
        }
        const price = pricesByProduct.get(item.product_id);
        if (!price) throw new Error("Product price unavailable");
        const line = calculatePricedLine(price, item.quantity);
        totalPaisa += moneyCents(line.lineTotal);
        discountPaisa += moneyCents(line.discountAmount);
        priced.push({
          product_id: item.product_id,
          quantity: item.quantity,
          sku: price.sku,
          product_name: price.product_name,
          regularPrice: line.regularUnitPrice,
          discountAmount: line.discountAmount,
          lineTotal: line.lineTotal,
          promotionId: line.promotionId,
        });
      }
      const result = await client.query(
        `INSERT INTO sales (
          sale_number, customer_id, store_id, total_amount, discount_amount,
          currency, payment_method, sale_status, idempotency_key, created_by
         ) VALUES ($1, $2, $3, $4::numeric, $5::numeric,
                   'NPR', 'CASH', 'DRAFT', $6, $7)
         RETURNING *`,
        [
          input.sale_number,
          input.customer_id || null,
          input.store_id,
          centsMoney(totalPaisa),
          centsMoney(discountPaisa),
          input.idempotency_key,
          input.created_by,
        ],
      );
      const sale = result.rows[0];
      for (const item of priced) {
        await client.query(
          `INSERT INTO sale_items (
            sale_id, product_id, sku, product_name, quantity, unit_price,
            line_total, discount_amount, points_eligible,
            member_pricing_promotion_id
           ) VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric,
                     $8::numeric, TRUE, $9)`,
          [
            sale.id,
            item.product_id,
            item.sku,
            item.product_name,
            item.quantity,
            item.regularPrice,
            item.lineTotal,
            item.discountAmount,
            item.promotionId,
          ],
        );
      }
      await client.query("COMMIT");
      return {
        success: true,
        sale_id: sale.id,
        sale_number: sale.sale_number,
        sale_status: sale.sale_status,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async updateSaleStatus(saleId: string, status: string, updatedBy: string, cashReceived?: number) {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        "SELECT * FROM sales WHERE id = $1 FOR UPDATE",
        [saleId],
      );
      const sale = result.rows[0];
      if (!sale) throw new Error("Sale not found");
      if (sale.sale_status === status) {
        if (status === "COMPLETED") {
          const tender = await client.query(
            "SELECT cash_received FROM tenders WHERE sale_id = $1 AND tender_type = 'CASH' LIMIT 1",
            [saleId],
          );
          if (!tender.rows[0]?.cash_received) throw new Error("Cash tender evidence unavailable");
          if (cashReceived !== undefined && Number(tender.rows[0].cash_received) !== cashReceived)
            throw new Error("Cash tender amount conflicts with completed sale");
        }
        await client.query("COMMIT");
        return sale;
      }
      if (
        !["DRAFT", "PENDING"].includes(sale.sale_status) ||
        !["PENDING", "COMPLETED"].includes(status)
      ) {
        throw new Error("Sale transition unavailable in cash pilot");
      }
      let shiftId: string | null = null;
      if (status === "COMPLETED") {
        if (sale.payment_method !== "CASH" || sale.currency !== "NPR")
          throw new Error("Cash NPR sale required");
        if (cashReceived === undefined || !Number.isFinite(cashReceived) || cashReceived < 0 ||
            Math.abs(cashReceived * 100 - Math.round(cashReceived * 100)) > 1e-7)
          throw new Error("A two-decimal counted cash amount is required");
        const totalPaisa = moneyCents(String(sale.total_amount));
        const receivedPaisa = BigInt(Math.round(cashReceived * 100));
        if (receivedPaisa < totalPaisa) throw new Error("Cash received is less than the sale total");
        const shift = await client.query(
          "SELECT id FROM shifts WHERE store_id = $1 AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 2 FOR UPDATE",
          [sale.store_id],
        );
        if (!shift.rows[0]) throw new Error("An open cash shift is required");
        if (shift.rows.length > 1) throw new Error("Multiple open cash shifts require reconciliation");
        shiftId = shift.rows[0].id;
        const items = await client.query(
          "SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY product_id",
          [saleId],
        );
        if (!items.rows.length) throw new Error("Sale is empty");
        for (const item of items.rows) {
          await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            `${item.product_id}:${sale.store_id}`,
          ]);
          const batches = await client.query(
            "SELECT id, batch_id, quantity FROM batch_inventory WHERE store_id = $1 AND product_id = $2 AND quantity > 0 AND (expiry_date IS NULL OR expiry_date >= (NOW() AT TIME ZONE 'Asia/Kathmandu')::date) ORDER BY expiry_date, created_at FOR UPDATE",
            [sale.store_id, item.product_id],
          );
          const reserved = await client.query(
            "SELECT COALESCE(SUM(quantity), 0) AS quantity FROM stock_reservations WHERE store_id = $1 AND product_id = $2 AND status = 'ACTIVE' AND (order_id IS NOT NULL OR expires_at > NOW())",
            [sale.store_id, item.product_id],
          );
          let remaining = Number(item.quantity);
          const stock = batches.rows.reduce(
            (sum, batch) => sum + Number(batch.quantity),
            0,
          );
          if (
            remaining <= 0 ||
            stock - Number(reserved.rows[0].quantity) < remaining
          )
            throw new Error("Insufficient unreserved stock");
          for (const batch of batches.rows) {
            if (remaining <= 0) break;
            const deduct = Math.min(remaining, Number(batch.quantity));
            await client.query(
              "UPDATE batch_inventory SET quantity = quantity - $1, updated_at = NOW() WHERE id = $2",
              [deduct, batch.id],
            );
            await client.query(
              `INSERT INTO inventory_transactions (transaction_type, store_id, product_id, batch_id, quantity, reference_id, reference_type, reason, performed_by)
               VALUES ('ISSUE', $1, $2, $3, $4, $5, 'CASH_POS', 'Cash sale completed', $6)`,
              [
                sale.store_id,
                item.product_id,
                batch.batch_id,
                -deduct,
                saleId,
                updatedBy,
              ],
            );
            remaining -= deduct;
          }
        }
        await client.query(
          `INSERT INTO tenders (sale_id, tender_type, amount, currency, cash_received,
                                change_amount, collected_by)
           VALUES ($1, 'CASH', $2::numeric, 'NPR', $3::numeric, $4::numeric, $5)`,
          [saleId, centsMoney(totalPaisa), centsMoney(receivedPaisa),
           centsMoney(receivedPaisa - totalPaisa), updatedBy],
        );
        await client.query(
          `UPDATE shifts SET transaction_count = COALESCE(transaction_count, 0) + 1,
                             gross_sales = COALESCE(gross_sales, 0) + $2::numeric,
                             net_sales = COALESCE(net_sales, 0) + $2::numeric,
                             total_discounts = COALESCE(total_discounts, 0) + $3::numeric,
                             updated_at = NOW()
            WHERE id = $1`,
          [shiftId, centsMoney(totalPaisa), String(sale.discount_amount || 0)],
        );
      }
      const updated = await client.query(
        `UPDATE sales SET sale_status = $1::varchar, updated_by = $2,
                          completed_at = CASE WHEN $1::varchar = 'COMPLETED' THEN NOW() ELSE completed_at END,
                          sale_timestamp = CASE WHEN $1::varchar = 'COMPLETED' THEN NOW() ELSE sale_timestamp END,
                          shift_id = COALESCE($3::uuid, shift_id)
          WHERE id = $4 RETURNING *`,
        [status, updatedBy, shiftId, saleId],
      );
      await client.query("COMMIT");
      return updated.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Attach customer to sale
   */
  async attachCustomerToSale(saleId: string, customerId: string) {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const saleResult = await client.query(
        `SELECT id, store_id
           FROM sales
          WHERE id = $1 AND sale_status = 'DRAFT'
          FOR UPDATE`,
        [saleId],
      );
      if (!saleResult.rowCount) {
        throw new Error("Sale not found or not in DRAFT status");
      }
      const items = await client.query(
        `SELECT id::text, product_id::text, quantity
           FROM sale_items
          WHERE sale_id = $1
          ORDER BY id
          FOR UPDATE`,
        [saleId],
      );
      const prices = await resolveMemberPricing(client, {
        storeId: String(saleResult.rows[0].store_id),
        customerId,
        channel: "POS",
        productIds: items.rows.map((item) => String(item.product_id)),
      });
      const pricesByProduct = new Map(
        prices.map((price) => [price.product_id, price]),
      );
      let totalPaisa = 0n;
      let discountPaisa = 0n;
      for (const item of items.rows) {
        const price = pricesByProduct.get(String(item.product_id));
        if (!price) throw new Error("Product price unavailable");
        const line = calculatePricedLine(price, Number(item.quantity));
        totalPaisa += moneyCents(line.lineTotal);
        discountPaisa += moneyCents(line.discountAmount);
        await client.query(
          `UPDATE sale_items
              SET unit_price = $2::numeric,
                  line_total = $3::numeric,
                  discount_amount = $4::numeric,
                  member_pricing_promotion_id = $5
            WHERE id = $1`,
          [
            item.id,
            line.regularUnitPrice,
            line.lineTotal,
            line.discountAmount,
            line.promotionId,
          ],
        );
      }
      const updated = await client.query(
        `UPDATE sales
            SET customer_id = $1,
                total_amount = $2::numeric,
                discount_amount = $3::numeric
          WHERE id = $4
          RETURNING *`,
        [customerId, centsMoney(totalPaisa), centsMoney(discountPaisa), saleId],
      );
      await client.query("COMMIT");
      return updated.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Get sale by ID
   */
  async getSale(saleId: string) {
    try {
      const result = await query(`SELECT * FROM sales WHERE id = $1`, [saleId]);

      if (result.rows.length === 0) {
        throw new Error("Sale not found");
      }

      // Get sale items
      const itemsResult = await query(
        `SELECT * FROM sale_items WHERE sale_id = $1`,
        [saleId],
      );

      const tenders = await query(
        `SELECT tender_type, amount, currency, cash_received, change_amount, tender_timestamp
           FROM tenders WHERE sale_id = $1 ORDER BY tender_timestamp`,
        [saleId],
      );

      return {
        ...result.rows[0],
        items: itemsResult.rows,
        tenders: tenders.rows,
      };
    } catch (error) {
      if (error instanceof Error && error.message === "Sale not found") throw error;
      throw new Error("Failed to fetch sale");
    }
  }

  /**
   * Get sale by sale number
   */
  async getSaleByNumber(saleNumber: string) {
    try {
      const result = await query(`SELECT id FROM sales WHERE sale_number = $1`, [
        saleNumber,
      ]);

      if (result.rows.length === 0) {
        throw new Error("Sale not found");
      }

      return await this.getSale(result.rows[0].id);
    } catch (error) {
      if (error instanceof Error && error.message === "Sale not found") throw error;
      throw new Error("Failed to fetch sale");
    }
  }

  /**
   * Post earn points after sale completion
   */
  async postEarnPoints(saleId: string, postedBy: string) {
    try {
      // Get sale details
      const sale = await this.getSale(saleId);

      if (sale.sale_status !== "COMPLETED") {
        throw new Error("Sale must be COMPLETED to post earn points");
      }

      if (!sale.customer_id) {
        throw new Error("Sale must have a customer to post earn points");
      }

      // Check if already posted
      if (sale.points_earned > 0) {
        throw new Error("Earn points already posted for this sale");
      }

      // Calculate points using rule engine
      const calculation = await ruleEngineService.calculatePoints({
        items: sale.items.map((item: any) => ({
          product_id: item.product_id || "",
          sku: item.sku,
          category_id: item.product_id, // Would need category lookup
          quantity: item.quantity,
          unit_price: item.unit_price,
          line_total: item.line_total,
        })),
        total_amount: sale.total_amount,
        customer_id: sale.customer_id,
        store_id: sale.store_id,
        channel: "IN_STORE",
      });

      if (calculation.points <= 0) {
        return {
          success: true,
          points_earned: 0,
          message: "No points earned based on rules",
        };
      }

      // Create ledger entry
      const ledgerEntry = await ledgerService.createEntry({
        customer_id: sale.customer_id,
        points_signed: calculation.points,
        entry_type: "EARN",
        effective_timestamp: new Date(),
        source_type: "SALE",
        source_id: sale.id,
        location_id: sale.store_id,
        idempotency_key: `sale_${sale.id}_earn`,
        actor: postedBy,
        reason: "Earn points from sale",
        calculation_metadata: {
          sale_number: sale.sale_number,
          total_amount: sale.total_amount,
          applied_rules: calculation.applied_rules.map((r) => ({
            id: r.id,
            name: r.name,
          })),
        },
      });

      // Create earn lot for expiry tracking
      const expiryDate = new Date();
      expiryDate.setFullYear(expiryDate.getFullYear() + 1); // Default 1 year expiry

      await earnLotsService.createEarnLot({
        customer_id: sale.customer_id,
        ledger_entry_id: ledgerEntry.id,
        original_points: calculation.points,
        available_date: new Date(),
        expiry_date: expiryDate,
      });

      // Update sale with points earned
      await query(`UPDATE sales SET points_earned = $1 WHERE id = $2`, [
        calculation.points,
        saleId,
      ]);

      return {
        success: true,
        points_earned: calculation.points,
        ledger_entry_id: ledgerEntry.id,
        explanation: calculation.explanation,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to post earn points: ${error.message}`);
      }
      throw new Error("Failed to post earn points");
    }
  }

  /**
   * Authorize redemption (check if customer has enough points)
   */
  async authorizeRedemption(customerId: string, pointsToRedeem: number) {
    try {
      if (pointsToRedeem <= 0) {
        throw new Error("Points to redeem must be positive");
      }

      // Get current balance
      const balance = await ledgerService.calculateBalance(customerId);

      if (balance.available < pointsToRedeem) {
        return {
          authorized: false,
          available_points: balance.available,
          requested_points: pointsToRedeem,
          shortfall: pointsToRedeem - balance.available,
        };
      }

      return {
        authorized: true,
        available_points: balance.available,
        requested_points: pointsToRedeem,
        remaining_after: balance.available - pointsToRedeem,
      };
    } catch {
      throw new Error("Failed to authorize redemption");
    }
  }

  /**
   * Post redemption (deduct points from earn lots and create ledger entry)
   */
  async postRedemption(
    saleId: string,
    pointsToRedeem: number,
    postedBy: string,
  ) {
    try {
      // Get sale details
      const sale = await this.getSale(saleId);

      if (sale.sale_status !== "COMPLETED") {
        throw new Error("Sale must be COMPLETED to post redemption");
      }

      if (!sale.customer_id) {
        throw new Error("Sale must have a customer to post redemption");
      }

      // Check if already posted
      if (sale.points_redeemed > 0) {
        throw new Error("Redemption already posted for this sale");
      }

      // Authorize redemption
      const authorization = await this.authorizeRedemption(
        sale.customer_id,
        pointsToRedeem,
      );
      if (!authorization.authorized) {
        throw new Error(
          `Insufficient points: available ${authorization.available_points}, requested ${pointsToRedeem}`,
        );
      }

      // Deduct points from earn lots (FIFO)
      await earnLotsService.deductPoints(sale.customer_id, pointsToRedeem);

      // Create ledger entry
      const ledgerEntry = await ledgerService.createEntry({
        customer_id: sale.customer_id,
        points_signed: -pointsToRedeem,
        entry_type: "REDEEM",
        effective_timestamp: new Date(),
        source_type: "SALE",
        source_id: sale.id,
        location_id: sale.store_id,
        idempotency_key: `sale_${sale.id}_redeem`,
        actor: postedBy,
        reason: "Redeem points for purchase",
        calculation_metadata: {
          sale_number: sale.sale_number,
          points_redeemed: pointsToRedeem,
        },
      });

      // Update sale with points redeemed
      await query(`UPDATE sales SET points_redeemed = $1 WHERE id = $2`, [
        pointsToRedeem,
        saleId,
      ]);

      return {
        success: true,
        points_redeemed: pointsToRedeem,
        ledger_entry_id: ledgerEntry.id,
        remaining_balance: authorization.remaining_after,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to post redemption: ${error.message}`);
      }
      throw new Error("Failed to post redemption");
    }
  }

  /** Abandon a draft before stock and cash move. Completed sales need a return. */
  async voidSale(saleId: string, voidedBy: string, voidReason: string) {
    if (!voidReason.trim()) throw new Error("A void reason is required");
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const found = await client.query("SELECT sale_status FROM sales WHERE id = $1 FOR UPDATE", [saleId]);
      if (!found.rows[0]) throw new Error("Sale not found");
      if (!["DRAFT", "PENDING"].includes(found.rows[0].sale_status))
        throw new Error("Only unpaid draft sales can be voided; use the return workflow after completion");
      await client.query(
        `UPDATE sales SET sale_status = 'VOIDED', voided_at = NOW(),
                          voided_by = $1, void_reason = $2, updated_by = $1
          WHERE id = $3`,
        [voidedBy, voidReason.trim(), saleId],
      );
      await client.query("COMMIT");
      return {
        success: true,
        message: "Draft sale voided",
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (error instanceof Error) {
        throw new Error(`Failed to void sale: ${error.message}`);
      }
      throw new Error("Failed to void sale");
    } finally {
      client.release();
    }
  }

  /**
   * Process a return (reverse points proportionally)
   */
  async processReturn(returnInput: {
    return_number: string;
    sale_id: string;
    customer_id: string;
    store_id: string;
    total_amount: number;
    items: Array<{
      sale_item_id: string;
      quantity: number;
      return_amount: number;
    }>;
    processed_by: string;
  }) {
    try {
      // Get sale details
      const sale = await this.getSale(returnInput.sale_id);

      if (sale.sale_status !== "COMPLETED") {
        throw new Error("Can only return COMPLETED sales");
      }

      // Create return record
      const returnResult = await query(
        `INSERT INTO returns (return_number, sale_id, customer_id, store_id, total_amount, return_status, processed_by)
         VALUES ($1, $2, $3, $4, $5, 'PROCESSED', $6)
         RETURNING *`,
        [
          returnInput.return_number,
          returnInput.sale_id,
          returnInput.customer_id,
          returnInput.store_id,
          returnInput.total_amount,
          returnInput.processed_by,
        ],
      );

      const returnRecord = returnResult.rows[0];

      // Calculate proportion of points to reverse
      const returnRatio = returnInput.total_amount / sale.total_amount;
      const pointsToReverse = Math.floor(sale.points_earned * returnRatio);
      const redemptionToRestore = Math.floor(
        sale.points_redeemed * returnRatio,
      );

      // Reverse earn points proportionally
      if (pointsToReverse > 0) {
        const earnLedgerEntries = await ledgerService.getBySource(
          "SALE",
          sale.id,
        );
        const earnEntry = earnLedgerEntries.find(
          (e) => e.entry_type === "EARN",
        );

        if (earnEntry) {
          // Restore points to earn lots
          await earnLotsService.restorePoints(
            returnInput.customer_id,
            pointsToReverse,
            earnEntry.id,
          );

          // Create reversal ledger entry
          await ledgerService.createEntry({
            customer_id: returnInput.customer_id,
            points_signed: -pointsToReverse,
            entry_type: "REVERSAL",
            effective_timestamp: new Date(),
            source_type: "RETURN",
            source_id: returnRecord.id,
            location_id: returnInput.store_id,
            idempotency_key: `return_${returnRecord.id}_earn`,
            actor: returnInput.processed_by,
            reason: "Return processed",
            reversal_of_id: earnEntry.id,
            reversal_reason: "Partial return",
            calculation_metadata: {
              sale_number: sale.sale_number,
              return_number: returnInput.return_number,
              return_ratio: returnRatio,
              points_reversed: pointsToReverse,
            },
          });
        }
      }

      // Restore redemption proportionally
      if (redemptionToRestore > 0) {
        const redeemLedgerEntries = await ledgerService.getBySource(
          "SALE",
          sale.id,
        );
        const redeemEntry = redeemLedgerEntries.find(
          (e) => e.entry_type === "REDEEM",
        );

        if (redeemEntry) {
          // Create reversal ledger entry (restores points)
          await ledgerService.createEntry({
            customer_id: returnInput.customer_id,
            points_signed: redemptionToRestore,
            entry_type: "REVERSAL",
            effective_timestamp: new Date(),
            source_type: "RETURN",
            source_id: returnRecord.id,
            location_id: returnInput.store_id,
            idempotency_key: `return_${returnRecord.id}_redeem`,
            actor: returnInput.processed_by,
            reason: "Return processed",
            reversal_of_id: redeemEntry.id,
            reversal_reason: "Partial return",
            calculation_metadata: {
              sale_number: sale.sale_number,
              return_number: returnInput.return_number,
              return_ratio: returnRatio,
              points_restored: redemptionToRestore,
            },
          });
        }
      }

      // Insert return items
      for (const item of returnInput.items) {
        await query(
          `INSERT INTO return_items (return_id, sale_item_id, quantity, return_amount)
           VALUES ($1, $2, $3, $4)`,
          [
            returnRecord.id,
            item.sale_item_id,
            item.quantity,
            item.return_amount,
          ],
        );
      }

      // Update sale status to RETURNED if full return
      if (returnInput.total_amount >= sale.total_amount) {
        await query(`UPDATE sales SET sale_status = 'RETURNED' WHERE id = $1`, [
          returnInput.sale_id,
        ]);
      }

      // Update return record with points reversed
      await query(
        `UPDATE returns SET points_reversed = $1, redemption_reversed = $2 WHERE id = $3`,
        [pointsToReverse, redemptionToRestore, returnRecord.id],
      );

      return {
        success: true,
        return_id: returnRecord.id,
        points_reversed: pointsToReverse,
        redemption_restored: redemptionToRestore,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to process return: ${error.message}`);
      }
      throw new Error("Failed to process return");
    }
  }
}
