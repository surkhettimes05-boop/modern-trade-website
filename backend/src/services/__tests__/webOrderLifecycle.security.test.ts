import { getPool } from "../../database/connection.js";
import { WebOrderService } from "../webOrderService.js";

jest.mock("../../database/connection.js", () => ({
  getPool: jest.fn(),
  query: jest.fn(),
}));

describe("web order lifecycle integrity", () => {
  const release = jest.fn();
  const clientQuery = jest.fn();

  beforeEach(() => {
    release.mockReset();
    clientQuery.mockReset();
    (getPool as jest.Mock).mockReturnValue({
      connect: jest.fn().mockResolvedValue({ query: clientQuery, release }),
    });
  });

  it("cancels atomically, releases reservations, and records the actor", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return {
          rows: [
            {
              id: "order-1",
              status: "CONFIRMED",
              payment_status: "PENDING",
              cart_id: "cart-1",
            },
          ],
        };
      }
      if (sql.includes("UPDATE web_orders")) {
        return { rows: [{ id: "order-1", status: "CANCELLED" }] };
      }
      return { rows: [], rowCount: 1 };
    });

    const result = await new WebOrderService().cancelWebOrder(
      "order-1",
      "staff-1",
      "Customer request",
    );

    expect(result.status).toBe("CANCELLED");
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes("UPDATE stock_reservations"),
      ),
    ).toBe(true);
    const eventCall = clientQuery.mock.calls.find(([sql]) =>
      String(sql).includes("INSERT INTO order_events"),
    );
    expect(eventCall?.[1]).toContain("staff-1");
    expect(clientQuery).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalled();
  });

  it("extends active reservations when an order is accepted", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return {
          rows: [
            {
              id: "order-1",
              status: "RECEIVED",
              payment_status: "PENDING",
              payment_method: "COD",
              delivery_type: "DELIVERY",
              total_amount: "120.00",
              cart_id: "cart-1",
              store_id: "store-1",
            },
          ],
        };
      }
      if (sql.includes("UPDATE web_orders")) {
        return {
          rows: [
            {
              id: "order-1",
              status: "CONFIRMED",
              payment_status: "PENDING",
            },
          ],
        };
      }
      return { rows: [], rowCount: 1 };
    });

    const result = await new WebOrderService().updateWebOrderStatus(
      "order-1",
      "CONFIRMED",
      "staff-1",
    );

    expect(result.status).toBe("CONFIRMED");
    expect(result.payment_status).toBe("PENDING");
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes("GREATEST(expires_at"),
      ),
    ).toBe(true);
    expect(clientQuery).toHaveBeenCalledWith("COMMIT");
  });

  it("requires COD cash receipt before transitioning to delivered", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return {
          rows: [
            {
              id: "order-1",
              status: "OUT_FOR_DELIVERY",
              payment_status: "PENDING",
              payment_method: "COD",
              delivery_type: "DELIVERY",
            },
          ],
        };
      }
      return { rows: [] };
    });

    await expect(
      new WebOrderService().updateWebOrderStatus(
        "order-1",
        "DELIVERED",
        "staff-1",
      ),
    ).rejects.toThrow("COD cash receipt and counted amount must be confirmed before completion");
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(release).toHaveBeenCalled();
  });

  it("rejects a COD amount that differs from the order total", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return { rows: [{ id: "order-1", status: "OUT_FOR_DELIVERY", payment_method: "COD", delivery_type: "DELIVERY", total_amount: "120.00" }] };
      }
      return { rows: [] };
    });
    await expect(new WebOrderService().updateWebOrderStatus(
      "order-1", "DELIVERED", "staff-1", undefined, true, 100,
    )).rejects.toThrow("COD amount collected must match the order total");
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
  });

  it("completes a pickup from READY with counted COD cash and no delivery assignment", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return { rows: [{ id: "order-1", status: "READY", payment_status: "PENDING", payment_method: "COD", delivery_type: "PICKUP", total_amount: "120.00", store_id: "store-1" }] };
      }
      if (sql.includes("FROM web_order_items")) return { rows: [{ product_id: "product-1", quantity: 1 }] };
      if (sql.includes("FROM batch_inventory")) return { rows: [{ id: "batch-1", quantity: 2, unit_cost: "50" }] };
      if (sql.includes("UPDATE web_orders")) return { rows: [{ id: "order-1", status: "DELIVERED", payment_status: "PAID" }] };
      return { rows: [], rowCount: 0 };
    });
    const result = await new WebOrderService().updateWebOrderStatus(
      "order-1", "DELIVERED", "staff-1", undefined, true, 120,
    );
    expect(result.status).toBe("DELIVERED");
    const cashInsert = clientQuery.mock.calls.find(([sql]) => String(sql).includes("INSERT INTO cod_cash_collections"));
    expect(cashInsert?.[1][4]).toBe(120);
    expect(String(cashInsert?.[1][7])).toContain("web_order_pickup");
    expect(clientQuery.mock.calls.some(([sql]) => String(sql).includes("Delivery assignment is required"))).toBe(false);
    expect(clientQuery).toHaveBeenCalledWith("COMMIT");
  });

  it.each([
    ["READY", "DELIVERY", "DELIVERED", "Delivery orders must be dispatched before completion"],
    ["READY", "PICKUP", "OUT_FOR_DELIVERY", "Pickup orders cannot be dispatched for delivery"],
  ])("rejects an invalid %s %s fulfillment path", async (currentStatus, deliveryType, nextStatus, expectedError) => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return { rows: [{ id: "order-1", status: currentStatus, delivery_type: deliveryType, payment_method: "COD", total_amount: "120.00" }] };
      }
      return { rows: [] };
    });
    await expect(new WebOrderService().updateWebOrderStatus("order-1", nextStatus, "staff-1"))
      .rejects.toThrow(expectedError);
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
  });

  it("deducts batch inventory and consumes reservations on delivery", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return {
          rows: [
            {
              id: "order-1",
              status: "OUT_FOR_DELIVERY",
              payment_status: "PENDING",
              delivery_type: "DELIVERY",
              cart_id: "cart-1",
              store_id: "store-1",
            },
          ],
        };
      }
      if (sql.includes("FROM web_order_items")) {
        return { rows: [{ product_id: "product-1", quantity: 2 }] };
      }
      if (sql.includes("FROM order_fulfillment")) {
        return { rows: [{ id: "fulfillment-1", status: "IN_PROGRESS" }] };
      }
      if (sql.includes("FROM batch_inventory")) {
        return { rows: [{ id: "batch-1", quantity: 5 }] };
      }
      if (sql.includes("UPDATE web_orders")) {
        return { rows: [{ id: "order-1", status: "DELIVERED" }] };
      }
      return { rows: [], rowCount: 1 };
    });

    const result = await new WebOrderService().updateWebOrderStatus(
      "order-1",
      "DELIVERED",
      "staff-1",
    );

    expect(result.status).toBe("DELIVERED");
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes("SET quantity = quantity - $1"),
      ),
    ).toBe(true);
    expect(
      clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes("SET status = 'CONSUMED'"),
      ),
    ).toBe(true);
    expect(clientQuery).toHaveBeenCalledWith("COMMIT");
  });

  it("rejects an invalid status transition and rolls back", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return { rows: [{ id: "order-1", status: "RECEIVED" }] };
      }
      return { rows: [] };
    });

    await expect(
      new WebOrderService().updateWebOrderStatus(
        "order-1",
        "DELIVERED",
        "staff-1",
      ),
    ).rejects.toThrow("Invalid transition");
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(release).toHaveBeenCalled();
  });

  it("rejects invalid payment-state jumps", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return {
          rows: [
            { id: "order-1", status: "CONFIRMED", payment_status: "PENDING" },
          ],
        };
      }
      return { rows: [] };
    });

    await expect(
      new WebOrderService().updatePaymentStatus(
        "order-1",
        "REFUNDED",
        "staff-1",
      ),
    ).rejects.toThrow("Invalid payment transition");
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
  });

  it("keeps deferred COD returns and refunds fail-closed", async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT * FROM web_orders")) {
        return {
          rows: [
            { id: "order-1", status: "DELIVERED", payment_status: "PAID" },
          ],
        };
      }
      return { rows: [] };
    });

    const service = new WebOrderService();
    await expect(
      service.updateWebOrderStatus("order-1", "RETURN_REQUESTED", "staff-1"),
    ).rejects.toThrow("Invalid transition");
    await expect(
      service.updatePaymentStatus("order-1", "REFUNDED", "staff-1"),
    ).rejects.toThrow("Invalid payment transition");
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
  });
});
