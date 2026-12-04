import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { query } from "../database/connection.js";
import { authenticateCustomer, customerId } from "../middleware/customerAuthentication.js";

const ticketInput = z.object({
  subject: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(2000),
  category: z.enum(["ORDER", "PAYMENT", "DELIVERY", "PRODUCT", "RETURN", "GENERAL"]),
  order_id: z.string().uuid().optional(),
}).strict();
const messageInput = z.object({ message: z.string().trim().min(1).max(2000) }).strict();
const ticketParam = z.object({ id: z.string().uuid() });

export async function customerSupportRoutes(fastify: FastifyInstance) {
  fastify.addHook("onRequest", authenticateCustomer);

  fastify.post("/customer/support/tickets", async (request, reply) => {
    const input = ticketInput.parse(request.body);
    const owner = customerId(request);
    if (input.order_id) {
      const order = await query("SELECT 1 FROM web_orders WHERE id=$1 AND customer_id=$2", [input.order_id, owner]);
      if (!order.rowCount) return reply.status(404).send({ error: "Order not found" });
    }
    const result = await query(
      `INSERT INTO support_tickets (ticket_id, customer_id, subject, description, category, priority, status, order_id, created_by)
       VALUES ($1,$2,$3,$4,$5,'NORMAL','OPEN',$6,'CUSTOMER')
       RETURNING id, ticket_id, subject, description, category, status, order_id, created_at, updated_at`,
      [`SUP-${randomUUID().toUpperCase()}`, owner, input.subject, input.description, input.category, input.order_id || null],
    );
    return reply.status(201).send(result.rows[0]);
  });

  fastify.get("/customer/support/tickets", async (request) => {
    const { limit, offset } = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(100_000).default(0),
    }).strict().parse(request.query);
    const result = await query(
      `SELECT id, ticket_id, subject, category, status, order_id, created_at, updated_at
         FROM support_tickets WHERE customer_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [customerId(request), limit, offset],
    );
    return result.rows;
  });

  fastify.get("/customer/support/tickets/:id", async (request, reply) => {
    const { id } = ticketParam.parse(request.params);
    const ticket = await query(
      `SELECT id, ticket_id, subject, description, category, status, order_id, created_at, updated_at
         FROM support_tickets WHERE id=$1 AND customer_id=$2`,
      [id, customerId(request)],
    );
    if (!ticket.rowCount) return reply.status(404).send({ error: "Support ticket not found" });
    const messages = await query(
      `SELECT id, sender_type, message, created_at FROM ticket_messages
        WHERE ticket_id=$1 AND is_internal=FALSE ORDER BY created_at, id`,
      [id],
    );
    return { ...ticket.rows[0], messages: messages.rows };
  });

  fastify.post("/customer/support/tickets/:id/messages", async (request, reply) => {
    const { id } = ticketParam.parse(request.params);
    const { message } = messageInput.parse(request.body);
    const result = await query(
      `INSERT INTO ticket_messages (message_id, ticket_id, sender_type, sender_id, message)
       SELECT $3, st.id, 'CUSTOMER', $2::text, $4 FROM support_tickets st
        WHERE st.id=$1 AND st.customer_id=$2::uuid AND st.status <> 'CLOSED'
       RETURNING id, sender_type, message, created_at`,
      [id, customerId(request), `MSG-${randomUUID().toUpperCase()}`, message],
    );
    if (!result.rowCount) return reply.status(404).send({ error: "Open support ticket not found" });
    return reply.status(201).send(result.rows[0]);
  });
}

type StaffActor = {
  id: string; roleKey?: string; capabilities?: string[]; scopeType?: string;
  scopeOrganizationId?: string; scopeStoreIds?: string[]; storeId?: string;
};
async function allowedStores(request: FastifyRequest): Promise<string[] | null> {
  const actor = request.user as StaffActor;
  if (actor.scopeType === "GLOBAL" || actor.roleKey === "platform_admin" || actor.capabilities?.includes("system.manage")) return null;
  if (actor.scopeType === "ORGANIZATION" && actor.scopeOrganizationId) {
    const stores = await query("SELECT id::text FROM stores WHERE organization_id=$1", [actor.scopeOrganizationId]);
    return stores.rows.map((row) => String(row.id));
  }
  return actor.scopeStoreIds?.length ? actor.scopeStoreIds : actor.storeId ? [actor.storeId] : [];
}
const scopeJoin = `FROM support_tickets st
 LEFT JOIN web_orders wo ON wo.id=st.order_id
 LEFT JOIN customers c ON c.id=st.customer_id
 WHERE ($1::uuid[] IS NULL OR COALESCE(wo.store_id,c.home_store_id)=ANY($1::uuid[]))`;

export async function staffSupportRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/support", async (request) => {
    const input = z.object({
      search: z.string().trim().max(100).optional(), store_id: z.string().uuid().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(25),
      offset: z.coerce.number().int().min(0).max(100_000).default(0),
    }).strict().parse(request.query);
    const result = await query(
      `SELECT st.id,st.ticket_id,st.subject,st.category,st.status,st.order_id,st.created_at,st.updated_at,
              c.preferred_name AS customer_name,COALESCE(wo.store_id,c.home_store_id) AS store_id,
              COUNT(*) OVER()::int AS total_count
         ${scopeJoin}
          AND ($2::uuid IS NULL OR COALESCE(wo.store_id,c.home_store_id)=$2)
          AND ($3::text IS NULL OR st.ticket_id ILIKE '%'||$3||'%' OR st.subject ILIKE '%'||$3||'%')
        ORDER BY st.created_at DESC LIMIT $4 OFFSET $5`,
      [await allowedStores(request), input.store_id || null, input.search || null, input.limit, input.offset],
    );
    return { items: result.rows.map(({ total_count: _total, ...row }) => row), total: Number(result.rows[0]?.total_count || 0) };
  });

  fastify.get("/admin/support/:id", async (request, reply) => {
    const { id } = ticketParam.parse(request.params);
    const result = await query(
      `SELECT st.id,st.ticket_id,st.subject,st.description,st.category,st.status,st.order_id,
              st.created_at,st.updated_at,c.preferred_name AS customer_name,
              COALESCE(wo.store_id,c.home_store_id) AS store_id
         ${scopeJoin} AND st.id=$2`,
      [await allowedStores(request), id],
    );
    if (!result.rowCount) return reply.status(404).send({ error: "Support ticket not found" });
    return result.rows[0];
  });

  fastify.get("/admin/support/:id/messages", async (request, reply) => {
    const { id } = ticketParam.parse(request.params);
    const permitted = await query(`SELECT st.id ${scopeJoin} AND st.id=$2`, [await allowedStores(request), id]);
    if (!permitted.rowCount) return reply.status(404).send({ error: "Support ticket not found" });
    const result = await query(
      `SELECT id,sender_type,message,is_internal,created_at FROM ticket_messages
        WHERE ticket_id=$1 ORDER BY created_at,id`, [id],
    );
    return result.rows;
  });

  fastify.post("/admin/support/:id/messages", async (request, reply) => {
    const { id } = ticketParam.parse(request.params);
    const { message } = messageInput.parse(request.body);
    const result = await query(
      `INSERT INTO ticket_messages (message_id,ticket_id,sender_type,sender_id,message)
       SELECT $3,st.id,'STAFF',$4,$5 ${scopeJoin} AND st.id=$2 AND st.status <> 'CLOSED'
       RETURNING id,sender_type,message,created_at`,
      [await allowedStores(request), id, `MSG-${randomUUID().toUpperCase()}`, (request.user as StaffActor).id, message],
    );
    if (!result.rowCount) return reply.status(404).send({ error: "Open support ticket not found" });
    return reply.status(201).send(result.rows[0]);
  });

  fastify.patch("/admin/support/:id/status", async (request, reply) => {
    const { id } = ticketParam.parse(request.params);
    const { status } = z.object({ status: z.enum(["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"]) }).strict().parse(request.body);
    const result = await query(
      `UPDATE support_tickets st SET status=$3::text,
              resolved_at=CASE WHEN $3::text='RESOLVED' THEN NOW() ELSE NULL END,
              closed_at=CASE WHEN $3::text='CLOSED' THEN NOW() ELSE NULL END
        WHERE st.id=$2 AND EXISTS (
          SELECT 1 FROM support_tickets scoped
          LEFT JOIN web_orders wo ON wo.id=scoped.order_id
          LEFT JOIN customers c ON c.id=scoped.customer_id
          WHERE scoped.id=st.id
            AND ($1::uuid[] IS NULL OR COALESCE(wo.store_id,c.home_store_id)=ANY($1::uuid[]))
        )
       RETURNING id,status,updated_at`,
      [await allowedStores(request), id, status],
    );
    if (!result.rowCount) return reply.status(404).send({ error: "Support ticket not found" });
    return result.rows[0];
  });
}
