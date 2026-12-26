import { realCustomerOrdersEnabled } from "../config/releaseFeatures.js";
import { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  authenticateCustomer,
  customerId,
} from "../middleware/customerAuthentication.js";
import { AddressService } from "../services/addressService.js";
import { DeliveryZoneService } from "../services/deliveryZoneService.js";

const customerAddresses = new AddressService();
const deliveryZones = new DeliveryZoneService();

function publicProductRow(row: Record<string, unknown>): Record<string, unknown> {
  const description = String(row.description || "").trim();
  if (!/^(?:test catalog\s*\/\s*stock import|test catalog|stock import)$/i.test(description)) return row;
  return { ...row, description: "Detailed product information is being verified by PASALHO." };
}

async function resolveCustomerProductStore(
  request: any,
  reply: any,
  input: {
    address_id?: string;
    store_id?: string;
  },
): Promise<string | null | undefined> {
  if (!input.address_id) {
    if (input.store_id) {
      reply
        .status(400)
        .send({
          error: "A saved address is required for store-scoped product data",
        });
      return undefined;
    }
    return null;
  }
  await authenticateCustomer(request, reply);
  if (reply.sent) return undefined;
  const address = await customerAddresses.getAddress(
    input.address_id,
    customerId(request),
  );
  if (!address || !address.municipality_id || !address.ward_id) {
    reply.status(404).send({ error: "Serviceable customer address not found" });
    return undefined;
  }
  const db = await import("../database/connection.js");
  const geography = await db.query(
    "SELECT 1 FROM nepal_wards WHERE id = $1 AND municipality_id = $2",
    [address.ward_id, address.municipality_id],
  );
  if (!geography.rows[0]) {
    reply.status(409).send({ error: "Customer address is not serviceable" });
    return undefined;
  }
  const assignment = await deliveryZones.resolveFulfillmentStore({
    municipality_id: Number(address.municipality_id),
    ward_id: Number(address.ward_id),
  });
  if (!assignment.serviceable || !assignment.fulfillment_store_id) {
    reply.status(409).send({ error: "Customer address is not serviceable" });
    return undefined;
  }
  if (input.store_id && input.store_id !== assignment.fulfillment_store_id) {
    reply
      .status(409)
      .send({ error: "Fulfillment store does not match the selected address" });
    return undefined;
  }
  return assignment.fulfillment_store_id;
}
import { MARKET } from "../config/market.js";
import { webCheckoutAcceptingOrders } from "../services/webCheckoutControlService.js";

// Validation schemas
const langSchema = z.enum(["en", "ne"]).optional().default("en");

const unverifiedStoreFields = [
  "address", "landmark", "phone", "email", "map_url", "latitude", "longitude",
  "hours", "services",
] as const;

export function publicStoreDetails(store: Record<string, unknown>, checkoutOpen: boolean) {
  if (checkoutOpen) return store;
  const preview = { ...store };
  for (const field of unverifiedStoreFields) delete preview[field];
  return preview;
}

export async function publicRoutes(fastify: FastifyInstance) {
  // The layout checks this on every public page. It returns only a release
  // boolean; global IP limits would otherwise block catalogue browsing.
  fastify.get("/app-checkout-status", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    return { enabled: realCustomerOrdersEnabled() };
  });

  fastify.get("/checkout-status", { config: { rateLimit: false } }, async (_request, reply) => {
    reply.header("cache-control", "no-store");
    try {
      return { enabled: await webCheckoutAcceptingOrders() };
    } catch {
      return reply.status(503).send({ enabled: false });
    }
  });

  fastify.get("/delivery-areas", async (request, reply) => {
    const { store_id } = z.object({ store_id: z.string().uuid() }).strict().parse(request.query);
    reply.header("cache-control", "no-store");
    return deliveryZones.getDeliveryEstimates(store_id);
  });

  // Get published content page
  fastify.get("/pages/:slug", async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const { lang } = request.query as { lang?: string };

    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          id, slug, 
          COALESCE(title_${validatedLang}, title_en) as title,
          COALESCE(content_${validatedLang}, content_en) as content,
          COALESCE(meta_description_${validatedLang}, meta_description_en) as meta_description,
          updated_at
        FROM content_pages 
        WHERE slug = $1 AND status = 'PUBLISHED' 
          AND (expires_at IS NULL OR expires_at > NOW())`,
        [slug],
      );

      if (result.rows.length === 0) {
        reply.status(404);
        return { error: "Page not found" };
      }

      return result.rows[0];
    } catch {
      reply.status(500);
      return { error: "Failed to fetch page" };
    }
  });

  // Get all published stores
  fastify.get("/stores", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const { lang } = request.query as { lang?: string };
    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          id,
          COALESCE(name_${validatedLang}, name_en) as name,
          COALESCE(address_${validatedLang}, address_en) as address,
          COALESCE(landmark_${validatedLang}, landmark_en) as landmark,
          phone,
          email,
          map_url,
          latitude,
          longitude,
          COALESCE(hours_${validatedLang}, hours_en) as hours,
          COALESCE(services_${validatedLang}, services_en) as services,
          is_temporarily_closed,
          COALESCE(closure_reason_${validatedLang}, closure_reason_en) as closure_reason,
          closure_start,
          closure_end,
          last_updated_at
        FROM stores 
        WHERE status = 'PUBLISHED'
        ORDER BY name_en`,
        [],
      );

      const checkoutOpen = await webCheckoutAcceptingOrders().catch(() => false);
      return result.rows.map((store) => publicStoreDetails(store, checkoutOpen));
    } catch {
      reply.status(500);
      return { error: "Failed to fetch stores" };
    }
  });

  // Get single store
  fastify.get("/stores/:id", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const { id } = request.params as { id: string };
    const { lang } = request.query as { lang?: string };
    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          id,
          COALESCE(name_${validatedLang}, name_en) as name,
          COALESCE(address_${validatedLang}, address_en) as address,
          COALESCE(landmark_${validatedLang}, landmark_en) as landmark,
          phone,
          email,
          map_url,
          latitude,
          longitude,
          COALESCE(hours_${validatedLang}, hours_en) as hours,
          COALESCE(services_${validatedLang}, services_en) as services,
          is_temporarily_closed,
          COALESCE(closure_reason_${validatedLang}, closure_reason_en) as closure_reason,
          closure_start,
          closure_end,
          last_updated_at
        FROM stores 
        WHERE id = $1 AND status = 'PUBLISHED'`,
        [id],
      );

      if (result.rows.length === 0) {
        reply.status(404);
        return { error: "Store not found" };
      }

      const checkoutOpen = await webCheckoutAcceptingOrders().catch(() => false);
      return publicStoreDetails(result.rows[0], checkoutOpen);
    } catch {
      reply.status(500);
      return { error: "Failed to fetch store" };
    }
  });

  // Get published categories
  fastify.get("/categories", async (request, reply) => {
    const { lang } = request.query as { lang?: string };
    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          id,
          COALESCE(name_${validatedLang}, name_en) as name,
          COALESCE(description_${validatedLang}, description_en) as description,
          slug,
          image_url,
          parent_id,
          sort_order,
          (SELECT COUNT(*)::int FROM products p WHERE p.category_id = categories.id AND p.status = 'PUBLISHED') AS sku_count
        FROM categories 
        WHERE status = 'PUBLISHED'
        ORDER BY sort_order, name_en`,
        [],
      );

      return result.rows;
    } catch {
      reply.status(500);
      return { error: "Failed to fetch categories" };
    }
  });

  // Get published products
  fastify.get("/products", async (request, reply) => {
    const {
      lang: validatedLang,
      category,
      featured,
      search,
      store_id,
      address_id,
      limit,
      offset,
    } = z
      .object({
        lang: langSchema,
        category: z.string().uuid().optional(),
        featured: z.enum(["true", "false"]).optional(),
        search: z.string().trim().min(1).max(100).optional(),
        store_id: z.string().uuid().optional(),
        address_id: z.string().uuid().optional(),
        limit: z.coerce.number().int().min(1).max(2500).default(500),
        offset: z.coerce.number().int().min(0).max(100_000).default(0),
      })
      .strict()
      .parse(request.query);

    const assignedStoreId = await resolveCustomerProductStore(request, reply, {
      address_id,
      store_id,
    });
    if (assignedStoreId === undefined) return reply;

    try {
      const { query } = await import("../database/connection.js");

      let queryText = `
        SELECT 
          products.id,
          products.sku,
          COALESCE(products.name_${validatedLang}, products.name_en) as name,
          COALESCE(products.description_${validatedLang}, products.description_en) as description,
          products.category_id,
          c.name_en as category_name,
          COALESCE(products.pack_size_${validatedLang}, products.pack_size_en) as pack_size,
          COALESCE(products.unit_${validatedLang}, products.unit_en) as unit,
          products.image_url,
          products.images,
          products.is_featured,
          products.created_at,
          products.published_at,
          COALESCE(store_price.price, organization_price.price) as price,
          COALESCE(store_price.original_price, organization_price.original_price) as original_price,
          COALESCE(store_price.currency_code, organization_price.currency_code, '${MARKET.currencyCode}') as currency_code,
          COALESCE(spa.availability_status, CASE WHEN GREATEST(COALESCE(stock.quantity, 0) - COALESCE(reserved.quantity, 0), 0) > 0 THEN 'AVAILABLE' ELSE 'OUT_OF_STOCK' END) as availability_status,
          GREATEST(COALESCE(stock.quantity, 0) - COALESCE(reserved.quantity, 0), 0)::int AS available_quantity,
          COALESCE(products.meta_title_${validatedLang}, products.meta_title_en) as meta_title,
          COALESCE(products.meta_description_${validatedLang}, products.meta_description_en) as meta_description
        FROM products
        LEFT JOIN categories c ON c.id = products.category_id
        LEFT JOIN LATERAL (
          SELECT SUM(quantity) AS quantity FROM batch_inventory WHERE product_id = products.id AND store_id = COALESCE($1::uuid, (SELECT id FROM stores WHERE status = 'PUBLISHED' ORDER BY name_en LIMIT 1))
        ) stock ON TRUE
        LEFT JOIN LATERAL (
          SELECT SUM(quantity) AS quantity FROM stock_reservations WHERE product_id = products.id AND store_id = COALESCE($1::uuid, (SELECT id FROM stores WHERE status = 'PUBLISHED' ORDER BY name_en LIMIT 1)) AND status = 'ACTIVE' AND (order_id IS NOT NULL OR expires_at > NOW())
        ) reserved ON TRUE
        LEFT JOIN LATERAL (
          SELECT pp.price, pp.original_price, pp.currency_code FROM product_prices pp
          WHERE pp.product_id = products.id AND pp.store_id = COALESCE($1::uuid, (SELECT id FROM stores WHERE status = 'PUBLISHED' ORDER BY name_en LIMIT 1)) AND pp.active = TRUE
            AND pp.price > 0
            AND pp.price::text NOT IN ('NaN', 'Infinity', '-Infinity')
            AND pp.valid_from <= NOW() AND (pp.valid_to IS NULL OR pp.valid_to > NOW())
          ORDER BY pp.valid_from DESC LIMIT 1
        ) store_price ON TRUE
        LEFT JOIN LATERAL (
          SELECT pp.price, pp.original_price, pp.currency_code FROM product_prices pp
          WHERE pp.product_id = products.id AND pp.store_id IS NULL AND pp.active = TRUE
            AND pp.price > 0
            AND pp.price::text NOT IN ('NaN', 'Infinity', '-Infinity')
            AND pp.valid_from <= NOW() AND (pp.valid_to IS NULL OR pp.valid_to > NOW())
          ORDER BY pp.valid_from DESC LIMIT 1
        ) organization_price ON TRUE
        LEFT JOIN store_product_availability spa ON spa.product_id = products.id AND spa.store_id = COALESCE($1::uuid, (SELECT id FROM stores WHERE status = 'PUBLISHED' ORDER BY name_en LIMIT 1))
        WHERE products.status = 'PUBLISHED'
          AND COALESCE(store_price.price, organization_price.price) IS NOT NULL
          AND (expires_at IS NULL OR expires_at > NOW())
      `;
      const params: unknown[] = [assignedStoreId];
      let paramIndex = 2;

      if (category) {
        queryText += ` AND category_id = $${paramIndex}`;
        params.push(category);
        paramIndex++;
      }

      if (search) {
        queryText += ` AND (
          COALESCE(products.name_${validatedLang}, products.name_en) ILIKE $${paramIndex}
          OR products.name_en ILIKE $${paramIndex}
          OR COALESCE(c.name_${validatedLang}, c.name_en) ILIKE $${paramIndex}
        )`;
        params.push(`%${search}%`);
        paramIndex++;
      }

      if (featured === "true") {
        queryText += ` AND is_featured = true`;
      }

      params.push(limit, offset);
      queryText += ` ORDER BY products.name_en LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;

      const result = await query(queryText, params);
      return result.rows.map(publicProductRow);
    } catch {
      reply.status(500);
      return { error: "Failed to fetch products" };
    }
  });

  // Get single product
  fastify.get("/products/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const {
      lang: validatedLang,
      store_id,
      address_id,
    } = z
      .object({
        lang: langSchema,
        store_id: z.string().uuid().optional(),
        address_id: z.string().uuid().optional(),
      })
      .strict()
      .parse(request.query);
    const assignedStoreId = await resolveCustomerProductStore(request, reply, {
      address_id,
      store_id,
    });
    if (assignedStoreId === undefined) return reply;
    const storeExpr =
      "COALESCE($2::uuid, (SELECT id FROM stores WHERE status = 'PUBLISHED' ORDER BY name_en LIMIT 1))";

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          products.id,
          products.sku,
          COALESCE(products.name_${validatedLang}, products.name_en) as name,
          COALESCE(products.description_${validatedLang}, products.description_en) as description,
          products.category_id,
          c.name_en as category_name,
          COALESCE(products.pack_size_${validatedLang}, products.pack_size_en) as pack_size,
          COALESCE(products.unit_${validatedLang}, products.unit_en) as unit,
          products.image_url,
          products.images,
          products.is_featured,
          COALESCE(store_price.price, organization_price.price) as price,
          COALESCE(store_price.original_price, organization_price.original_price) as original_price,
          COALESCE(store_price.currency_code, organization_price.currency_code, '${MARKET.currencyCode}') as currency_code,
          CASE WHEN GREATEST(COALESCE(stock.quantity, 0) - COALESCE(reserved.quantity, 0), 0) > 0 THEN 'AVAILABLE' ELSE 'OUT_OF_STOCK' END as availability_status,
          GREATEST(COALESCE(stock.quantity, 0) - COALESCE(reserved.quantity, 0), 0)::int AS available_quantity,
          COALESCE(products.meta_title_${validatedLang}, products.meta_title_en) as meta_title,
          COALESCE(products.meta_description_${validatedLang}, products.meta_description_en) as meta_description
        FROM products
        LEFT JOIN categories c ON c.id = products.category_id
        LEFT JOIN LATERAL (SELECT SUM(quantity) AS quantity FROM batch_inventory WHERE product_id = products.id AND store_id = ${storeExpr}) stock ON TRUE
        LEFT JOIN LATERAL (SELECT SUM(quantity) AS quantity FROM stock_reservations WHERE product_id = products.id AND store_id = ${storeExpr} AND status = 'ACTIVE' AND (order_id IS NOT NULL OR expires_at > NOW())) reserved ON TRUE
        LEFT JOIN LATERAL (
          SELECT pp.price, pp.original_price, pp.currency_code FROM product_prices pp
          WHERE pp.product_id = products.id
            AND pp.store_id = ${storeExpr}
            AND pp.active = TRUE AND pp.price > 0
            AND pp.price::text NOT IN ('NaN', 'Infinity', '-Infinity')
            AND pp.valid_from <= NOW() AND (pp.valid_to IS NULL OR pp.valid_to > NOW())
          ORDER BY pp.valid_from DESC LIMIT 1
        ) store_price ON TRUE
        LEFT JOIN LATERAL (
          SELECT pp.price, pp.original_price, pp.currency_code FROM product_prices pp
          WHERE pp.product_id = products.id AND pp.store_id IS NULL
            AND pp.active = TRUE AND pp.price > 0
            AND pp.price::text NOT IN ('NaN', 'Infinity', '-Infinity')
            AND pp.valid_from <= NOW() AND (pp.valid_to IS NULL OR pp.valid_to > NOW())
          ORDER BY pp.valid_from DESC LIMIT 1
        ) organization_price ON TRUE
        WHERE products.id = $1 AND products.status = 'PUBLISHED'
          AND (products.expires_at IS NULL OR products.expires_at > NOW())`,
        [id, assignedStoreId],
      );

      if (result.rows.length === 0) {
        reply.status(404);
        return { error: "Product not found" };
      }

      return publicProductRow(result.rows[0]);
    } catch {
      reply.status(500);
      return { error: "Failed to fetch product" };
    }
  });

  // Get published offers
  fastify.get("/offers", async (request, reply) => {
    const { lang } = request.query as { lang?: string };
    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          id,
          COALESCE(title_${validatedLang}, title_en) as title,
          COALESCE(description_${validatedLang}, description_en) as description,
          image_url,
          banner_image_url,
          start_date,
          end_date,
          COALESCE(terms_${validatedLang}, terms_en) as terms,
          is_featured,
          sort_order
        FROM offers 
        WHERE status = 'PUBLISHED'
          AND start_date <= NOW()
          AND end_date >= NOW()
        ORDER BY sort_order, start_date`,
        [],
      );

      return result.rows;
    } catch {
      reply.status(500);
      return { error: "Failed to fetch offers" };
    }
  });

  // Get published FAQs
  fastify.get("/faqs", async (request, reply) => {
    const { lang, category } = request.query as {
      lang?: string;
      category?: string;
    };
    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      let queryText = `
        SELECT 
          id,
          COALESCE(question_${validatedLang}, question_en) as question,
          COALESCE(answer_${validatedLang}, answer_en) as answer,
          category,
          sort_order
        FROM faqs 
        WHERE status = 'PUBLISHED'
      `;
      const params: unknown[] = [];
      let paramIndex = 1;

      if (category) {
        queryText += ` AND category = $${paramIndex}`;
        params.push(category);
        paramIndex++;
      }

      queryText += ` ORDER BY sort_order, question_en`;

      const result = await query(queryText, params);
      return result.rows;
    } catch {
      reply.status(500);
      return { error: "Failed to fetch FAQs" };
    }
  });

  // Get published services
  fastify.get("/services", async (request, reply) => {
    const { lang } = request.query as { lang?: string };
    const validatedLang = langSchema.parse(lang);

    try {
      const { query } = await import("../database/connection.js");

      const result = await query(
        `SELECT 
          id,
          COALESCE(name_${validatedLang}, name_en) as name,
          COALESCE(description_${validatedLang}, description_en) as description,
          icon,
          sort_order
        FROM services 
        WHERE status = 'PUBLISHED'
        ORDER BY sort_order, name_en`,
        [],
      );

      return result.rows;
    } catch {
      reply.status(500);
      return { error: "Failed to fetch services" };
    }
  });

  // Submit contact form
  fastify.post(
    "/contact",
    {
      bodyLimit: 32 * 1024,
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
    },
    async (request, reply) => {
      const contactSchema = z
        .object({
          name: z.string().min(1).max(255),
          email: z.string().email(),
          phone: z.string().optional(),
          subject: z.string().min(1).max(255),
          message: z.string().min(1).max(5000),
        })
        .strict();

      try {
        const body = contactSchema.parse(request.body);
        const { query } = await import("../database/connection.js");

        const ip = request.ip;

        await query(
          `INSERT INTO contact_submissions (name, email, phone, subject, message, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            body.name,
            body.email,
            body.phone || null,
            body.subject,
            body.message,
            ip,
          ],
        );

        return { success: true, message: "Contact submission received" };
      } catch (error) {
        if (error instanceof z.ZodError) {
          reply.status(400);
          return { error: "Validation failed", details: error.issues };
        }
        reply.status(500);
        return { error: "Failed to submit contact form" };
      }
    },
  );
}
