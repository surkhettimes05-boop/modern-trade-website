import { getPool, query } from "../database/connection.js";

interface Receiving {
  id: string;
  receiving_number: string;
  po_id: string;
  supplier_id: string;
  store_id: string;
  warehouse_id: string;
  receiving_date: Date;
  received_by: string;
  status: string;
  has_discrepancies: boolean;
  discrepancy_notes: string;
  notes: string;
  metadata: any;
  created_at: Date;
  updated_at: Date;
}

interface ReceivingItem {
  id: string;
  receiving_id: string;
  po_item_id: string;
  product_id: string;
  quantity_ordered: number;
  quantity_received: number;
  quantity_accepted: number;
  quantity_rejected: number;
  quality_check_status: string;
  quality_check_notes: string;
  quality_checked_by: string;
  quality_checked_at: Date;
  batch_id: string;
  expiry_date: Date;
  manufacturing_date: Date;
  unit_price: number;
  line_total: number;
  discrepancy_type: string;
  discrepancy_quantity: number;
  discrepancy_notes: string;
  status: string;
  notes: string;
  metadata: any;
  created_at: Date;
  updated_at: Date;
}

export class ReceivingService {
  /**
   * Create receiving record
   */
  async createReceiving(receivingData: {
    po_id?: string;
    supplier_id: string;
    store_id?: string;
    warehouse_id?: string;
    received_by: string;
    notes?: string;
    metadata?: any;
  }): Promise<Receiving> {
    if (
      !receivingData.po_id ||
      !receivingData.store_id ||
      receivingData.warehouse_id
    ) {
      throw new Error("A store purchase order is required for receiving");
    }
    const po = await query(
      `SELECT id FROM purchase_orders WHERE id = $1 AND supplier_id = $2
        AND store_id = $3 AND approval_status = 'APPROVED'
        AND status IN ('SENT', 'ACKNOWLEDGED', 'PARTIAL_RECEIVED')`,
      [receivingData.po_id, receivingData.supplier_id, receivingData.store_id],
    );
    if (!po.rowCount)
      throw new Error("Purchase order is not approved for receiving");
    const receivingNumber = await this.generateReceivingNumber();

    const result = await query(
      `INSERT INTO receiving (
        receiving_number, po_id, supplier_id, store_id, warehouse_id,
        received_by, notes, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        receivingNumber,
        receivingData.po_id || null,
        receivingData.supplier_id,
        receivingData.store_id || null,
        receivingData.warehouse_id || null,
        receivingData.received_by,
        receivingData.notes || null,
        JSON.stringify(receivingData.metadata || {}),
      ],
    );

    return result.rows[0];
  }

  /**
   * Add receiving item
   */
  async addReceivingItem(itemData: {
    receiving_id: string;
    po_item_id?: string;
    product_id: string;
    quantity_ordered: number;
    quantity_received: number;
    quantity_accepted: number;
    quantity_rejected?: number;
    batch_id?: string;
    expiry_date?: Date;
    manufacturing_date?: Date;
    unit_price?: number;
    discrepancy_type?: string;
    discrepancy_quantity?: number;
    discrepancy_notes?: string;
    notes?: string;
    metadata?: any;
  }): Promise<ReceivingItem> {
    if (
      !itemData.po_item_id ||
      !Number.isInteger(itemData.quantity_received) ||
      !Number.isInteger(itemData.quantity_accepted) ||
      !Number.isInteger(itemData.quantity_rejected ?? 0) ||
      itemData.quantity_received <= 0 ||
      itemData.quantity_accepted < 0 ||
      (itemData.quantity_rejected ?? 0) < 0 ||
      itemData.quantity_accepted + (itemData.quantity_rejected ?? 0) !==
        itemData.quantity_received
    ) {
      throw new Error(
        "Received quantity must equal accepted plus rejected quantity",
      );
    }
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const receipt = await client.query(
        "SELECT po_id, status FROM receiving WHERE id = $1 FOR UPDATE",
        [itemData.receiving_id],
      );
      if (receipt.rows[0]?.status !== "IN_PROGRESS") {
        throw new Error("Receiving record is not open");
      }
      const match = await client.query(
        `SELECT quantity_ordered, unit_price FROM purchase_order_items
        WHERE po_id = $1 AND id = $2 AND product_id = $3`,
        [receipt.rows[0].po_id, itemData.po_item_id, itemData.product_id],
      );
      if (!match.rowCount)
        throw new Error("Purchase order item is not part of an open receipt");
      const unitPrice = Number(match.rows[0].unit_price);
      const lineTotal = unitPrice * itemData.quantity_accepted;
      const result = await client.query(
        `INSERT INTO receiving_items (
        receiving_id, po_item_id, product_id, quantity_ordered, quantity_received,
        quantity_accepted, quantity_rejected, batch_id, expiry_date, manufacturing_date,
        unit_price, line_total, discrepancy_type, discrepancy_quantity, discrepancy_notes,
        notes, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *`,
        [
          itemData.receiving_id,
          itemData.po_item_id || null,
          itemData.product_id,
          match.rows[0].quantity_ordered,
          itemData.quantity_received,
          itemData.quantity_accepted,
          itemData.quantity_rejected || 0,
          itemData.batch_id || null,
          itemData.expiry_date || null,
          itemData.manufacturing_date || null,
          unitPrice,
          lineTotal,
          itemData.discrepancy_type || null,
          itemData.discrepancy_quantity || 0,
          itemData.discrepancy_notes || null,
          itemData.notes || null,
          JSON.stringify(itemData.metadata || {}),
        ],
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
   * Get receiving by ID
   */
  async getReceiving(receivingId: string): Promise<Receiving | null> {
    const result = await query("SELECT * FROM receiving WHERE id = $1", [
      receivingId,
    ]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get receiving by number
   */
  async getReceivingByNumber(
    receivingNumber: string,
  ): Promise<Receiving | null> {
    const result = await query(
      "SELECT * FROM receiving WHERE receiving_number = $1",
      [receivingNumber],
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get receiving records with filters
   */
  async getReceivingList(filters: {
    po_id?: string;
    supplier_id?: string;
    store_id?: string;
    warehouse_id?: string;
    status?: string;
    date_from?: Date;
    date_to?: Date;
    limit?: number;
    offset?: number;
  }): Promise<Receiving[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.po_id) {
      conditions.push(`po_id = $${paramIndex}`);
      params.push(filters.po_id);
      paramIndex++;
    }

    if (filters.supplier_id) {
      conditions.push(`supplier_id = $${paramIndex}`);
      params.push(filters.supplier_id);
      paramIndex++;
    }

    if (filters.store_id) {
      conditions.push(`store_id = $${paramIndex}`);
      params.push(filters.store_id);
      paramIndex++;
    }

    if (filters.warehouse_id) {
      conditions.push(`warehouse_id = $${paramIndex}`);
      params.push(filters.warehouse_id);
      paramIndex++;
    }

    if (filters.status) {
      conditions.push(`status = $${paramIndex}`);
      params.push(filters.status);
      paramIndex++;
    }

    if (filters.date_from) {
      conditions.push(`receiving_date >= $${paramIndex}`);
      params.push(filters.date_from);
      paramIndex++;
    }

    if (filters.date_to) {
      conditions.push(`receiving_date <= $${paramIndex}`);
      params.push(filters.date_to);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limitClause = filters.limit ? `LIMIT ${filters.limit}` : "";
    const offsetClause = filters.offset ? `OFFSET ${filters.offset}` : "";

    const result = await query(
      `SELECT * FROM receiving ${whereClause} ORDER BY receiving_date DESC ${limitClause} ${offsetClause}`,
      params,
    );

    return result.rows;
  }

  /**
   * Get receiving items
   */
  async getReceivingItems(receivingId: string): Promise<ReceivingItem[]> {
    const result = await query(
      "SELECT * FROM receiving_items WHERE receiving_id = $1 ORDER BY id",
      [receivingId],
    );
    return result.rows;
  }

  /**
   * Complete receiving
   */
  async completeReceiving(receivingId: string): Promise<Receiving> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const receiptResult = await client.query(
        "SELECT * FROM receiving WHERE id = $1 FOR UPDATE",
        [receivingId],
      );
      const receipt = receiptResult.rows[0];
      if (!receipt) throw new Error("Receiving record not found");
      if (receipt.status === "COMPLETED") {
        await client.query("COMMIT");
        return receipt;
      }
      if (
        receipt.status !== "IN_PROGRESS" ||
        !receipt.po_id ||
        !receipt.store_id
      ) {
        throw new Error(
          "Only an open store purchase-order receipt can be completed",
        );
      }
      const poResult = await client.query(
        `SELECT * FROM purchase_orders WHERE id = $1 FOR UPDATE`,
        [receipt.po_id],
      );
      const po = poResult.rows[0];
      if (
        !po ||
        po.supplier_id !== receipt.supplier_id ||
        po.store_id !== receipt.store_id ||
        po.approval_status !== "APPROVED" ||
        !["SENT", "ACKNOWLEDGED", "PARTIAL_RECEIVED"].includes(po.status)
      ) {
        throw new Error("Purchase order is not approved for receiving");
      }
      const itemsResult = await client.query(
        "SELECT * FROM receiving_items WHERE receiving_id = $1 ORDER BY id FOR UPDATE",
        [receivingId],
      );
      if (!itemsResult.rowCount) throw new Error("Receiving has no items");
      let hasDiscrepancies = false;
      for (const item of itemsResult.rows) {
        const received = Number(item.quantity_received);
        const accepted = Number(item.quantity_accepted);
        const rejected = Number(item.quantity_rejected);
        if (
          !Number.isInteger(received) ||
          !Number.isInteger(accepted) ||
          !Number.isInteger(rejected) ||
          received <= 0 ||
          accepted < 0 ||
          rejected < 0 ||
          accepted + rejected !== received ||
          !item.po_item_id
        ) {
          throw new Error("Receiving item quantities are invalid");
        }
        const poItemResult = await client.query(
          "SELECT * FROM purchase_order_items WHERE id = $1 AND po_id = $2 FOR UPDATE",
          [item.po_item_id, receipt.po_id],
        );
        const poItem = poItemResult.rows[0];
        if (!poItem || poItem.product_id !== item.product_id) {
          throw new Error("Receiving item does not match the purchase order");
        }
        if (
          accepted > 0 &&
          (item.quality_check_status !== "PASSED" ||
            !item.batch_id ||
            !item.expiry_date)
        ) {
          throw new Error(
            "Accepted stock needs a passed quality check, batch, and expiry",
          );
        }
        if (rejected > 0 && !item.discrepancy_notes) {
          throw new Error("Rejected stock needs discrepancy notes");
        }
        const nextReceived = Number(poItem.quantity_received) + accepted;
        if (
          nextReceived > Number(poItem.quantity_ordered) &&
          item.discrepancy_type !== "OVERAGE"
        ) {
          throw new Error("Over receipt requires an overage discrepancy");
        }
        hasDiscrepancies ||=
          rejected > 0 ||
          Boolean(item.discrepancy_type) ||
          nextReceived > Number(poItem.quantity_ordered);
        if (accepted > 0) {
          await client
            .query(
              `INSERT INTO batch_inventory (store_id, product_id, batch_id, expiry_date, quantity, cost)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (store_id, product_id, batch_id) DO UPDATE
             SET quantity = batch_inventory.quantity + EXCLUDED.quantity,
                 updated_at = NOW()
             WHERE batch_inventory.expiry_date = EXCLUDED.expiry_date`,
              [
                receipt.store_id,
                item.product_id,
                item.batch_id,
                item.expiry_date,
                accepted,
                item.unit_price,
              ],
            )
            .then((result) => {
              if (!result.rowCount)
                throw new Error("Batch ID has a different expiry date");
            });
          await client.query(
            `INSERT INTO inventory_transactions (transaction_type, store_id, product_id,
              batch_id, quantity, unit_cost, total_cost, reference_id, reference_type,
              reason, performed_by)
             VALUES ('RECEIPT', $1, $2, $3, $4, $5, $6, $7, 'PURCHASE_RECEIPT', $8, $9)`,
            [
              receipt.store_id,
              item.product_id,
              item.batch_id,
              accepted,
              item.unit_price,
              item.line_total,
              receivingId,
              item.discrepancy_notes || "Purchase order receiving",
              receipt.received_by,
            ],
          );
        }
        await client.query(
          `UPDATE purchase_order_items SET quantity_received = quantity_received + $1,
             status = CASE WHEN quantity_received + $1 >= quantity_ordered
               THEN 'RECEIVED' ELSE 'ORDERED' END, updated_at = NOW() WHERE id = $2`,
          [accepted, poItem.id],
        );
      }
      const remaining = await client.query(
        `SELECT COUNT(*) FILTER (WHERE quantity_received < quantity_ordered) AS pending,
                COALESCE(SUM(quantity_received), 0) AS received
           FROM purchase_order_items WHERE po_id = $1`,
        [receipt.po_id],
      );
      await client.query(
        `UPDATE purchase_orders SET status = CASE WHEN $2::integer = 0 THEN 'RECEIVED'
           WHEN $3::numeric > 0 THEN 'PARTIAL_RECEIVED' ELSE status END,
           actual_delivery_date = CURRENT_DATE, updated_at = NOW() WHERE id = $1`,
        [
          receipt.po_id,
          Number(remaining.rows[0].pending),
          remaining.rows[0].received,
        ],
      );
      const result = await client.query(
        `UPDATE receiving SET status = 'COMPLETED', has_discrepancies = $2,
           updated_at = NOW() WHERE id = $1 RETURNING *`,
        [receivingId, hasDiscrepancies],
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
   * Cancel receiving
   */
  async cancelReceiving(receivingId: string): Promise<Receiving> {
    const result = await query(
      `UPDATE receiving 
       SET status = 'CANCELLED', updated_at = NOW()
       WHERE id = $1 AND status = 'IN_PROGRESS'
       RETURNING *`,
      [receivingId],
    );
    if (!result.rowCount)
      throw new Error("Only an open receipt can be cancelled");
    return result.rows[0];
  }

  /**
   * Perform quality check
   */
  async performQualityCheck(
    itemId: string,
    checkData: {
      quality_check_status: "PASSED" | "FAILED";
      quality_check_notes?: string;
      quality_checked_by: string;
    },
  ): Promise<ReceivingItem> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const parent = await client.query(
        `SELECT r.status FROM receiving_items ri JOIN receiving r ON r.id = ri.receiving_id
        WHERE ri.id = $1 FOR UPDATE OF r`,
        [itemId],
      );
      if (parent.rows[0]?.status !== "IN_PROGRESS") {
        throw new Error("Only open receiving items can be quality checked");
      }
      const result = await client.query(
        `UPDATE receiving_items
       SET quality_check_status = $1::varchar,
           quality_check_notes = $2,
           quality_checked_by = $3,
           quality_checked_at = NOW(),
           status = CASE WHEN $1::varchar = 'PASSED' THEN 'ACCEPTED' ELSE 'REJECTED' END,
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
        [
          checkData.quality_check_status,
          checkData.quality_check_notes || null,
          checkData.quality_checked_by,
          itemId,
        ],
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
   * Update receiving item
   */
  async updateReceivingItem(
    itemId: string,
    updates: {
      quantity_received?: number;
      quantity_accepted?: number;
      quantity_rejected?: number;
      batch_id?: string;
      expiry_date?: Date;
      manufacturing_date?: Date;
      unit_price?: number;
      discrepancy_type?: string;
      discrepancy_quantity?: number;
      discrepancy_notes?: string;
      notes?: string;
    },
  ): Promise<ReceivingItem> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const parent = await client.query(
        `SELECT r.status FROM receiving_items ri JOIN receiving r ON r.id = ri.receiving_id
        WHERE ri.id = $1 FOR UPDATE OF r`,
        [itemId],
      );
      if (parent.rows[0]?.status !== "IN_PROGRESS") {
        throw new Error("Only open receiving items can be updated");
      }
      const currentResult = await client.query(
        "SELECT * FROM receiving_items WHERE id = $1 FOR UPDATE",
        [itemId],
      );
      const current = currentResult.rows[0];
      const received =
        updates.quantity_received ?? Number(current.quantity_received);
      const accepted =
        updates.quantity_accepted ?? Number(current.quantity_accepted);
      const rejected =
        updates.quantity_rejected ?? Number(current.quantity_rejected);
      if (
        !Number.isInteger(received) ||
        !Number.isInteger(accepted) ||
        !Number.isInteger(rejected) ||
        received <= 0 ||
        accepted < 0 ||
        rejected < 0 ||
        accepted + rejected !== received
      ) {
        throw new Error(
          "Received quantity must equal accepted plus rejected quantity",
        );
      }
      if (updates.unit_price !== undefined) {
        throw new Error("Receiving cost is set by the approved purchase order");
      }
      const fields: string[] = [];
      const values: any[] = [];
      let paramIndex = 1;

      if (updates.quantity_received !== undefined) {
        fields.push(`quantity_received = $${paramIndex}`);
        values.push(updates.quantity_received);
        paramIndex++;
      }

      if (updates.quantity_accepted !== undefined) {
        fields.push(`quantity_accepted = $${paramIndex}`);
        values.push(updates.quantity_accepted);
        paramIndex++;
      }

      if (updates.quantity_rejected !== undefined) {
        fields.push(`quantity_rejected = $${paramIndex}`);
        values.push(updates.quantity_rejected);
        paramIndex++;
      }

      if (updates.batch_id !== undefined) {
        fields.push(`batch_id = $${paramIndex}`);
        values.push(updates.batch_id);
        paramIndex++;
      }

      if (updates.expiry_date !== undefined) {
        fields.push(`expiry_date = $${paramIndex}`);
        values.push(updates.expiry_date);
        paramIndex++;
      }

      if (updates.manufacturing_date !== undefined) {
        fields.push(`manufacturing_date = $${paramIndex}`);
        values.push(updates.manufacturing_date);
        paramIndex++;
      }

      if (updates.discrepancy_type !== undefined) {
        fields.push(`discrepancy_type = $${paramIndex}`);
        values.push(updates.discrepancy_type);
        paramIndex++;
      }

      if (updates.discrepancy_quantity !== undefined) {
        fields.push(`discrepancy_quantity = $${paramIndex}`);
        values.push(updates.discrepancy_quantity);
        paramIndex++;
      }

      if (updates.discrepancy_notes !== undefined) {
        fields.push(`discrepancy_notes = $${paramIndex}`);
        values.push(updates.discrepancy_notes);
        paramIndex++;
      }

      if (updates.notes !== undefined) {
        fields.push(`notes = $${paramIndex}`);
        values.push(updates.notes);
        paramIndex++;
      }

      if (fields.length === 0) {
        throw new Error("No fields to update");
      }

      // Recalculate line total if unit_price or quantity_accepted changed
      if (updates.quantity_accepted !== undefined) {
        fields.push(`line_total = unit_price * $${paramIndex}`);
        values.push(accepted);
        paramIndex++;
      }

      fields.push(`updated_at = NOW()`);
      values.push(itemId);

      const result = await client.query(
        `UPDATE receiving_items SET ${fields.join(", ")} WHERE id = $${paramIndex} RETURNING *`,
        values,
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
   * Get receiving summary
   */
  async getReceivingSummary(filters?: {
    supplier_id?: string;
    store_id?: string;
    warehouse_id?: string;
    date_from?: Date;
    date_to?: Date;
  }): Promise<any> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters?.supplier_id) {
      conditions.push(`supplier_id = $${paramIndex}`);
      params.push(filters.supplier_id);
      paramIndex++;
    }

    if (filters?.store_id) {
      conditions.push(`store_id = $${paramIndex}`);
      params.push(filters.store_id);
      paramIndex++;
    }

    if (filters?.warehouse_id) {
      conditions.push(`warehouse_id = $${paramIndex}`);
      params.push(filters.warehouse_id);
      paramIndex++;
    }

    if (filters?.date_from) {
      conditions.push(`receiving_date >= $${paramIndex}`);
      params.push(filters.date_from);
      paramIndex++;
    }

    if (filters?.date_to) {
      conditions.push(`receiving_date <= $${paramIndex}`);
      params.push(filters.date_to);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await query(
      `SELECT 
        COUNT(*) as total_receiving,
        COUNT(*) FILTER (WHERE status = 'IN_PROGRESS') as in_progress,
        COUNT(*) FILTER (WHERE status = 'COMPLETED') as completed,
        COUNT(*) FILTER (WHERE status = 'CANCELLED') as cancelled,
        COUNT(*) FILTER (WHERE has_discrepancies = TRUE) as with_discrepancies
      FROM receiving ${whereClause}`,
      params,
    );

    return result.rows[0];
  }

  /**
   * Generate receiving number
   */
  private async generateReceivingNumber(): Promise<string> {
    const result = await query("SELECT generate_receiving_number() as number");
    return result.rows[0].number;
  }
}
