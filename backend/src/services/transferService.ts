import { randomUUID } from "node:crypto";
import { getPool, query } from "../database/connection.js";

interface InventoryTransfer {
  id: string;
  transfer_number: string;
  from_store_id: string;
  to_store_id: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  status: string;
  requested_by: string;
  approved_by: string;
  approved_at: Date;
  shipped_by: string;
  shipped_at: Date;
  received_by: string;
  received_at: Date;
  notes: string;
  metadata: any;
  created_at: Date;
  updated_at: Date;
}

interface TransferItem {
  id: string;
  transfer_id: string;
  product_id: string;
  batch_id: string;
  expiry_date: Date;
  quantity_requested: number;
  quantity_shipped: number;
  quantity_received: number;
  unit_cost: number;
  status: string;
  notes: string;
  metadata: any;
  created_at: Date;
  updated_at: Date;
}

export class TransferService {
  /**
   * Create transfer request
   */
  async createTransferRequest(transferData: {
    from_store_id: string;
    to_store_id: string;
    from_warehouse_id?: string;
    to_warehouse_id?: string;
    items: Array<{
      product_id: string;
      batch_id?: string;
      expiry_date?: Date;
      quantity_requested: number;
      unit_cost?: number;
      notes?: string;
    }>;
    notes?: string;
    metadata?: any;
    requested_by: string;
  }): Promise<InventoryTransfer> {
    if (
      transferData.from_store_id === transferData.to_store_id ||
      transferData.from_warehouse_id ||
      transferData.to_warehouse_id ||
      !transferData.items.length
    ) {
      throw new Error(
        "Transfers require two different stores and at least one item",
      );
    }
    const seen = new Set<string>();
    const transferNumber = `TRF-${randomUUID()}`;
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const stores = await client.query(
        "SELECT id, organization_id FROM stores WHERE id = ANY($1::uuid[]) AND status = 'PUBLISHED'",
        [[transferData.from_store_id, transferData.to_store_id]],
      );
      if (stores.rowCount !== 2)
        throw new Error("Both transfer stores must be active");
      if (stores.rows[0].organization_id !== stores.rows[1].organization_id)
        throw new Error("Transfer stores must belong to one organization");
      const prepared = [];
      for (const item of transferData.items) {
        if (
          !item.batch_id ||
          !Number.isInteger(item.quantity_requested) ||
          item.quantity_requested <= 0 ||
          seen.has(`${item.product_id}:${item.batch_id}`)
        ) {
          throw new Error(
            "Transfer items require a unique batch and whole positive quantity",
          );
        }
        seen.add(`${item.product_id}:${item.batch_id}`);
        const stock = await client.query(
          `SELECT expiry_date, COALESCE(cost, unit_cost, 0) AS unit_cost
           FROM batch_inventory WHERE store_id = $1 AND product_id = $2
             AND batch_id = $3 AND quantity > 0
             AND expiry_date > (NOW() AT TIME ZONE 'Asia/Kathmandu')::date`,
          [transferData.from_store_id, item.product_id, item.batch_id],
        );
        if (!stock.rowCount || !stock.rows[0].expiry_date) {
          throw new Error("Source batch is unavailable or has no expiry date");
        }
        prepared.push({
          ...item,
          expiry_date: stock.rows[0].expiry_date,
          unit_cost: stock.rows[0].unit_cost,
        });
      }
      const result = await client.query(
        `INSERT INTO inventory_transfers (
        transfer_number, from_store_id, to_store_id, from_warehouse_id, to_warehouse_id,
        status, notes, metadata, requested_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
        [
          transferNumber,
          transferData.from_store_id,
          transferData.to_store_id,
          null,
          null,
          "REQUESTED",
          transferData.notes || null,
          JSON.stringify(transferData.metadata || {}),
          transferData.requested_by,
        ],
      );

      const transfer = result.rows[0];

      // Add transfer items
      for (const item of prepared) {
        await client.query(
          `INSERT INTO inventory_transfer_items (
          transfer_id, product_id, batch_id, expiry_date, quantity_requested,
          unit_cost, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            transfer.id,
            item.product_id,
            item.batch_id,
            item.expiry_date,
            item.quantity_requested,
            item.unit_cost,
            item.notes || null,
          ],
        );
      }

      await client.query("COMMIT");
      return transfer;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Get transfer by ID
   */
  async getTransfer(transferId: string): Promise<InventoryTransfer | null> {
    const result = await query(
      "SELECT * FROM inventory_transfers WHERE id = $1",
      [transferId],
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get transfer by number
   */
  async getTransferByNumber(
    transferNumber: string,
  ): Promise<InventoryTransfer | null> {
    const result = await query(
      "SELECT * FROM inventory_transfers WHERE transfer_number = $1",
      [transferNumber],
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get transfers with filters
   */
  async getTransfers(filters: {
    store_id?: string;
    from_store_id?: string;
    to_store_id?: string;
    from_warehouse_id?: string;
    to_warehouse_id?: string;
    status?: string;
    date_from?: Date;
    date_to?: Date;
    limit?: number;
    offset?: number;
  }): Promise<InventoryTransfer[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.store_id) {
      conditions.push(
        `(from_store_id = $${paramIndex} OR to_store_id = $${paramIndex})`,
      );
      params.push(filters.store_id);
      paramIndex++;
    }

    if (filters.from_store_id) {
      conditions.push(`from_store_id = $${paramIndex}`);
      params.push(filters.from_store_id);
      paramIndex++;
    }

    if (filters.to_store_id) {
      conditions.push(`to_store_id = $${paramIndex}`);
      params.push(filters.to_store_id);
      paramIndex++;
    }

    if (filters.from_warehouse_id) {
      conditions.push(`from_warehouse_id = $${paramIndex}`);
      params.push(filters.from_warehouse_id);
      paramIndex++;
    }

    if (filters.to_warehouse_id) {
      conditions.push(`to_warehouse_id = $${paramIndex}`);
      params.push(filters.to_warehouse_id);
      paramIndex++;
    }

    if (filters.status) {
      conditions.push(`status = $${paramIndex}`);
      params.push(filters.status);
      paramIndex++;
    }

    if (filters.date_from) {
      conditions.push(`created_at >= $${paramIndex}`);
      params.push(filters.date_from);
      paramIndex++;
    }

    if (filters.date_to) {
      conditions.push(`created_at <= $${paramIndex}`);
      params.push(filters.date_to);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limitClause = filters.limit ? `LIMIT ${filters.limit}` : "";
    const offsetClause = filters.offset ? `OFFSET ${filters.offset}` : "";

    const result = await query(
      `SELECT * FROM inventory_transfers ${whereClause} ORDER BY created_at DESC ${limitClause} ${offsetClause}`,
      params,
    );

    return result.rows;
  }

  /**
   * Get transfer items
   */
  async getTransferItems(transferId: string): Promise<TransferItem[]> {
    const result = await query(
      `SELECT i.*, p.name_en AS product_name FROM inventory_transfer_items i
       LEFT JOIN products p ON p.id = i.product_id
       WHERE i.transfer_id = $1 ORDER BY i.id`,
      [transferId],
    );
    return result.rows;
  }

  async getSourceBatches(storeId: string) {
    const result = await query(
      `SELECT bi.product_id, p.name_en AS product_name, bi.batch_id, bi.expiry_date,
              bi.quantity FROM batch_inventory bi
       JOIN products p ON p.id = bi.product_id
       WHERE bi.store_id = $1 AND bi.quantity > 0
         AND bi.expiry_date > (NOW() AT TIME ZONE 'Asia/Kathmandu')::date
       ORDER BY p.name_en, bi.expiry_date LIMIT 200`,
      [storeId],
    );
    return result.rows;
  }

  /**
   * Approve transfer
   */
  async approveTransfer(
    transferId: string,
    approvedBy: string,
  ): Promise<InventoryTransfer> {
    const result = await query(
      `UPDATE inventory_transfers 
       SET status = 'APPROVED',
           approved_by = $1,
           approved_at = NOW(),
           updated_at = NOW()
       WHERE id = $2 AND status = 'REQUESTED'
       RETURNING *`,
      [approvedBy, transferId],
    );

    if (!result.rowCount)
      throw new Error("Only a requested transfer can be approved");
    return result.rows[0];
  }

  /**
   * Reject transfer
   */
  async rejectTransfer(
    transferId: string,
    approvedBy: string,
    notes?: string,
  ): Promise<InventoryTransfer> {
    const result = await query(
      `UPDATE inventory_transfers 
       SET status = 'REJECTED',
           approved_by = $1,
           approved_at = NOW(),
           notes = COALESCE($2, notes),
           updated_at = NOW()
       WHERE id = $3 AND status = 'REQUESTED'
       RETURNING *`,
      [approvedBy, notes, transferId],
    );

    if (!result.rowCount)
      throw new Error("Only a requested transfer can be rejected");
    return result.rows[0];
  }

  /**
   * Ship transfer
   */
  async shipTransfer(
    transferId: string,
    shippedBy: string,
    items: Array<{ item_id: string; quantity_shipped: number }>,
  ): Promise<InventoryTransfer> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const transferResult = await client.query(
        "SELECT * FROM inventory_transfers WHERE id = $1 FOR UPDATE",
        [transferId],
      );
      const transfer = transferResult.rows[0];
      if (!transfer) throw new Error("Transfer not found");
      if (transfer.status === "IN_TRANSIT") {
        await client.query("COMMIT");
        return transfer;
      }
      if (transfer.status !== "APPROVED") {
        throw new Error("Only an approved transfer can be dispatched");
      }
      const lines = await client.query(
        "SELECT * FROM inventory_transfer_items WHERE transfer_id = $1 ORDER BY id FOR UPDATE",
        [transferId],
      );
      if (!lines.rowCount) throw new Error("Transfer has no items");
      const requested = new Map(
        items.map((item) => [item.item_id, item.quantity_shipped]),
      );
      if (
        requested.size !== lines.rowCount ||
        items.length !== lines.rowCount ||
        lines.rows.some((line) => !requested.has(line.id))
      ) {
        throw new Error("Dispatch must count every transfer item exactly once");
      }
      for (const line of lines.rows) {
        const quantity = Number(requested.get(line.id));
        if (
          !Number.isInteger(quantity) ||
          quantity <= 0 ||
          quantity > Number(line.quantity_requested) ||
          !line.batch_id
        ) {
          throw new Error("Dispatch quantity is invalid");
        }
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `${line.product_id}:${transfer.from_store_id}`,
        ]);
        const stock = await client.query(
          `SELECT id, quantity, expiry_date,
             expiry_date <= (NOW() AT TIME ZONE 'Asia/Kathmandu')::date AS expired
             FROM batch_inventory
            WHERE store_id = $1 AND product_id = $2 AND batch_id = $3 FOR UPDATE`,
          [transfer.from_store_id, line.product_id, line.batch_id],
        );
        if (
          !stock.rowCount ||
          !stock.rows[0].expiry_date ||
          stock.rows[0].expired ||
          Number(stock.rows[0].quantity) < quantity
        ) {
          throw new Error("Source batch is expired or has insufficient stock");
        }
        const reserved = await client.query(
          `SELECT COALESCE(SUM(quantity), 0) AS quantity FROM stock_reservations
            WHERE store_id = $1 AND product_id = $2 AND status = 'ACTIVE'
              AND (order_id IS NOT NULL OR expires_at > NOW())`,
          [transfer.from_store_id, line.product_id],
        );
        const available = await client.query(
          "SELECT COALESCE(SUM(quantity), 0) AS quantity FROM batch_inventory WHERE store_id = $1 AND product_id = $2 AND expiry_date > (NOW() AT TIME ZONE 'Asia/Kathmandu')::date",
          [transfer.from_store_id, line.product_id],
        );
        if (
          Number(available.rows[0].quantity) -
            Number(reserved.rows[0].quantity) <
          quantity
        ) {
          throw new Error("Insufficient unreserved stock for dispatch");
        }
        await client.query(
          "UPDATE batch_inventory SET quantity = quantity - $1, updated_at = NOW() WHERE id = $2",
          [quantity, stock.rows[0].id],
        );
        await client.query(
          `INSERT INTO inventory_transactions (transaction_type, store_id, product_id,
             batch_id, quantity, unit_cost, total_cost, reference_id, reference_type,
             reason, performed_by)
           VALUES ('TRANSFER_OUT', $1, $2, $3, $4, $5, $6, $7, 'STORE_TRANSFER',
             'Transfer dispatched', $8)`,
          [
            transfer.from_store_id,
            line.product_id,
            line.batch_id,
            -quantity,
            line.unit_cost,
            Number(line.unit_cost) * quantity,
            transferId,
            shippedBy,
          ],
        );
        await client.query(
          "UPDATE inventory_transfer_items SET quantity_shipped = $1, status = 'SHIPPED', updated_at = NOW() WHERE id = $2",
          [quantity, line.id],
        );
      }
      const result = await client.query(
        `UPDATE inventory_transfers SET status = 'IN_TRANSIT', shipped_by = $2,
           shipped_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
        [transferId, shippedBy],
      );
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Receive transfer
   */
  async receiveTransfer(
    transferId: string,
    receivedBy: string,
    items: Array<{
      item_id: string;
      quantity_received: number;
      variance_reason?: string;
    }>,
  ): Promise<InventoryTransfer> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const transferResult = await client.query(
        "SELECT * FROM inventory_transfers WHERE id = $1 FOR UPDATE",
        [transferId],
      );
      const transfer = transferResult.rows[0];
      if (!transfer) throw new Error("Transfer not found");
      if (["COMPLETED", "VARIANCE"].includes(transfer.status)) {
        await client.query("COMMIT");
        return transfer;
      }
      if (transfer.status !== "IN_TRANSIT") {
        throw new Error("Only an in-transit transfer can be received");
      }
      const lines = await client.query(
        "SELECT * FROM inventory_transfer_items WHERE transfer_id = $1 ORDER BY id FOR UPDATE",
        [transferId],
      );
      const counted = new Map(items.map((item) => [item.item_id, item]));
      if (
        counted.size !== lines.rowCount ||
        items.length !== lines.rowCount ||
        lines.rows.some((line) => !counted.has(line.id))
      ) {
        throw new Error("Receipt must count every transfer item exactly once");
      }
      let hasVariance = false;
      for (const line of lines.rows) {
        const entry = counted.get(line.id);
        const quantity = Number(entry?.quantity_received);
        const shipped = Number(line.quantity_shipped);
        const reason = entry?.variance_reason?.trim();
        if (
          !Number.isInteger(quantity) ||
          quantity < 0 ||
          quantity > shipped ||
          shipped <= 0
        ) {
          throw new Error("Transfer receipt quantity is invalid");
        }
        if (quantity < shipped && !reason) {
          throw new Error("A transfer shortage requires a variance reason");
        }
        if (quantity > 0) {
          const batch = await client.query(
            `INSERT INTO batch_inventory (store_id, product_id, batch_id,
               expiry_date, quantity, cost)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (store_id, product_id, batch_id) DO UPDATE
             SET quantity = batch_inventory.quantity + EXCLUDED.quantity,
                 updated_at = NOW()
             WHERE batch_inventory.expiry_date = EXCLUDED.expiry_date`,
            [
              transfer.to_store_id,
              line.product_id,
              line.batch_id,
              line.expiry_date,
              quantity,
              line.unit_cost,
            ],
          );
          if (!batch.rowCount)
            throw new Error("Destination batch has a different expiry date");
          await client.query(
            `INSERT INTO inventory_transactions (transaction_type, store_id, product_id,
               batch_id, quantity, unit_cost, total_cost, reference_id, reference_type,
               reason, performed_by)
             VALUES ('TRANSFER_IN', $1, $2, $3, $4, $5, $6, $7,
               'STORE_TRANSFER', 'Transfer received', $8)`,
            [
              transfer.to_store_id,
              line.product_id,
              line.batch_id,
              quantity,
              line.unit_cost,
              Number(line.unit_cost) * quantity,
              transferId,
              receivedBy,
            ],
          );
        }
        if (quantity < shipped) {
          hasVariance = true;
        }
        await client.query(
          `UPDATE inventory_transfer_items SET quantity_received = $1,
             status = 'RECEIVED', notes = COALESCE($2, notes),
             metadata = COALESCE(metadata, '{}'::jsonb) ||
               jsonb_build_object('variance_quantity', $3::integer,
                 'variance_reason', $2::text),
             updated_at = NOW() WHERE id = $4`,
          [quantity, reason || null, shipped - quantity, line.id],
        );
      }
      const result = await client.query(
        `UPDATE inventory_transfers SET status = $2, received_by = $3,
           received_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
        [transferId, hasVariance ? "VARIANCE" : "COMPLETED", receivedBy],
      );
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Cancel transfer
   */
  async cancelTransfer(transferId: string): Promise<InventoryTransfer> {
    const result = await query(
      `UPDATE inventory_transfers 
       SET status = 'CANCELLED', updated_at = NOW()
       WHERE id = $1 AND status IN ('REQUESTED', 'APPROVED')
       RETURNING *`,
      [transferId],
    );
    if (!result.rowCount)
      throw new Error("A dispatched transfer cannot be cancelled");
    return result.rows[0];
  }

  async resolveVariance(
    transferId: string,
    approvedBy: string,
    reason: string,
  ): Promise<InventoryTransfer> {
    if (!reason.trim())
      throw new Error("Variance resolution requires a reason");
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const transfer = await client.query(
        "SELECT status FROM inventory_transfers WHERE id = $1 FOR UPDATE",
        [transferId],
      );
      if (transfer.rows[0]?.status !== "VARIANCE") {
        throw new Error("Only a transfer variance can be resolved");
      }
      const result = await client.query(
        `UPDATE inventory_transfers SET status = 'COMPLETED', updated_at = NOW(),
           metadata = COALESCE(metadata, '{}'::jsonb) ||
             jsonb_build_object('variance_resolution', jsonb_build_object(
               'approved_by', $2::text, 'reason', $3::text,
               'approved_at', NOW())) WHERE id = $1 RETURNING *`,
        [transferId, approvedBy, reason.trim()],
      );
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Get transfer summary
   */
  async getTransferSummary(filters?: {
    store_id?: string;
    from_store_id?: string;
    to_store_id?: string;
    status?: string;
    date_from?: Date;
    date_to?: Date;
  }): Promise<any> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters?.store_id) {
      conditions.push(
        `(from_store_id = $${paramIndex} OR to_store_id = $${paramIndex})`,
      );
      params.push(filters.store_id);
      paramIndex++;
    }

    if (filters?.from_store_id) {
      conditions.push(`from_store_id = $${paramIndex}`);
      params.push(filters.from_store_id);
      paramIndex++;
    }

    if (filters?.to_store_id) {
      conditions.push(`to_store_id = $${paramIndex}`);
      params.push(filters.to_store_id);
      paramIndex++;
    }

    if (filters?.status) {
      conditions.push(`status = $${paramIndex}`);
      params.push(filters.status);
      paramIndex++;
    }

    if (filters?.date_from) {
      conditions.push(`created_at >= $${paramIndex}`);
      params.push(filters.date_from);
      paramIndex++;
    }

    if (filters?.date_to) {
      conditions.push(`created_at <= $${paramIndex}`);
      params.push(filters.date_to);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await query(
      `SELECT 
        COUNT(*) as total_transfers,
        COUNT(*) FILTER (WHERE status = 'REQUESTED') as requested,
        COUNT(*) FILTER (WHERE status = 'APPROVED') as approved,
        COUNT(*) FILTER (WHERE status = 'IN_TRANSIT') as in_transit,
        COUNT(*) FILTER (WHERE status = 'COMPLETED') as completed,
        COUNT(*) FILTER (WHERE status = 'VARIANCE') as variance,
        COUNT(*) FILTER (WHERE status = 'CANCELLED') as cancelled,
        COUNT(*) FILTER (WHERE status = 'REJECTED') as rejected
      FROM inventory_transfers ${whereClause}`,
      params,
    );

    return result.rows[0];
  }
}
