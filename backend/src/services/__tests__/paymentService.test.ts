import { describe, it, expect, beforeEach, afterEach } from "@jest/globals";
import { PaymentService } from "../paymentService.js";
import { getPool, query } from "../../database/connection.js";

jest.mock("../../database/connection.js");

describe("PaymentService", () => {
  let paymentService: PaymentService;

  beforeEach(() => {
    paymentService = new PaymentService();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe("createPaymentIntent", () => {
    it("rejects eSewa while electronic payments are disabled", async () => {
      await expect(
        paymentService.createPaymentIntent({
          provider: "ESEWA",
          amount_npr: 1000,
          store_id: "store-uuid",
        }),
      ).rejects.toThrow("Electronic payments are disabled");
    });

    it("rejects Khalti when enabled without merchant credentials", async () => {
      process.env.ENABLE_ELECTRONIC_PAYMENTS = "true";
      const configuredService = new PaymentService();
      await expect(
        configuredService.createPaymentIntent({
          provider: "KHALTI",
          amount_npr: 500,
          store_id: "store-uuid",
        }),
      ).rejects.toThrow("credentials are missing");
      delete process.env.ENABLE_ELECTRONIC_PAYMENTS;
    });

    it("rejects a client amount that differs from the canonical order", async () => {
      process.env.ENABLE_ELECTRONIC_PAYMENTS = "true";
      process.env.ESEWA_MERCHANT_CODE = "EPAYTEST";
      process.env.ESEWA_SECRET_KEY = "test-secret";
      const configuredService = new PaymentService();
      (query as jest.Mock).mockResolvedValueOnce({ rows: [{
        id: "order-1", store_id: "store-1", customer_id: "customer-1",
        total_amount: "100.01", currency: "NPR", payment_method: "ESEWA",
        payment_status: "PENDING", status: "RECEIVED",
      }] });
      await expect(configuredService.createPaymentIntent({
        provider: "ESEWA", amount_npr: 100, order_reference: "order-1",
        customer_id: "customer-1", store_id: "store-1",
      })).rejects.toThrow("authoritative order");
      expect(query).toHaveBeenCalledTimes(1);
      delete process.env.ENABLE_ELECTRONIC_PAYMENTS;
      delete process.env.ESEWA_MERCHANT_CODE;
      delete process.env.ESEWA_SECRET_KEY;
    });

    it("reserves a Khalti attempt before calling the sandbox provider", async () => {
      process.env.ENABLE_ELECTRONIC_PAYMENTS = "true";
      process.env.KHALTI_SECRET_KEY = "test-secret";
      process.env.KHALTI_PUBLIC_KEY = "test-public";
      process.env.APP_URL = "https://merchant.example";
      const configuredService = new PaymentService();
      const canonical = { id: "order-1", store_id: "store-1", customer_id: "customer-1",
        total_amount: "100.00", currency: "NPR", payment_method: "KHALTI",
        payment_status: "PENDING", status: "PENDING_PAYMENT" };
      const events: string[] = [];
      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [canonical] })
        .mockImplementationOnce(async () => { events.push("provider-url-saved"); return { rows: [{ id: "intent-1", status: "PENDING" }] }; });
      const clientQuery = jest.fn(async (sql: string) => {
        if (sql.includes("FROM web_orders")) return { rows: [canonical] };
        if (sql.includes("FROM payment_intents")) return { rows: [] };
        if (sql.includes("generate_payment_intent_number")) return { rows: [{ number: "PAY-1" }] };
        if (sql.includes("INSERT INTO payment_intents")) {
          events.push("attempt-reserved");
          return { rows: [{ id: "intent-1", intent_number: "PAY-1", status: "PROCESSING" }] };
        }
        return { rows: [] };
      });
      (getPool as jest.Mock).mockReturnValue({ connect: async () => ({ query: clientQuery, release: jest.fn() }) });
      const fetchMock = jest.spyOn(global, "fetch").mockImplementation(async () => {
        events.push("provider-called");
        return { ok: true, json: async () => ({
          pidx: "PIDX-1", payment_url: "https://test-pay.khalti.com/?pidx=PIDX-1",
        }) } as Response;
      });
      const result = await configuredService.createPaymentIntent({
        provider: "KHALTI", amount_npr: 100, order_reference: "order-1",
        customer_id: "customer-1", store_id: "store-1",
      });
      expect(result.status).toBe("PENDING");
      expect(events).toEqual(["attempt-reserved", "provider-called", "provider-url-saved"]);
      fetchMock.mockRestore();
      delete process.env.ENABLE_ELECTRONIC_PAYMENTS;
      delete process.env.KHALTI_SECRET_KEY;
      delete process.env.KHALTI_PUBLIC_KEY;
      delete process.env.APP_URL;
    });

    it("should return existing intent on idempotency key match", async () => {
      const mockExisting = {
        id: "existing-uuid",
        intent_number: "PAY-20240115-000001",
        provider: "CASH",
        amount_npr: 1000,
        store_id: "store-uuid",
      };

      (query as jest.Mock).mockResolvedValue({ rows: [mockExisting] });

      const result = await paymentService.createPaymentIntent({
        provider: "CASH",
        amount_npr: 1000,
        store_id: "store-uuid",
        idempotency_key: "key-123",
      });

      expect(result.id).toBe("existing-uuid");
    });

    it("rejects a reused idempotency key with a different amount", async () => {
      (query as jest.Mock).mockResolvedValueOnce({ rows: [{
        id: "existing-uuid", provider: "CASH", amount_npr: "100.00",
        store_id: "store-uuid", order_reference: null, customer_id: null,
      }] });
      await expect(paymentService.createPaymentIntent({
        provider: "CASH", amount_npr: 100.01, store_id: "store-uuid",
        idempotency_key: "reused-key",
      })).rejects.toThrow("IDEMPOTENCY_CONFLICT");
    });

    it("should create CASH payment intent without provider URL", async () => {
      const mockIntent = {
        id: "intent-uuid",
        intent_number: "PAY-20240115-000003",
        provider: "CASH",
        amount_npr: 200,
        status: "CREATED",
        provider_payment_url: null,
      };

      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [{ number: "PAY-20240115-000003" }] })
        .mockResolvedValueOnce({ rows: [mockIntent] });

      const result = await paymentService.createPaymentIntent({
        provider: "CASH",
        amount_npr: 200,
        store_id: "store-uuid",
      });

      expect(result.provider).toBe("CASH");
      expect(result.provider_payment_url).toBeNull();
    });
  });

  describe("processWebhook", () => {
    it("should reject an unsigned eSewa webhook", async () => {
      const webhookData = {
        transactionId: "tx-123",
        pid: "PAY-20240115-000001",
        status: "Success",
      };

      const result = await paymentService.processWebhook(
        "ESEWA",
        webhookData,
        {},
      );

      expect(result.success).toBe(false);
      expect(result.message).toBe("Invalid signature");
      expect(query).not.toHaveBeenCalled();
    });

    it("does not persist forged webhook credentials or sensitive raw payloads", async () => {
      await paymentService.processWebhook(
        "ESEWA",
        {
          transactionId: "tx-sensitive-log-test",
          status: "Success",
          card_number: "4111111111111111",
        },
        {
          authorization: "Bearer secret-token",
          "x-esewa-signature": "secret-signature",
          "content-type": "application/json",
        },
      );

      expect(query).not.toHaveBeenCalled();
    });

    it("should reject an unsigned Khalti webhook", async () => {
      const webhookData = {
        idx: "idx-123",
        purchase_order_id: "PAY-20240115-000002",
        status: "Completed",
      };

      const result = await paymentService.processWebhook(
        "KHALTI",
        webhookData,
        {},
      );

      expect(result.success).toBe(false);
      expect(result.message).toBe("Invalid signature");
      expect(query).not.toHaveBeenCalled();
    });

    it("should ignore duplicate webhook", async () => {
      process.env.ESEWA_SECRET_KEY = "webhook-test-secret";
      const configuredService = new PaymentService();
      const webhookData = {
        transaction_code: "tx-123", status: "COMPLETE", total_amount: "100",
        transaction_uuid: "PAY-1", product_code: "EPAYTEST",
        signed_field_names: "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names",
      };
      const signature = (configuredService as any).calculateWebhookSignature("ESEWA", webhookData);

      (query as jest.Mock).mockResolvedValue({
        rows: [{ id: "existing-log", processing_status: "PROCESSED" }],
      });

      const result = await configuredService.processWebhook(
        "ESEWA",
        webhookData,
        { "x-esewa-signature": signature },
      );

      expect(result.success).toBe(true);
      expect(result.message).toBe("Duplicate webhook ignored");
      delete process.env.ESEWA_SECRET_KEY;
    });

    it("reclaims a failed verified callback for retry", async () => {
      process.env.ESEWA_SECRET_KEY = "webhook-test-secret";
      const configuredService = new PaymentService();
      const webhookData = {
        transaction_code: "tx-retry", status: "COMPLETE", total_amount: "100",
        transaction_uuid: "PAY-1", product_code: "EPAYTEST",
        signed_field_names: "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names",
      };
      const signature = (configuredService as any).calculateWebhookSignature("ESEWA", webhookData);
      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [{ id: "old-log", processing_status: "FAILED" }] })
        .mockResolvedValueOnce({ rows: [{ id: "old-log" }] })
        .mockRejectedValueOnce(new Error("Provider temporarily unavailable"))
        .mockResolvedValueOnce({ rows: [] });
      const result = await configuredService.processWebhook("ESEWA", webhookData,
        { "x-esewa-signature": signature });
      expect(result.success).toBe(false);
      expect(query).toHaveBeenNthCalledWith(2,
        expect.stringContaining("processing_status = 'FAILED' RETURNING id"), ["old-log"]);
      delete process.env.ESEWA_SECRET_KEY;
    });

    it("should reject webhook with invalid signature", async () => {
      const webhookData = { transactionId: "tx-123", status: "Success" };
      const headers = { "x-esewa-signature": "invalid-signature" };

      const result = await paymentService.processWebhook(
        "ESEWA",
        webhookData,
        headers,
      );

      expect(result.success).toBe(false);
      expect(result.message).toBe("Invalid signature");
      expect(query).not.toHaveBeenCalled();
    });

    it("records a verified webhook processing failure against the webhook log", async () => {
      process.env.ESEWA_SECRET_KEY = "webhook-test-secret";
      const configuredPaymentService = new PaymentService();
      const webhookData = {
        transaction_code: "tx-processing-failure",
        status: "COMPLETE",
        total_amount: "100",
        transaction_uuid: "missing-intent",
        product_code: "EPAYTEST",
        signed_field_names: "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names",
      };
      const signature = (
        configuredPaymentService as any
      ).calculateWebhookSignature("ESEWA", webhookData);

      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ id: "log-processing-failure" }] })
        .mockRejectedValueOnce(new Error("Payment intent lookup failed"))
        .mockResolvedValueOnce({ rows: [] });

      const result = await configuredPaymentService.processWebhook(
        "ESEWA",
        webhookData,
        { "x-esewa-signature": signature },
      );

      expect(result).toEqual({
        success: false,
        message: "Payment intent lookup failed",
      });
      expect(query).toHaveBeenNthCalledWith(
        4,
        expect.stringContaining("WHERE id = $2"),
        ["Payment intent lookup failed", "log-processing-failure"],
      );
      delete process.env.ESEWA_SECRET_KEY;
    });
  });

  describe("verifyPaymentStatus", () => {
    it("should verify payment status with provider", async () => {
      const mockIntent = {
        id: "intent-uuid",
        provider: "ESEWA",
        status: "CREATED",
      };

      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [mockIntent] })
        .mockResolvedValueOnce({ rows: [mockIntent] }); // Read persisted status
      const clientQuery = jest.fn(async (sql: string) =>
        sql.includes("SELECT * FROM payment_intents")
          ? { rows: [mockIntent] }
          : { rows: [] });
      (getPool as jest.Mock).mockReturnValue({
        connect: async () => ({ query: clientQuery, release: jest.fn() }),
      });

      const result = await paymentService.verifyPaymentStatus("intent-uuid");

      expect(result).toBeDefined();
      expect(result.provider).toBe("ESEWA");
      expect(clientQuery).toHaveBeenCalledWith("COMMIT");
    });

    it("should throw error if intent not found", async () => {
      (query as jest.Mock).mockResolvedValue({ rows: [] });

      await expect(
        paymentService.verifyPaymentStatus("nonexistent"),
      ).rejects.toThrow("Payment intent not found");
    });
  });

  describe("refundPayment", () => {
    it("fails closed when an electronic refund contract is unavailable", async () => {
      const mockIntent = {
        id: "intent-uuid",
        provider: "ESEWA",
        status: "COMPLETED",
        amount_npr: 1000,
      };

      (query as jest.Mock).mockResolvedValueOnce({ rows: [mockIntent] });

      await expect(
        paymentService.refundPayment("intent-uuid", 500, "Customer request"),
      ).rejects.toThrow("refund is unavailable");
    });

    it("should throw error if payment not completed", async () => {
      const mockIntent = {
        id: "intent-uuid",
        provider: "ESEWA",
        status: "PENDING",
      };

      (query as jest.Mock).mockResolvedValue({ rows: [mockIntent] });

      await expect(
        paymentService.refundPayment("intent-uuid", 500, "Customer request"),
      ).rejects.toThrow("Payment must be completed before refund");
    });

    it("should reject a refund larger than the completed payment", async () => {
      const mockIntent = {
        id: "intent-uuid",
        provider: "ESEWA",
        status: "COMPLETED",
        amount_npr: 1000,
      };

      (query as jest.Mock).mockResolvedValueOnce({ rows: [mockIntent] });

      await expect(
        paymentService.refundPayment(
          "intent-uuid",
          1000.01,
          "Customer request",
        ),
      ).rejects.toThrow("Refund amount exceeds completed payment");
    });

    it("should return existing refund on idempotency key match", async () => {
      const mockIntent = {
        id: "intent-uuid",
        provider: "ESEWA",
        status: "COMPLETED",
      };

      const mockRefund = {
        refund_number: "REF-EXISTING",
      };

      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [mockIntent] })
        .mockResolvedValueOnce({ rows: [mockRefund] });

      const result = await paymentService.refundPayment(
        "intent-uuid",
        500,
        "Customer request",
        "key-123",
      );

      expect(result).toBe("REF-EXISTING");
    });
  });

  describe("reconcilePayments", () => {
    it("records a local reconciliation as pending provider evidence", async () => {
      const storesyncData = {
        transaction_count: 10,
        total_amount: 10000,
        successful_count: 9,
        successful_amount: 9000,
        failed_count: 1,
        failed_amount: 1000,
        refunded_count: 0,
        refunded_amount: 0,
      };

      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [storesyncData] })
        .mockResolvedValueOnce({
          rows: [
            { provider: "ESEWA", reconciliation_date: new Date("2024-01-15"), reconciliation_status: "PENDING_PROVIDER" },
          ],
        });

      const result = await paymentService.reconcilePayments(
        new Date("2024-01-15"),
        "ESEWA",
      );

      expect(result.provider).toBe("ESEWA");
      expect(result.reconciliation_date).toEqual(new Date("2024-01-15"));
      expect(result.reconciliation_status).toBe("PENDING_PROVIDER");
      expect((query as jest.Mock).mock.calls[1][1].slice(-5)).toEqual([null, null, null, null, "PENDING_PROVIDER"]);
    });

    it("does not manufacture a discrepancy or match from a missing report", async () => {
      const storesyncData = {
        transaction_count: 10,
        total_amount: 10000,
        successful_count: 9,
        successful_amount: 9000,
        failed_count: 1,
        failed_amount: 1000,
        refunded_count: 0,
        refunded_amount: 0,
      };

      (query as jest.Mock)
        .mockResolvedValueOnce({ rows: [storesyncData] })
        .mockResolvedValueOnce({
          rows: [
            {
              provider: "ESEWA",
              count_discrepancy: null,
              amount_discrepancy_npr: null,
              reconciliation_status: "PENDING_PROVIDER",
            },
          ],
        });

      const result = await paymentService.reconcilePayments(
        new Date("2024-01-15"),
        "ESEWA",
      );

      expect(result.count_discrepancy).toBeNull();
      expect(result.amount_discrepancy_npr).toBeNull();
      expect(result.reconciliation_status).toBe("PENDING_PROVIDER");
    });
  });

  describe("Signature Calculation", () => {
    it("should calculate consistent payment signature", async () => {
      const signature1 = (paymentService as any).calculatePaymentSignature(
        "PAY-001",
        1000,
        "ESEWA",
      );
      const signature2 = (paymentService as any).calculatePaymentSignature(
        "PAY-001",
        1000,
        "ESEWA",
      );

      expect(signature1).toBe(signature2);
    });

    it("should calculate different signatures for different data", async () => {
      const signature1 = (paymentService as any).calculatePaymentSignature(
        "PAY-001",
        1000,
        "ESEWA",
      );
      const signature2 = (paymentService as any).calculatePaymentSignature(
        "PAY-002",
        1000,
        "ESEWA",
      );

      expect(signature1).not.toBe(signature2);
    });
  });

  describe("Webhook ID Extraction", () => {
    it("should extract eSewa webhook ID", async () => {
      const data = { transactionId: "tx-123" };
      const webhookId = (paymentService as any).extractWebhookId("ESEWA", data);

      expect(webhookId).toBe("tx-123");
    });

    it("should extract Khalti webhook ID", async () => {
      const data = { idx: "idx-456" };
      const webhookId = (paymentService as any).extractWebhookId(
        "KHALTI",
        data,
      );

      expect(webhookId).toBe("idx-456");
    });
  });

  describe("Event Type Extraction", () => {
    it("should extract eSewa event type", async () => {
      const data = { event: "PAYMENT_SUCCESS" };
      const eventType = (paymentService as any).extractEventType("ESEWA", data);

      expect(eventType).toBe("PAYMENT_SUCCESS");
    });

    it("should extract Khalti event type", async () => {
      const data = { event: "PAYMENT_COMPLETED" };
      const eventType = (paymentService as any).extractEventType(
        "KHALTI",
        data,
      );

      expect(eventType).toBe("PAYMENT_COMPLETED");
    });

    it("should return default event type if not provided", async () => {
      const data = {};
      const eventType = (paymentService as any).extractEventType("ESEWA", data);

      expect(eventType).toBe("PAYMENT_STATUS");
    });
  });

  describe("Provider request contracts", () => {
    it("does not trust an eSewa status response with a different order", async () => {
      process.env.ESEWA_MERCHANT_CODE = "EPAYTEST";
      process.env.ESEWA_SECRET_KEY = "test-secret";
      const configuredService = new PaymentService();
      const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({ product_code: "EPAYTEST", transaction_uuid: "other-order",
          total_amount: 100, status: "COMPLETE", ref_id: "REF-1" }),
      } as Response);
      await expect((configuredService as any).verifyEsewaStatus({
        intent_number: "PAY-1", amount_npr: "100.00", status: "PENDING",
      })).rejects.toThrow("transaction mismatch");
      fetchMock.mockRestore();
      delete process.env.ESEWA_MERCHANT_CODE;
      delete process.env.ESEWA_SECRET_KEY;
    });

    it("does not trust a Khalti lookup without its transaction ID", async () => {
      process.env.KHALTI_SECRET_KEY = "test-secret";
      const configuredService = new PaymentService();
      const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({ pidx: "PIDX-1", total_amount: 10000, status: "Completed" }),
      } as Response);
      await expect((configuredService as any).verifyKhaltiStatus({
        amount_npr: "100.00", provider_metadata: { pidx: "PIDX-1" }, status: "PENDING",
      })).rejects.toThrow("transaction ID");
      fetchMock.mockRestore();
      delete process.env.KHALTI_SECRET_KEY;
    });

    it("creates the documented eSewa HMAC/base64 signature", () => {
      process.env.ESEWA_MERCHANT_CODE = "EPAYTEST";
      process.env.ESEWA_SECRET_KEY = "8gBm/:&EnhH.1/q";
      process.env.APP_URL = "https://merchant.example";
      const configuredService = new PaymentService();

      const form = new URLSearchParams(
        (configuredService as any).signEsewaData("241028", 110),
      );

      expect(form.get("signed_field_names")).toBe(
        "total_amount,transaction_uuid,product_code",
      );
      expect(form.get("signature")).toBe(
        "i94zsd3oXF6ZsSr/kGqT4sSzYQzjj1W/waxjWyRwaME=",
      );

      delete process.env.ESEWA_MERCHANT_CODE;
      delete process.env.ESEWA_SECRET_KEY;
      delete process.env.APP_URL;
    });

    it("calls Khalti initiation with server-side credentials and paisa amount", async () => {
      process.env.KHALTI_SECRET_KEY = "secret";
      process.env.KHALTI_PUBLIC_KEY = "public";
      process.env.APP_URL = "https://merchant.example";
      const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({
          payment_url: "https://test-pay.khalti.com/?pidx=pidx-1",
          pidx: "pidx-1",
        }),
      } as Response);
      const configuredService = new PaymentService();

      const result = await (configuredService as any).initiateKhaltiPayment(
        "PAY-1",
        1000,
        { orderName: "Test order" },
      );

      expect(result.paymentUrl).toBe("https://test-pay.khalti.com/?pidx=pidx-1");
      expect(result.metadata.pidx).toBe("pidx-1");
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/epayment/initiate/"),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: "Key secret" }),
          body: expect.stringContaining('"amount":100000'),
        }),
      );

      fetchMock.mockRestore();
      delete process.env.KHALTI_SECRET_KEY;
      delete process.env.KHALTI_PUBLIC_KEY;
      delete process.env.APP_URL;
    });
  });
});
