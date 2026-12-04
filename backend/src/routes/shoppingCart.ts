import { FastifyInstance } from "fastify";
import { z } from "zod";
import { BrowserCartMergeError, ShoppingCartService } from "../services/shoppingCartService.js";
import {
  authenticateCustomer,
  customerId,
} from "../middleware/customerAuthentication.js";
import { query } from "../database/connection.js";

const shoppingCartService = new ShoppingCartService();

export async function shoppingCartRoutes(fastify: FastifyInstance) {
  fastify.addHook("onRequest", authenticateCustomer);
  fastify.post("/shopping-cart/merge-browser", async (request, reply) => {
    const body = z.object({
      store_id: z.string().uuid(),
      source_id: z.string().uuid(),
      items: z.array(z.object({
        product_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(999),
      }).strict()).min(1).max(100),
    }).strict().parse(request.body);
    if (new Set(body.items.map((item) => item.product_id)).size !== body.items.length)
      return reply.status(400).send({ error: "Duplicate cart products" });
    try {
      return await shoppingCartService.mergeBrowserCart({
        customerId: customerId(request),
        storeId: body.store_id,
        sourceId: body.source_id,
        items: body.items,
      });
    } catch (error) {
      if (error instanceof BrowserCartMergeError)
        return reply.status(409).send({ error: error.message, code: error.code, issues: error.issues });
      throw error;
    }
  });
  async function assertCartOwner(
    cartId: string,
    request: Parameters<typeof authenticateCustomer>[0],
  ) {
    const result = await query(
      "SELECT 1 FROM shopping_carts WHERE id = $1 AND customer_id = $2 AND status = 'ACTIVE'",
      [cartId, customerId(request)],
    );
    if (!result.rowCount) throw new Error("Cart not found");
  }
  // Shopping Cart: Get or create cart
  fastify.post("/shopping-cart", async (request, reply) => {
    const schema = z
      .object({
        store_id: z.string().uuid(),
      })
      .strict();

    const cartData = schema.parse(request.body);

    try {
      const cart = await shoppingCartService.getOrCreateCart({
        customer_id: customerId(request),
        store_id: cartData.store_id,
      });
      return reply.send(cart);
    } catch {
      return reply.status(500).send({ error: "Failed to get or create cart" });
    }
  });

  // Shopping Cart: Get cart by ID
  fastify.get("/shopping-cart/:cartId", async (request, reply) => {
    const schema = z.object({
      cartId: z.string().uuid(),
    });

    const { cartId } = schema.parse(request.params);

    try {
      await assertCartOwner(cartId, request);
      const cart = await shoppingCartService.getCart(cartId);
      if (!cart) {
        return reply.status(404).send({ error: "Cart not found" });
      }
      return reply.send(cart);
    } catch {
      return reply.status(500).send({ error: "Failed to get cart" });
    }
  });

  // Shopping Cart: Get cart items
  fastify.get("/shopping-cart/:cartId/items", async (request, reply) => {
    const schema = z.object({
      cartId: z.string().uuid(),
    });

    const { cartId } = schema.parse(request.params);

    try {
      await assertCartOwner(cartId, request);
      const items = await shoppingCartService.getCartItems(cartId);
      return reply.send(items);
    } catch {
      return reply.status(500).send({ error: "Failed to get cart items" });
    }
  });

  fastify.put("/shopping-cart/:cartId/items", async (request, reply) => {
    const { cartId } = z
      .object({ cartId: z.string().uuid() })
      .parse(request.params);
    const { items } = z
      .object({
        items: z
          .array(
            z
              .object({
                product_id: z.string().uuid(),
                quantity: z.number().int().min(1).max(999),
              })
              .strict(),
          )
          .min(0)
          .max(100),
      })
      .strict()
      .parse(request.body);
    if (new Set(items.map((item) => item.product_id)).size !== items.length) {
      return reply.status(400).send({ error: "Duplicate cart products" });
    }
    try {
      await shoppingCartService.replaceItems(
        cartId,
        customerId(request),
        items,
      );
      return { success: true };
    } catch (error) {
      if (error instanceof Error && error.message === "Cart not found") {
        return reply.status(404).send({ error: "Cart not found" });
      }
      if (
        error instanceof Error &&
        error.message === "Product price unavailable"
      ) {
        return reply.status(400).send({ error: error.message });
      }
      if (
        error instanceof Error &&
        error.message.includes("stock")
      ) {
        return reply.status(409).send({ error: error.message });
      }
      throw error;
    }
  });

  // Shopping Cart: Add item to cart
  fastify.post("/shopping-cart/:cartId/items", async (request, reply) => {
    const paramsSchema = z.object({
      cartId: z.string().uuid(),
    });

    const bodySchema = z
      .object({
        product_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(999),
        metadata: z.record(z.string(), z.unknown()).optional(),
      })
      .strict();

    const { cartId } = paramsSchema.parse(request.params);
    const itemData = bodySchema.parse(request.body);

    try {
      await assertCartOwner(cartId, request);
      const item = await shoppingCartService.addToCart({
        product_id: itemData.product_id,
        quantity: itemData.quantity,
        metadata: itemData.metadata,
        cart_id: cartId,
      });
      return reply.status(201).send(item);
    } catch (error) {
      if (error instanceof Error && error.message.includes("stock")) {
        return reply.status(409).send({ error: error.message });
      }
      return reply.status(500).send({ error: "Failed to add item to cart" });
    }
  });

  // Shopping Cart: Update cart item
  fastify.put("/shopping-cart/items/:itemId", async (request, reply) => {
    const paramsSchema = z.object({
      itemId: z.string().uuid(),
    });

    const bodySchema = z
      .object({
        quantity: z.number().int().min(1).max(999).optional(),
      })
      .strict();

    const { itemId } = paramsSchema.parse(request.params);
    const updates = bodySchema.parse(request.body);

    try {
      const owner = await query(
        "SELECT 1 FROM cart_items ci JOIN shopping_carts sc ON sc.id = ci.cart_id WHERE ci.id = $1 AND sc.customer_id = $2 AND sc.status = 'ACTIVE'",
        [itemId, customerId(request)],
      );
      if (!owner.rowCount)
        return reply.status(404).send({ error: "Cart item not found" });
      const item = await shoppingCartService.updateCartItem(itemId, updates);
      return reply.send(item);
    } catch (error) {
      if (error instanceof Error && error.message === "No fields to update") {
        return reply.status(400).send({ error: "No fields to update" });
      }
      if (error instanceof Error && error.message.includes("stock")) {
        return reply.status(409).send({ error: error.message });
      }
      return reply.status(500).send({ error: "Failed to update cart item" });
    }
  });

  // Shopping Cart: Remove item from cart
  fastify.delete("/shopping-cart/items/:itemId", async (request, reply) => {
    const schema = z.object({
      itemId: z.string().uuid(),
    });

    const { itemId } = schema.parse(request.params);

    try {
      const owner = await query(
        "SELECT 1 FROM cart_items ci JOIN shopping_carts sc ON sc.id = ci.cart_id WHERE ci.id = $1 AND sc.customer_id = $2 AND sc.status = 'ACTIVE'",
        [itemId, customerId(request)],
      );
      if (!owner.rowCount)
        return reply.status(404).send({ error: "Cart item not found" });
      await shoppingCartService.removeFromCart(itemId);
      return reply.send({ message: "Item removed from cart" });
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to remove item from cart" });
    }
  });

  // Shopping Cart: Clear cart
  fastify.post("/shopping-cart/:cartId/clear", async (request, reply) => {
    const schema = z.object({
      cartId: z.string().uuid(),
    });

    const { cartId } = schema.parse(request.params);

    try {
      await assertCartOwner(cartId, request);
      await shoppingCartService.clearCart(cartId);
      return reply.send({ message: "Cart cleared" });
    } catch {
      return reply.status(500).send({ error: "Failed to clear cart" });
    }
  });

  // Shopping Cart: Update cart status
  fastify.put("/shopping-cart/:cartId/status", async (_request, reply) => {
    return reply.status(403).send({
      error: "Cart lifecycle status is controlled by the checkout service",
    });
  });

  // Shopping Cart: Get cart total
  fastify.get("/shopping-cart/:cartId/total", async (request, reply) => {
    const schema = z.object({
      cartId: z.string().uuid(),
    });

    const { cartId } = schema.parse(request.params);

    try {
      await assertCartOwner(cartId, request);
      const total = await shoppingCartService.getCartTotal(cartId);
      return reply.send(total);
    } catch {
      return reply.status(500).send({ error: "Failed to get cart total" });
    }
  });

  // Shopping Cart: Merge carts
  fastify.post("/shopping-cart/merge", async (request, reply) => {
    const schema = z.object({
      session_cart_id: z.string().uuid(),
      customer_cart_id: z.string().uuid(),
    });

    const { session_cart_id, customer_cart_id } = schema.parse(request.body);

    try {
      await assertCartOwner(session_cart_id, request);
      await assertCartOwner(customer_cart_id, request);
      await shoppingCartService.mergeCarts(session_cart_id, customer_cart_id);
      return reply.send({ message: "Carts merged successfully" });
    } catch {
      return reply.status(500).send({ error: "Failed to merge carts" });
    }
  });

  // Shopping Cart: Cleanup expired carts
  fastify.post("/shopping-cart/cleanup", async (_request, reply) => {
    return reply
      .status(403)
      .send({ error: "Cart cleanup is an internal operation" });
  });
}
