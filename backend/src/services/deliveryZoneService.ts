import { query } from "../database/connection.js";

interface DeliveryZone {
  id: string;
  zone_name: string;
  store_id: string;
  zone_type: string;
  included_municipalities: number[];
  included_wards: number[];
  excluded_areas: string[];
  base_fee: number;
  surcharge: number;
  free_delivery_threshold: number;
  minimum_order_value: number;
  estimated_delivery_hours: number;
  delivery_time_slots: any;
  is_active: boolean;
  effective_date: Date;
  expiry_date: Date;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  metadata: any;
}

export class DeliveryZoneService {
  /**
   * Resolve the first open, published store whose active zones serve this
   * municipality/ward. Store name and ID form the explicit V1 tie-breaker;
   * inventory is deliberately not part of serviceability assignment.
   */
  async resolveFulfillmentStore(addressData: {
    municipality_id: number;
    ward_id: number;
    order_value?: number;
  }): Promise<{
    serviceable: boolean;
    fulfillment_store_id: string | null;
    delivery_fee: number | null;
    estimated_delivery_hours: number | null;
    delivery_quote: any | null;
    reason: string | null;
  }> {
    const stores = await query(
      `SELECT id
         FROM stores
        WHERE status = 'PUBLISHED'
          AND is_temporarily_closed = FALSE
        ORDER BY lower(name_en), id`,
    );

    for (const store of stores.rows) {
      const quote = await this.getDeliveryQuote({
        municipality_id: addressData.municipality_id,
        ward_id: addressData.ward_id,
        store_id: store.id,
        order_value: addressData.order_value ?? 0,
      });
      if (quote.serviceable) {
        return {
          serviceable: true,
          fulfillment_store_id: store.id,
          delivery_fee: Number(quote.delivery_fee || 0),
          estimated_delivery_hours:
            quote.estimated_delivery_hours == null
              ? null
              : Number(quote.estimated_delivery_hours),
          delivery_quote: quote,
          reason: null,
        };
      }
    }

    return {
      serviceable: false,
      fulfillment_store_id: null,
      delivery_fee: null,
      estimated_delivery_hours: null,
      delivery_quote: null,
      reason: "OUTSIDE_SERVICE_AREA",
    };
  }

  /** Deterministic backend choice used for legacy pickup checkout requests. */
  async getDefaultOpenStoreId(): Promise<string | null> {
    const result = await query(
      `SELECT id
         FROM stores
        WHERE status = 'PUBLISHED'
          AND is_temporarily_closed = FALSE
        ORDER BY lower(name_en), id
        LIMIT 1`,
    );
    return result.rows[0]?.id || null;
  }

  /**
   * Create delivery zone
   */
  async createDeliveryZone(zoneData: {
    zone_name: string;
    store_id: string;
    zone_type?: string;
    included_municipalities?: number[];
    included_wards?: number[];
    excluded_areas?: string[];
    base_fee: number;
    surcharge?: number;
    free_delivery_threshold?: number;
    minimum_order_value?: number;
    estimated_delivery_hours?: number;
    delivery_time_slots?: any;
    effective_date?: Date;
    expiry_date?: Date;
    created_by?: string;
    metadata?: any;
  }): Promise<DeliveryZone> {
    const result = await query(
      `INSERT INTO delivery_zones (
        zone_name, store_id, zone_type, included_municipalities, included_wards,
        excluded_areas, base_fee, surcharge, free_delivery_threshold, minimum_order_value,
        estimated_delivery_hours, delivery_time_slots, effective_date, expiry_date,
        created_by, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *`,
      [
        zoneData.zone_name,
        zoneData.store_id,
        zoneData.zone_type || "STANDARD",
        zoneData.included_municipalities || [],
        zoneData.included_wards || [],
        zoneData.excluded_areas || [],
        zoneData.base_fee,
        zoneData.surcharge || 0,
        zoneData.free_delivery_threshold || null,
        zoneData.minimum_order_value || 0,
        zoneData.estimated_delivery_hours || null,
        JSON.stringify(zoneData.delivery_time_slots || []),
        zoneData.effective_date || new Date(),
        zoneData.expiry_date || null,
        zoneData.created_by || null,
        JSON.stringify(zoneData.metadata || {}),
      ],
    );

    return result.rows[0];
  }

  /**
   * Get delivery zone by ID
   */
  async getDeliveryZone(zoneId: string): Promise<DeliveryZone | null> {
    const result = await query("SELECT * FROM delivery_zones WHERE id = $1", [
      zoneId,
    ]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Get delivery zones for store
   */
  async getStoreDeliveryZones(
    storeId: string,
    activeOnly = true,
  ): Promise<DeliveryZone[]> {
    const conditions = ["store_id = $1"];
    const params: any[] = [storeId];

    if (activeOnly) {
      conditions.push("is_active = TRUE");
      conditions.push("(effective_date IS NULL OR effective_date <= NOW())");
      conditions.push("(expiry_date IS NULL OR expiry_date >= NOW())");
    }

    const result = await query(
      `SELECT * FROM delivery_zones WHERE ${conditions.join(" AND ")} ORDER BY zone_name`,
      params,
    );
    return result.rows;
  }

  /**
   * Get delivery quote for address
   */
  async getDeliveryQuote(addressData: {
    municipality_id?: number;
    ward_id?: number;
    store_id: string;
    order_value?: number;
  }): Promise<any> {
    // Find matching zone
    const zones = await this.getStoreDeliveryZones(addressData.store_id, true);

    return this.quoteFromZones(zones, addressData);
  }

  async getServiceAreas(storeId: string) {
    const result = await query(
      `WITH active_zones AS (
         SELECT included_municipalities, included_wards
           FROM delivery_zones
          WHERE store_id = $1
            AND EXISTS (SELECT 1 FROM stores WHERE id = $1 AND status = 'PUBLISHED'
                        AND is_temporarily_closed IS NOT TRUE)
            AND is_active = TRUE
            AND (effective_date IS NULL OR effective_date <= NOW())
            AND (expiry_date IS NULL OR expiry_date >= NOW())
       )
       SELECT m.id,
              m.name_en,
              COALESCE(
                json_agg(
                  DISTINCT jsonb_build_object(
                    'id', w.id,
                    'ward_number', w.ward_number,
                    'name_en', w.name_en
                  )
                ) FILTER (WHERE w.id IS NOT NULL),
                '[]'::json
              ) AS wards
         FROM nepal_municipalities m
         JOIN nepal_wards w ON w.municipality_id = m.id
        WHERE EXISTS (
          SELECT 1
            FROM active_zones z
           WHERE (
             m.id = ANY(COALESCE(z.included_municipalities, ARRAY[]::integer[]))
             OR w.id = ANY(COALESCE(z.included_wards, ARRAY[]::integer[]))
           )
             AND (
               COALESCE(cardinality(z.included_wards), 0) = 0
               OR w.id = ANY(z.included_wards)
             )
        )
        GROUP BY m.id, m.name_en
        ORDER BY m.name_en`,
      [storeId],
    );
    return result.rows;
  }

  async getDeliveryEstimates(storeId: string) {
    const areas = await this.getServiceAreas(storeId);
    if (!areas.length) return [];
    const zones = await this.getStoreDeliveryZones(storeId);
    return areas.flatMap((area) =>
      area.wards.flatMap((ward: { id: number; ward_number: number }) => {
        const quote = this.quoteFromZones(zones, { municipality_id: area.id, ward_id: ward.id });
        if (!quote.serviceable) return [];
        return [{
          municipality_id: area.id,
          municipality: area.name_en,
          ward_id: ward.id,
          ward_number: ward.ward_number,
          delivery_fee: quote.delivery_fee,
          free_delivery_threshold: quote.free_delivery_threshold,
          minimum_order_value: quote.minimum_order_value,
          estimated_delivery_hours: quote.estimated_delivery_hours,
        }];
      }),
    );
  }

  private quoteFromZones(
    zones: DeliveryZone[],
    addressData: { municipality_id?: number; ward_id?: number; order_value?: number },
  ) {
    let matchedZone: DeliveryZone | null = null;

    for (const zone of zones) {
      // Check if address falls within zone
      if (
        addressData.municipality_id &&
        zone.included_municipalities?.includes(addressData.municipality_id)
      ) {
        // Check if ward is excluded
        if (
          addressData.ward_id &&
          zone.included_wards?.length > 0 &&
          !zone.included_wards.includes(addressData.ward_id)
        ) {
          continue;
        }
        matchedZone = zone;
        break;
      }

      if (
        addressData.ward_id &&
        zone.included_wards?.includes(addressData.ward_id)
      ) {
        matchedZone = zone;
        break;
      }
    }

    if (!matchedZone) {
      return {
        serviceable: false,
        reason: "Address not in service area",
      };
    }

    // PostgreSQL NUMERIC values are returned by pg as strings. Normalize all
    // monetary fields before arithmetic so values like "50.00" + "0.00" do
    // not become the invalid string "50.000.00".
    const baseFee = Number(matchedZone.base_fee ?? 0);
    const surcharge = Number(matchedZone.surcharge ?? 0);
    const freeDeliveryThreshold =
      matchedZone.free_delivery_threshold == null
        ? null
        : Number(matchedZone.free_delivery_threshold);
    const minimumOrderValue = Number(matchedZone.minimum_order_value ?? 0);

    if (
      !Number.isFinite(baseFee) ||
      !Number.isFinite(surcharge) ||
      (freeDeliveryThreshold !== null &&
        !Number.isFinite(freeDeliveryThreshold)) ||
      !Number.isFinite(minimumOrderValue)
    ) {
      throw new Error("Delivery zone contains invalid monetary values");
    }

    // Calculate delivery fee.
    let deliveryFee = baseFee + surcharge;

    // Check for free delivery.
    if (
      addressData.order_value &&
      freeDeliveryThreshold &&
      addressData.order_value >= freeDeliveryThreshold
    ) {
      deliveryFee = 0;
    }

    // Check minimum order.
    if (
      addressData.order_value &&
      minimumOrderValue &&
      addressData.order_value < minimumOrderValue
    ) {
      return {
        serviceable: false,
        reason: `Minimum order value is ${minimumOrderValue}`,
        minimum_order_value: minimumOrderValue,
      };
    }

    return {
      serviceable: true,
      zone_id: matchedZone.id,
      zone_name: matchedZone.zone_name,
      delivery_fee: deliveryFee,
      base_fee: baseFee,
      surcharge,
      free_delivery_threshold: freeDeliveryThreshold,
      minimum_order_value: minimumOrderValue,
      estimated_delivery_hours: matchedZone.estimated_delivery_hours,
      delivery_time_slots: matchedZone.delivery_time_slots,
    };
  }

  /**
   * Update delivery zone
   */
  async updateDeliveryZone(
    zoneId: string,
    updates: {
      zone_name?: string;
      zone_type?: string;
      included_municipalities?: number[];
      included_wards?: number[];
      excluded_areas?: string[];
      base_fee?: number;
      surcharge?: number;
      free_delivery_threshold?: number;
      minimum_order_value?: number;
      estimated_delivery_hours?: number;
      delivery_time_slots?: any;
      is_active?: boolean;
      effective_date?: Date;
      expiry_date?: Date;
      metadata?: any;
    },
  ): Promise<DeliveryZone> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (updates.zone_name !== undefined) {
      fields.push(`zone_name = $${paramIndex}`);
      values.push(updates.zone_name);
      paramIndex++;
    }

    if (updates.zone_type !== undefined) {
      fields.push(`zone_type = $${paramIndex}`);
      values.push(updates.zone_type);
      paramIndex++;
    }

    if (updates.included_municipalities !== undefined) {
      fields.push(`included_municipalities = $${paramIndex}`);
      values.push(updates.included_municipalities);
      paramIndex++;
    }

    if (updates.included_wards !== undefined) {
      fields.push(`included_wards = $${paramIndex}`);
      values.push(updates.included_wards);
      paramIndex++;
    }

    if (updates.excluded_areas !== undefined) {
      fields.push(`excluded_areas = $${paramIndex}`);
      values.push(updates.excluded_areas);
      paramIndex++;
    }

    if (updates.base_fee !== undefined) {
      fields.push(`base_fee = $${paramIndex}`);
      values.push(updates.base_fee);
      paramIndex++;
    }

    if (updates.surcharge !== undefined) {
      fields.push(`surcharge = $${paramIndex}`);
      values.push(updates.surcharge);
      paramIndex++;
    }

    if (updates.free_delivery_threshold !== undefined) {
      fields.push(`free_delivery_threshold = $${paramIndex}`);
      values.push(updates.free_delivery_threshold);
      paramIndex++;
    }

    if (updates.minimum_order_value !== undefined) {
      fields.push(`minimum_order_value = $${paramIndex}`);
      values.push(updates.minimum_order_value);
      paramIndex++;
    }

    if (updates.estimated_delivery_hours !== undefined) {
      fields.push(`estimated_delivery_hours = $${paramIndex}`);
      values.push(updates.estimated_delivery_hours);
      paramIndex++;
    }

    if (updates.delivery_time_slots !== undefined) {
      fields.push(`delivery_time_slots = $${paramIndex}`);
      values.push(JSON.stringify(updates.delivery_time_slots));
      paramIndex++;
    }

    if (updates.is_active !== undefined) {
      fields.push(`is_active = $${paramIndex}`);
      values.push(updates.is_active);
      paramIndex++;
    }

    if (updates.effective_date !== undefined) {
      fields.push(`effective_date = $${paramIndex}`);
      values.push(updates.effective_date);
      paramIndex++;
    }

    if (updates.expiry_date !== undefined) {
      fields.push(`expiry_date = $${paramIndex}`);
      values.push(updates.expiry_date);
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
    values.push(zoneId);

    const result = await query(
      `UPDATE delivery_zones SET ${fields.join(", ")} WHERE id = $${paramIndex} RETURNING *`,
      values,
    );

    return result.rows[0];
  }

  /**
   * Delete delivery zone
   */
  async deleteDeliveryZone(zoneId: string): Promise<void> {
    await query("DELETE FROM delivery_zones WHERE id = $1", [zoneId]);
  }
}
