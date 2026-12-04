import { FastifyInstance } from "fastify";
import { z } from "zod";
import { TransferService } from "../services/transferService.js";
import { query } from "../database/connection.js";

const transferService = new TransferService();

function transferError(reply: import("fastify").FastifyReply, error: unknown) {
  const known = new Set([
    "Transfers require two different stores and at least one item",
    "Both transfer stores must be active",
    "Transfer stores must belong to one organization",
    "Transfer items require a unique batch and whole positive quantity",
    "Source batch is unavailable or has no expiry date",
    "Only a requested transfer can be approved",
    "Only a requested transfer can be rejected",
    "Transfer not found",
    "Only an approved transfer can be dispatched",
    "Transfer has no items",
    "Dispatch must count every transfer item exactly once",
    "Dispatch quantity is invalid",
    "Source batch is expired or has insufficient stock",
    "Insufficient unreserved stock for dispatch",
    "Only an in-transit transfer can be received",
    "Receipt must count every transfer item exactly once",
    "Transfer receipt quantity is invalid",
    "A transfer shortage requires a variance reason",
    "Destination batch has a different expiry date",
    "A dispatched transfer cannot be cancelled",
    "Variance resolution requires a reason",
    "Only a transfer variance can be resolved",
  ]);
  if (error instanceof Error && known.has(error.message))
    return reply.status(409).send({ error: error.message });
  return reply.status(500).send({ error: "Transfer operation failed" });
}

export async function transferRoutes(fastify: FastifyInstance) {
  fastify.get("/transfers/stores", async (request) => {
    const actor = request.user as {
      scopeType?: string;
      scopeOrganizationId?: string;
      scopeStoreIds?: string[];
      storeId?: string;
    };
    const scopedIds =
      actor.scopeType === "GLOBAL"
        ? null
        : actor.scopeType === "ORGANIZATION" && actor.scopeOrganizationId
          ? null
          : actor.scopeStoreIds?.length
            ? actor.scopeStoreIds
            : actor.storeId
              ? [actor.storeId]
              : [];
    const result = await query(
      `SELECT id, name_en AS name FROM stores
       WHERE status = 'PUBLISHED'
         AND ($1::uuid IS NULL OR organization_id = $1)
         AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
       ORDER BY name_en`,
      [
        actor.scopeType === "ORGANIZATION" ? actor.scopeOrganizationId : null,
        scopedIds,
      ],
    );
    return { items: result.rows };
  });

  fastify.get("/transfers/destinations", async (request) => {
    const { from_store_id } = z
      .object({ from_store_id: z.string().uuid() })
      .parse(request.query);
    const result = await query(
      `SELECT destination.id, destination.name_en AS name
         FROM stores source
         JOIN stores destination
           ON destination.organization_id = source.organization_id
        WHERE source.id = $1 AND source.status = 'PUBLISHED'
          AND destination.status = 'PUBLISHED' AND destination.id <> source.id
        ORDER BY destination.name_en`,
      [from_store_id],
    );
    return { items: result.rows };
  });

  fastify.get("/transfers/source-batches", async (request) => {
    const { store_id } = z
      .object({ store_id: z.string().uuid() })
      .parse(request.query);
    return transferService.getSourceBatches(store_id);
  });

  // Transfer: Create transfer request
  fastify.post("/transfers", async (request, reply) => {
    const schema = z.object({
      from_store_id: z.string().uuid(),
      to_store_id: z.string().uuid(),
      items: z
        .array(
          z.object({
            product_id: z.string().uuid(),
            batch_id: z.string().min(1),
            quantity_requested: z.number().int().positive(),
            notes: z.string().optional(),
          }),
        )
        .min(1),
      notes: z.string().optional(),
      metadata: z.any().optional(),
    });

    const transferData = schema.parse(request.body);

    try {
      const transfer = await transferService.createTransferRequest({
        ...transferData,
        requested_by: (request.user as { id: string }).id,
      });
      return reply.status(201).send(transfer);
    } catch (error) {
      return transferError(reply, error);
    }
  });

  // Transfer: Get transfer by ID
  fastify.get("/transfers/:transferId", async (request, reply) => {
    const schema = z.object({
      transferId: z.string().uuid(),
    });

    const { transferId } = schema.parse(request.params);

    try {
      const transfer = await transferService.getTransfer(transferId);
      if (!transfer) {
        return reply.status(404).send({ error: "Transfer not found" });
      }
      return reply.send(transfer);
    } catch {
      return reply.status(500).send({ error: "Failed to get transfer" });
    }
  });

  // Transfer: Get transfer by number
  fastify.get("/transfers/number/:transferNumber", async (request, reply) => {
    const schema = z.object({
      transferNumber: z.string(),
    });

    const { transferNumber } = schema.parse(request.params);

    try {
      const transfer =
        await transferService.getTransferByNumber(transferNumber);
      if (!transfer) {
        return reply.status(404).send({ error: "Transfer not found" });
      }
      return reply.send(transfer);
    } catch {
      return reply.status(500).send({ error: "Failed to get transfer" });
    }
  });

  // Transfer: Get all transfers
  fastify.get("/transfers", async (request, reply) => {
    const schema = z.object({
      store_id: z.string().uuid().optional(),
      from_store_id: z.string().uuid().optional(),
      to_store_id: z.string().uuid().optional(),
      from_warehouse_id: z.string().uuid().optional(),
      to_warehouse_id: z.string().uuid().optional(),
      status: z
        .enum([
          "REQUESTED",
          "APPROVED",
          "IN_TRANSIT",
          "COMPLETED",
          "CANCELLED",
          "REJECTED",
          "VARIANCE",
        ])
        .optional(),
      date_from: z.coerce.date().optional(),
      date_to: z.coerce.date().optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
      offset: z.coerce.number().int().min(0).max(100_000).default(0),
    });

    const filters = schema.parse(request.query);

    try {
      const transfers = await transferService.getTransfers(filters);
      return reply.send(transfers);
    } catch {
      return reply.status(500).send({ error: "Failed to get transfers" });
    }
  });

  // Transfer: Get transfer items
  fastify.get("/transfers/:transferId/items", async (request, reply) => {
    const schema = z.object({
      transferId: z.string().uuid(),
    });

    const { transferId } = schema.parse(request.params);

    try {
      const items = await transferService.getTransferItems(transferId);
      return reply.send(items);
    } catch {
      return reply.status(500).send({ error: "Failed to get transfer items" });
    }
  });

  // Transfer: Approve transfer
  fastify.post("/transfers/:transferId/approve", async (request, reply) => {
    const paramsSchema = z.object({
      transferId: z.string().uuid(),
    });

    const { transferId } = paramsSchema.parse(request.params);
    const approved_by = (request.user as { id: string }).id;

    try {
      const transfer = await transferService.approveTransfer(
        transferId,
        approved_by,
      );
      return reply.send(transfer);
    } catch (error) {
      return transferError(reply, error);
    }
  });

  // Transfer: Reject transfer
  fastify.post("/transfers/:transferId/reject", async (request, reply) => {
    const paramsSchema = z.object({
      transferId: z.string().uuid(),
    });

    const bodySchema = z.object({
      notes: z.string().optional(),
    });

    const { transferId } = paramsSchema.parse(request.params);
    const { notes } = bodySchema.parse(request.body);
    const approved_by = (request.user as { id: string }).id;

    try {
      const transfer = await transferService.rejectTransfer(
        transferId,
        approved_by,
        notes,
      );
      return reply.send(transfer);
    } catch (error) {
      return transferError(reply, error);
    }
  });

  // Transfer: Ship transfer
  fastify.post("/transfers/:transferId/ship", async (request, reply) => {
    const paramsSchema = z.object({
      transferId: z.string().uuid(),
    });

    const bodySchema = z.object({
      items: z
        .array(
          z.object({
            item_id: z.string().uuid(),
            quantity_shipped: z.number().int().positive(),
          }),
        )
        .min(1),
    });

    const { transferId } = paramsSchema.parse(request.params);
    const { items } = bodySchema.parse(request.body);
    const shipped_by = (request.user as { id: string }).id;

    try {
      const transfer = await transferService.shipTransfer(
        transferId,
        shipped_by,
        items,
      );
      return reply.send(transfer);
    } catch (error) {
      return transferError(reply, error);
    }
  });

  // Transfer: Receive transfer
  fastify.post("/transfers/:transferId/receive", async (request, reply) => {
    const paramsSchema = z.object({
      transferId: z.string().uuid(),
    });

    const bodySchema = z.object({
      items: z
        .array(
          z.object({
            item_id: z.string().uuid(),
            quantity_received: z.number().int().min(0),
            variance_reason: z.string().trim().optional(),
          }),
        )
        .min(1),
    });

    const { transferId } = paramsSchema.parse(request.params);
    const { items } = bodySchema.parse(request.body);
    const received_by = (request.user as { id: string }).id;

    try {
      const transfer = await transferService.receiveTransfer(
        transferId,
        received_by,
        items,
      );
      return reply.send(transfer);
    } catch (error) {
      return transferError(reply, error);
    }
  });

  // Transfer: Cancel transfer
  fastify.post("/transfers/:transferId/cancel", async (request, reply) => {
    const schema = z.object({
      transferId: z.string().uuid(),
    });

    const { transferId } = schema.parse(request.params);

    try {
      const transfer = await transferService.cancelTransfer(transferId);
      return reply.send(transfer);
    } catch (error) {
      return transferError(reply, error);
    }
  });

  // Transfer: Update transfer item
  fastify.put("/transfers/items/:itemId", async (_request, reply) => {
    return reply.status(409).send({
      error: "Cancel and recreate a requested transfer to change its items",
    });
  });

  fastify.post(
    "/transfers/:transferId/resolve-variance",
    async (request, reply) => {
      const { transferId } = z
        .object({ transferId: z.string().uuid() })
        .parse(request.params);
      const { reason } = z
        .object({ reason: z.string().trim().min(1) })
        .parse(request.body);
      try {
        return await transferService.resolveVariance(
          transferId,
          (request.user as { id: string }).id,
          reason,
        );
      } catch (error) {
        return transferError(reply, error);
      }
    },
  );

  // Transfer: Get summary
  fastify.get("/transfers/summary", async (request, reply) => {
    const schema = z.object({
      store_id: z.string().uuid().optional(),
      from_store_id: z.string().uuid().optional(),
      to_store_id: z.string().uuid().optional(),
      status: z
        .enum([
          "REQUESTED",
          "APPROVED",
          "IN_TRANSIT",
          "COMPLETED",
          "CANCELLED",
          "REJECTED",
          "VARIANCE",
        ])
        .optional(),
      date_from: z.coerce.date().optional(),
      date_to: z.coerce.date().optional(),
    });

    const filters = schema.parse(request.query);

    try {
      const summary = await transferService.getTransferSummary(filters);
      return reply.send(summary);
    } catch {
      return reply
        .status(500)
        .send({ error: "Failed to get transfer summary" });
    }
  });
}
