import { FastifyInstance } from "fastify";
import { z } from "zod";
import { ReceivingService } from "../services/receivingService.js";

const receivingService = new ReceivingService();

function receivingError(reply: import("fastify").FastifyReply, error: unknown) {
  const known = new Set([
    "A store purchase order is required for receiving",
    "Purchase order is not approved for receiving",
    "Received quantity must equal accepted plus rejected quantity",
    "Receiving record is not open",
    "Purchase order item is not part of an open receipt",
    "Receiving record not found",
    "Only an open store purchase-order receipt can be completed",
    "Receiving has no items",
    "Receiving item quantities are invalid",
    "Receiving item does not match the purchase order",
    "Accepted stock needs a passed quality check, batch, and expiry",
    "Rejected stock needs discrepancy notes",
    "Over receipt requires an overage discrepancy",
    "Batch ID has a different expiry date",
    "Only an open receipt can be cancelled",
    "Only open receiving items can be quality checked",
    "Only open receiving items can be updated",
    "Receiving cost is set by the approved purchase order",
    "No fields to update",
  ]);
  if (error instanceof Error && known.has(error.message)) {
    return reply.status(409).send({ error: error.message });
  }
  return reply.status(500).send({ error: "Receiving operation failed" });
}

export async function receivingRoutes(fastify: FastifyInstance) {
  // Receiving: Create receiving record
  fastify.post("/receiving", async (request, reply) => {
    const schema = z.object({
      po_id: z.string().uuid(),
      supplier_id: z.string().uuid(),
      store_id: z.string().uuid(),
      notes: z.string().optional(),
      metadata: z.any().optional(),
    });

    const receivingData = schema.parse(request.body);

    try {
      const receiving = await receivingService.createReceiving({
        ...receivingData,
        received_by: (request.user as { id: string }).id,
      });
      return reply.status(201).send(receiving);
    } catch (error) {
      return receivingError(reply, error);
    }
  });

  // Receiving: Get receiving by ID
  fastify.get("/receiving/:receivingId", async (request, reply) => {
    const schema = z.object({
      receivingId: z.string().uuid(),
    });

    const { receivingId } = schema.parse(request.params);

    try {
      const receiving = await receivingService.getReceiving(receivingId);
      if (!receiving) {
        return reply.status(404).send({ error: "Receiving record not found" });
      }
      return reply.send(receiving);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to get receiving record" });
    }
  });

  // Receiving: Get receiving by number
  fastify.get("/receiving/number/:receivingNumber", async (request, reply) => {
    const schema = z.object({
      receivingNumber: z.string(),
    });

    const { receivingNumber } = schema.parse(request.params);

    try {
      const receiving =
        await receivingService.getReceivingByNumber(receivingNumber);
      if (!receiving) {
        return reply.status(404).send({ error: "Receiving record not found" });
      }
      return reply.send(receiving);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to get receiving record" });
    }
  });

  // Receiving: Get all receiving records
  fastify.get("/receiving", async (request, reply) => {
    const schema = z.object({
      po_id: z.string().uuid().optional(),
      supplier_id: z.string().uuid().optional(),
      store_id: z.string().uuid().optional(),
      warehouse_id: z.string().uuid().optional(),
      status: z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]).optional(),
      date_from: z.coerce.date().optional(),
      date_to: z.coerce.date().optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).max(100_000).default(0),
    });

    const filters = schema.parse(request.query);

    try {
      const receivingList = await receivingService.getReceivingList(filters);
      return reply.send(receivingList);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to get receiving records" });
    }
  });

  // Receiving: Get receiving items
  fastify.get("/receiving/:receivingId/items", async (request, reply) => {
    const schema = z.object({
      receivingId: z.string().uuid(),
    });

    const { receivingId } = schema.parse(request.params);

    try {
      const items = await receivingService.getReceivingItems(receivingId);
      return reply.send(items);
    } catch {
      return reply.status(500).send({ error: "Failed to get receiving items" });
    }
  });

  // Receiving: Add receiving item
  fastify.post("/receiving/:receivingId/items", async (request, reply) => {
    const paramsSchema = z.object({
      receivingId: z.string().uuid(),
    });

    const bodySchema = z.object({
      po_item_id: z.string().uuid(),
      product_id: z.string().uuid(),
      quantity_ordered: z.number().int().positive(),
      quantity_received: z.number().int().positive(),
      quantity_accepted: z.number().int().min(0),
      quantity_rejected: z.number().int().min(0).optional(),
      batch_id: z.string().optional(),
      expiry_date: z.coerce.date().optional(),
      manufacturing_date: z.coerce.date().optional(),
      unit_price: z.number().optional(),
      discrepancy_type: z
        .enum(["SHORTAGE", "OVERAGE", "DAMAGED", "WRONG_ITEM"])
        .optional(),
      discrepancy_quantity: z.number().int().min(0).optional(),
      discrepancy_notes: z.string().optional(),
      notes: z.string().optional(),
      metadata: z.any().optional(),
    });

    const { receivingId } = paramsSchema.parse(request.params);
    const itemData = bodySchema.parse(request.body);

    try {
      const item = await receivingService.addReceivingItem({
        ...itemData,
        receiving_id: receivingId,
      });
      return reply.status(201).send(item);
    } catch (error) {
      return receivingError(reply, error);
    }
  });

  // Receiving: Update receiving item
  fastify.put("/receiving/items/:itemId", async (request, reply) => {
    const paramsSchema = z.object({
      itemId: z.string().uuid(),
    });

    const bodySchema = z.object({
      quantity_received: z.number().int().positive().optional(),
      quantity_accepted: z.number().int().min(0).optional(),
      quantity_rejected: z.number().int().min(0).optional(),
      batch_id: z.string().optional(),
      expiry_date: z.coerce.date().optional(),
      manufacturing_date: z.coerce.date().optional(),
      unit_price: z.number().optional(),
      discrepancy_type: z
        .enum(["SHORTAGE", "OVERAGE", "DAMAGED", "WRONG_ITEM"])
        .optional(),
      discrepancy_quantity: z.number().int().min(0).optional(),
      discrepancy_notes: z.string().optional(),
      notes: z.string().optional(),
    });

    const { itemId } = paramsSchema.parse(request.params);
    const updates = bodySchema.parse(request.body);

    try {
      const item = await receivingService.updateReceivingItem(itemId, updates);
      return reply.send(item);
    } catch (error) {
      if (error instanceof Error && error.message === "No fields to update") {
        return reply.status(400).send({ error: "No fields to update" });
      }
      return receivingError(reply, error);
    }
  });

  // Receiving: Perform quality check
  fastify.post(
    "/receiving/items/:itemId/quality-check",
    async (request, reply) => {
      const paramsSchema = z.object({
        itemId: z.string().uuid(),
      });

      const bodySchema = z.object({
        quality_check_status: z.enum(["PASSED", "FAILED"]),
        quality_check_notes: z.string().optional(),
      });

      const { itemId } = paramsSchema.parse(request.params);
      const checkData = {
        ...bodySchema.parse(request.body),
        quality_checked_by: (request.user as { id: string }).id,
      };

      try {
        const item = await receivingService.performQualityCheck(
          itemId,
          checkData,
        );
        return reply.send(item);
      } catch (error) {
        return receivingError(reply, error);
      }
    },
  );

  // Receiving: Complete receiving
  fastify.post("/receiving/:receivingId/complete", async (request, reply) => {
    const schema = z.object({
      receivingId: z.string().uuid(),
    });

    const { receivingId } = schema.parse(request.params);

    try {
      const receiving = await receivingService.completeReceiving(receivingId);
      return reply.send(receiving);
    } catch (error) {
      return receivingError(reply, error);
    }
  });

  // Receiving: Cancel receiving
  fastify.post("/receiving/:receivingId/cancel", async (request, reply) => {
    const schema = z.object({
      receivingId: z.string().uuid(),
    });

    const { receivingId } = schema.parse(request.params);

    try {
      const receiving = await receivingService.cancelReceiving(receivingId);
      return reply.send(receiving);
    } catch (error) {
      return receivingError(reply, error);
    }
  });

  // Receiving: Get summary
  fastify.get("/receiving/summary", async (request, reply) => {
    const schema = z.object({
      supplier_id: z.string().uuid().optional(),
      store_id: z.string().uuid().optional(),
      warehouse_id: z.string().uuid().optional(),
      date_from: z.coerce.date().optional(),
      date_to: z.coerce.date().optional(),
    });

    const filters = schema.parse(request.query);

    try {
      const summary = await receivingService.getReceivingSummary(filters);
      return reply.send(summary);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to get receiving summary" });
    }
  });
}
