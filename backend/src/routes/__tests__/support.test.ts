import { createHash, randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { customerSupportRoutes, staffSupportRoutes } from "../support.js";

jest.mock("../../middleware/customerAuthentication.js", () => ({
  authenticateCustomer: async (request: any, reply: any) => {
    const id = request.headers["x-test-customer-id"];
    if (!id) return reply.status(401).send({ error: "Customer login required" });
    request.customerId = id;
  },
  customerId: (request: any) => request.customerId,
}));

const storeA = randomUUID();
const storeB = randomUUID();
const customerA = randomUUID();
const customerB = randomUUID();
const orderA = randomUUID();
const staffId = randomUUID();
const phoneA = `98${String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0")}`;
const phoneB = `97${String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0")}`;

describe("scoped customer support", () => {
  const customerApp = Fastify();
  const staffApp = Fastify();

  beforeAll(async () => {
    await query("INSERT INTO stores (id,name_en,address_en,phone,status) VALUES ($1,'Support A','Address A','9800000001','PUBLISHED'),($2,'Support B','Address B','9800000002','PUBLISHED')", [storeA, storeB]);
    await query(
      `INSERT INTO customers (id,phone_normalized,phone_hash,home_store_id,preferred_name)
       VALUES ($1,$2,$3,$4,'Customer A'),($5,$6,$7,$8,'Customer B')`,
      [customerA, phoneA, createHash("sha256").update(phoneA).digest("hex"), storeA,
        customerB, phoneB, createHash("sha256").update(phoneB).digest("hex"), storeB],
    );
    await query(
      "INSERT INTO web_orders (id,order_number,customer_id,store_id,subtotal,total_amount) VALUES ($1,$2,$3,$4,100,100)",
      [orderA, `SUP-ORDER-${orderA}`, customerA, storeA],
    );
    customerApp.setErrorHandler(errorHandler);
    await customerApp.register(customerSupportRoutes);
    await customerApp.ready();
    staffApp.setErrorHandler(errorHandler);
    staffApp.addHook("preHandler", async (request) => {
      (request as typeof request & { user: unknown }).user = {
        id: staffId, roleKey: "store_manager", scopeType: "STORE",
        scopeStoreIds: [String(request.headers["x-test-store-id"] || storeA)],
      };
    });
    await staffApp.register(staffSupportRoutes);
    await staffApp.ready();
  });

  afterAll(async () => {
    await customerApp.close();
    await staffApp.close();
    await query("DELETE FROM support_tickets WHERE customer_id IN ($1,$2)", [customerA, customerB]);
    await query("DELETE FROM web_orders WHERE id=$1", [orderA]);
    await query("DELETE FROM customers WHERE id IN ($1,$2)", [customerA, customerB]);
    await query("DELETE FROM stores WHERE id IN ($1,$2)", [storeA, storeB]);
  });

  it("derives ticket ownership from the session and verifies linked orders", async () => {
    const payload = {
      subject: "Return for damaged item", description: "The item arrived damaged and I need a staff review.",
      category: "RETURN", order_id: orderA,
    };
    const unauthenticated = await customerApp.inject({ method: "POST", url: "/customer/support/tickets", payload });
    expect(unauthenticated.statusCode).toBe(401);
    const injected = await customerApp.inject({
      method: "POST", url: "/customer/support/tickets", headers: { "x-test-customer-id": customerA },
      payload: { ...payload, customer_id: customerB },
    });
    expect(injected.statusCode).toBe(400);
    const foreignOrder = await customerApp.inject({
      method: "POST", url: "/customer/support/tickets", headers: { "x-test-customer-id": customerB }, payload,
    });
    expect(foreignOrder.statusCode).toBe(404);
    const created = await customerApp.inject({
      method: "POST", url: "/customer/support/tickets", headers: { "x-test-customer-id": customerA }, payload,
    });
    expect(created.statusCode).toBe(201);
    const ticket = created.json() as { id: string; ticket_id: string };
    expect(ticket.ticket_id).toMatch(/^SUP-/);

    const ownList = await customerApp.inject({ method: "GET", url: "/customer/support/tickets", headers: { "x-test-customer-id": customerA } });
    const otherList = await customerApp.inject({ method: "GET", url: "/customer/support/tickets", headers: { "x-test-customer-id": customerB } });
    expect(ownList.json()).toEqual(expect.arrayContaining([expect.objectContaining({ id: ticket.id })]));
    expect(otherList.json()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: ticket.id })]));
    const otherDetail = await customerApp.inject({ method: "GET", url: `/customer/support/tickets/${ticket.id}`, headers: { "x-test-customer-id": customerB } });
    const otherReply = await customerApp.inject({ method: "POST", url: `/customer/support/tickets/${ticket.id}/messages`, headers: { "x-test-customer-id": customerB }, payload: { message: "Unauthorized reply" } });
    expect(otherDetail.statusCode).toBe(404);
    expect(otherReply.statusCode).toBe(404);

    const customerReply = await customerApp.inject({ method: "POST", url: `/customer/support/tickets/${ticket.id}/messages`, headers: { "x-test-customer-id": customerA }, payload: { message: "Please check the damaged item." } });
    expect(customerReply.statusCode).toBe(201);
    const hiddenId = randomUUID();
    await query(
      "INSERT INTO ticket_messages (message_id,ticket_id,sender_type,sender_id,message,is_internal) VALUES ($1,$2,'STAFF',$3,'Internal review only',TRUE)",
      [`MSG-${hiddenId}`, ticket.id, staffId],
    );
    const ownDetail = await customerApp.inject({ method: "GET", url: `/customer/support/tickets/${ticket.id}`, headers: { "x-test-customer-id": customerA } });
    expect(ownDetail.json().messages).toEqual(expect.arrayContaining([expect.objectContaining({ message: "Please check the damaged item." })]));
    expect(ownDetail.json().messages).not.toEqual(expect.arrayContaining([expect.objectContaining({ message: "Internal review only" })]));
  });

  it("lets authorized store staff handle only their store tickets", async () => {
    const existing = await query("SELECT id FROM support_tickets WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 1", [customerA]);
    const id = String(existing.rows[0].id);
    const outside = await staffApp.inject({ method: "GET", url: "/admin/support", headers: { "x-test-store-id": storeB } });
    expect(outside.json().items).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    const outsideDetail = await staffApp.inject({ method: "GET", url: `/admin/support/${id}`, headers: { "x-test-store-id": storeB } });
    const outsideReply = await staffApp.inject({ method: "POST", url: `/admin/support/${id}/messages`, headers: { "x-test-store-id": storeB }, payload: { message: "Outside scope" } });
    const outsideStatus = await staffApp.inject({ method: "PATCH", url: `/admin/support/${id}/status`, headers: { "x-test-store-id": storeB }, payload: { status: "CLOSED" } });
    expect([outsideDetail.statusCode, outsideReply.statusCode, outsideStatus.statusCode]).toEqual([404, 404, 404]);
    const inside = await staffApp.inject({ method: "GET", url: "/admin/support", headers: { "x-test-store-id": storeA } });
    expect(inside.json().items).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    const reply = await staffApp.inject({ method: "POST", url: `/admin/support/${id}/messages`, headers: { "x-test-store-id": storeA }, payload: { message: "We are reviewing your request." } });
    expect(reply.statusCode).toBe(201);
    const updated = await staffApp.inject({ method: "PATCH", url: `/admin/support/${id}/status`, headers: { "x-test-store-id": storeA }, payload: { status: "IN_PROGRESS" } });
    expect(updated.statusCode).toBe(200);
    const customerView = await customerApp.inject({ method: "GET", url: `/customer/support/tickets/${id}`, headers: { "x-test-customer-id": customerA } });
    expect(customerView.json()).toMatchObject({ status: "IN_PROGRESS" });
    expect(customerView.json().messages).toEqual(expect.arrayContaining([expect.objectContaining({ message: "We are reviewing your request." })]));
    const closed = await staffApp.inject({ method: "PATCH", url: `/admin/support/${id}/status`, headers: { "x-test-store-id": storeA }, payload: { status: "CLOSED" } });
    expect(closed.statusCode).toBe(200);
    const blockedCustomerReply = await customerApp.inject({ method: "POST", url: `/customer/support/tickets/${id}/messages`, headers: { "x-test-customer-id": customerA }, payload: { message: "Is anyone there?" } });
    expect(blockedCustomerReply.statusCode).toBe(404);
    const reopened = await staffApp.inject({ method: "PATCH", url: `/admin/support/${id}/status`, headers: { "x-test-store-id": storeA }, payload: { status: "OPEN" } });
    expect(reopened.statusCode).toBe(200);
    const timestamps = await query("SELECT closed_at,resolved_at FROM support_tickets WHERE id=$1", [id]);
    expect(timestamps.rows[0]).toMatchObject({ closed_at: null, resolved_at: null });
  });
});
