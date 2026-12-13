import { FastifyInstance } from "fastify";
import { z } from "zod";
import { query } from "../database/connection.js";
import {
  authenticateCustomer,
  customerId,
} from "../middleware/customerAuthentication.js";

const productIdSchema = z.object({ productId: z.string().uuid() });
const saveSchema = z.object({ product_id: z.string().uuid() }).strict();

export async function customerFavoriteRoutes(fastify: FastifyInstance) {
  fastify.addHook("onRequest", authenticateCustomer);

  fastify.get("/customer/favorites", async (request) => {
    const saved = await query(
      `SELECT f.product_id, f.created_at,
              CASE WHEN p.status = 'PUBLISHED'
                     AND (p.scheduled_for IS NULL OR p.scheduled_for <= NOW())
                     AND (p.expires_at IS NULL OR p.expires_at > NOW())
                   THEN p.name_en ELSE NULL END AS name
         FROM customer_favorite_products f
         LEFT JOIN products p ON p.id = f.product_id
        WHERE f.customer_id = $1
        ORDER BY f.created_at DESC, f.product_id`,
      [customerId(request)],
    );
    return saved.rows;
  });

  fastify.post("/customer/favorites", async (request, reply) => {
    const { product_id } = saveSchema.parse(request.body);
    const published = await query(
      `SELECT 1 FROM products
        WHERE id = $1 AND status = 'PUBLISHED'
          AND (scheduled_for IS NULL OR scheduled_for <= NOW())
          AND (expires_at IS NULL OR expires_at > NOW())`,
      [product_id],
    );
    if (!published.rowCount)
      return reply.status(404).send({ error: "Published product not found" });
    await query(
      `INSERT INTO customer_favorite_products (customer_id, product_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [customerId(request), product_id],
    );
    return { product_id, saved: true };
  });

  fastify.delete("/customer/favorites/:productId", async (request) => {
    const { productId } = productIdSchema.parse(request.params);
    await query(
      "DELETE FROM customer_favorite_products WHERE customer_id = $1 AND product_id = $2",
      [customerId(request), productId],
    );
    return { product_id: productId, saved: false };
  });
}
