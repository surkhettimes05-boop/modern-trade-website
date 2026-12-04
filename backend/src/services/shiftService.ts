import { getPool, query } from "../database/connection.js";

interface Shift {
  id: string;
  shift_number: string;
  store_id: string;
  device_id: string;
  opened_by: string;
  closed_by: string;
  opened_at: Date;
  closed_at: Date;
  opening_cash: number;
  closing_cash: number;
  expected_cash: number;
  cash_variance: number;
  status: string;
  transaction_count: number;
  gross_sales: number;
  net_sales: number;
  total_discounts: number;
  points_earned: number;
  points_redeemed: number;
  notes: string;
  metadata: any;
  created_at: Date;
  updated_at: Date;
}

export class ShiftService {
  /**
   * Open shift
   */
  async openShift(shiftData: {
    store_id: string;
    device_id?: string;
    opened_by: string;
    opening_cash: number;
    notes?: string;
    metadata?: any;
  }): Promise<Shift> {
    if (!Number.isFinite(shiftData.opening_cash) || shiftData.opening_cash < 0 ||
        Math.abs(shiftData.opening_cash * 100 - Math.round(shiftData.opening_cash * 100)) > 1e-7)
      throw new Error("A two-decimal opening cash count is required");
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`shift:${shiftData.store_id}`]);
      const open = await client.query("SELECT id FROM shifts WHERE store_id = $1 AND status = 'OPEN' LIMIT 1", [shiftData.store_id]);
      if (open.rows.length) throw new Error("An open cash shift already exists for this store");
      const shiftNumber = `SHIFT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await client.query(
        `INSERT INTO shifts (
          shift_number, store_id, device_id, opened_by, opened_at,
          opening_cash, status, notes, metadata
        ) VALUES ($1, $2, $3, $4, NOW(), $5, $6, $7, $8)
        RETURNING *`,
        [
          shiftNumber,
          shiftData.store_id,
          shiftData.device_id || null,
          shiftData.opened_by,
          shiftData.opening_cash,
          "OPEN",
          shiftData.notes || null,
          JSON.stringify(shiftData.metadata || {}),
        ],
      );

      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Get shift by ID
   */
  async getShift(shiftId: string): Promise<Shift | null> {
    const result = await query("SELECT * FROM shifts WHERE id = $1", [shiftId]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get shift by number
   */
  async getShiftByNumber(shiftNumber: string): Promise<Shift | null> {
    const result = await query("SELECT * FROM shifts WHERE shift_number = $1", [
      shiftNumber,
    ]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get shifts with filters
   */
  async getShifts(filters: {
    store_id?: string;
    device_id?: string;
    status?: string;
    opened_by?: string;
    date_from?: Date;
    date_to?: Date;
    limit?: number;
    offset?: number;
  }): Promise<Shift[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.store_id) {
      conditions.push(`store_id = $${paramIndex}`);
      params.push(filters.store_id);
      paramIndex++;
    }

    if (filters.device_id) {
      conditions.push(`device_id = $${paramIndex}`);
      params.push(filters.device_id);
      paramIndex++;
    }

    if (filters.status) {
      conditions.push(`status = $${paramIndex}`);
      params.push(filters.status);
      paramIndex++;
    }

    if (filters.opened_by) {
      conditions.push(`opened_by = $${paramIndex}`);
      params.push(filters.opened_by);
      paramIndex++;
    }

    if (filters.date_from) {
      conditions.push(`opened_at >= $${paramIndex}`);
      params.push(filters.date_from);
      paramIndex++;
    }

    if (filters.date_to) {
      conditions.push(`opened_at <= $${paramIndex}`);
      params.push(filters.date_to);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limitClause = filters.limit ? `LIMIT ${filters.limit}` : "";
    const offsetClause = filters.offset ? `OFFSET ${filters.offset}` : "";

    const result = await query(
      `SELECT * FROM shifts ${whereClause} ORDER BY opened_at DESC ${limitClause} ${offsetClause}`,
      params,
    );

    return result.rows;
  }

  /**
   * Get open shift for store/device
   */
  async getOpenShift(
    storeId: string,
    deviceId?: string,
  ): Promise<Shift | null> {
    const conditions: string[] = ["store_id = $1", "status = $2"];
    const params: any[] = [storeId, "OPEN"];
    let paramIndex = 3;

    if (deviceId) {
      conditions.push(`device_id = $${paramIndex}`);
      params.push(deviceId);
    }

    const result = await query(
      `SELECT * FROM shifts WHERE ${conditions.join(" AND ")} ORDER BY opened_at DESC LIMIT 1`,
      params,
    );

    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Close shift
   */
  async closeShift(
    shiftId: string,
    closeData: {
      closed_by: string;
      closing_cash: number;
      notes?: string;
    },
  ): Promise<Shift> {
    if (!Number.isFinite(closeData.closing_cash) || closeData.closing_cash < 0 ||
        Math.abs(closeData.closing_cash * 100 - Math.round(closeData.closing_cash * 100)) > 1e-7)
      throw new Error("A two-decimal closing cash count is required");
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const shift = await client.query("SELECT id, status FROM shifts WHERE id = $1 FOR UPDATE", [shiftId]);
      if (!shift.rows[0]) throw new Error("Shift not found");
      if (shift.rows[0].status !== "OPEN") throw new Error("Only an open shift can be closed");
      const totals = await client.query(
        `SELECT COUNT(*)::int AS sale_count,
                COALESCE(SUM(total_amount), 0)::numeric AS sales,
                COALESCE(SUM(discount_amount), 0)::numeric AS discounts
           FROM sales WHERE shift_id = $1 AND sale_status = 'COMPLETED'`,
        [shiftId],
      );
      const result = await client.query(
        `UPDATE shifts SET status = 'CLOSED', closed_by = $1, closed_at = NOW(),
                           closing_cash = $2::numeric,
                           expected_cash = COALESCE(opening_cash, 0) + $3::numeric,
                           cash_variance = $2::numeric - (COALESCE(opening_cash, 0) + $3::numeric),
                           transaction_count = $4, gross_sales = $3::numeric,
                           net_sales = $3::numeric, total_discounts = $5::numeric,
                           notes = COALESCE($6, notes), updated_at = NOW()
          WHERE id = $7 RETURNING *`,
        [closeData.closed_by, closeData.closing_cash, totals.rows[0].sales,
         totals.rows[0].sale_count, totals.rows[0].discounts, closeData.notes || null, shiftId],
      );
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Void shift
   */
  async voidShift(shiftId: string): Promise<Shift> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const shift = await client.query("SELECT id, status FROM shifts WHERE id = $1 FOR UPDATE", [shiftId]);
      if (!shift.rows[0]) throw new Error("Shift not found");
      if (shift.rows[0].status !== "OPEN") throw new Error("Only an open shift can be voided");
      const sales = await client.query("SELECT 1 FROM sales WHERE shift_id = $1 AND sale_status = 'COMPLETED' LIMIT 1", [shiftId]);
      if (sales.rows.length) throw new Error("A shift with completed sales cannot be voided");
      const result = await client.query(
        "UPDATE shifts SET status = 'VOIDED', updated_at = NOW() WHERE id = $1 RETURNING *",
        [shiftId],
      );
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Update shift summary
   */
  async updateShiftSummary(shiftId: string): Promise<Shift> {
    // Calculate shift totals from sales
    const result = await query(
      `UPDATE shifts 
       SET transaction_count = COALESCE((
         SELECT COUNT(*) FROM sales 
         WHERE shift_id = $1 AND sale_status = 'COMPLETED'
       ), 0),
       gross_sales = COALESCE((
         SELECT COALESCE(SUM(total_amount), 0) FROM sales
         WHERE shift_id = $1 AND sale_status = 'COMPLETED'
       ), 0),
       net_sales = COALESCE((
         SELECT COALESCE(SUM(total_amount), 0) FROM sales
         WHERE shift_id = $1 AND sale_status = 'COMPLETED'
       ), 0),
       total_discounts = COALESCE((
         SELECT COALESCE(SUM(discount_amount), 0) FROM sales 
         WHERE shift_id = $1 AND sale_status = 'COMPLETED'
       ), 0),
       points_earned = COALESCE((
         SELECT COALESCE(SUM(points_earned), 0) FROM sales 
         WHERE shift_id = $1 AND sale_status = 'COMPLETED'
       ), 0),
       points_redeemed = COALESCE((
         SELECT COALESCE(SUM(points_redeemed), 0) FROM sales 
         WHERE shift_id = $1 AND sale_status = 'COMPLETED'
       ), 0),
       updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [shiftId],
    );

    return result.rows[0];
  }

  /**
   * Update shift
   */
  async updateShift(
    shiftId: string,
    updates: {
      notes?: string;
      metadata?: any;
    },
  ): Promise<Shift> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (updates.notes !== undefined) {
      fields.push(`notes = $${paramIndex}`);
      values.push(updates.notes);
      paramIndex++;
    }

    if (updates.metadata !== undefined) {
      fields.push(`metadata = $${paramIndex}`);
      values.push(JSON.stringify(updates.metadata));
      paramIndex++;
    }

    if (fields.length === 0) {
      throw new Error("No fields to update");
    }

    fields.push(`updated_at = NOW()`);
    values.push(shiftId);

    const result = await query(
      `UPDATE shifts SET ${fields.join(", ")} WHERE id = $${paramIndex} RETURNING *`,
      values,
    );

    return result.rows[0];
  }

  /**
   * Get shift summary
   */
  async getShiftSummary(filters?: {
    store_id?: string;
    device_id?: string;
    date_from?: Date;
    date_to?: Date;
  }): Promise<any> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters?.store_id) {
      conditions.push(`store_id = $${paramIndex}`);
      params.push(filters.store_id);
      paramIndex++;
    }

    if (filters?.device_id) {
      conditions.push(`device_id = $${paramIndex}`);
      params.push(filters.device_id);
      paramIndex++;
    }

    if (filters?.date_from) {
      conditions.push(`opened_at >= $${paramIndex}`);
      params.push(filters.date_from);
      paramIndex++;
    }

    if (filters?.date_to) {
      conditions.push(`opened_at <= $${paramIndex}`);
      params.push(filters.date_to);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await query(
      `SELECT 
        COUNT(*) as total_shifts,
        COUNT(*) FILTER (WHERE status = 'OPEN') as open_shifts,
        COUNT(*) FILTER (WHERE status = 'CLOSED') as closed_shifts,
        COUNT(*) FILTER (WHERE status = 'VOIDED') as voided_shifts,
        SUM(gross_sales) as total_gross_sales,
        SUM(net_sales) as total_net_sales,
        SUM(total_discounts) as total_discounts,
        SUM(cash_variance) as total_cash_variance,
        COUNT(*) FILTER (WHERE ABS(cash_variance) > 0) as shifts_with_variance
      FROM shifts ${whereClause}`,
      params,
    );

    return result.rows[0];
  }

}
