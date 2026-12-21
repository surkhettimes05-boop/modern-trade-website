import { LATEST_MIGRATION_ID } from "./migrationRunner.js";

type Read = (sql: string, args?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

// Read-only. Check the actual columns and runtime grants as well as the
// migration marker. Do not mark a partial cash-tender upgrade as healthy.
export async function checkRelease(read: Read) {
  const marker = await read(
    "SELECT EXISTS (SELECT 1 FROM public.schema_migrations WHERE migration_id = $1) AS current",
    [LATEST_MIGRATION_ID],
  );
  if (marker.rows[0]?.current !== true) return "migration_required";
  const shape = await read(`
    SELECT
      (SELECT count(*) = 4 FROM information_schema.columns
       WHERE table_schema = 'public' AND
        ((table_name = 'sales' AND column_name = 'shift_id') OR
         (table_name = 'tenders' AND column_name IN ('cash_received','change_amount','collected_by'))))
      AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tenders'::regclass
                   AND conname = 'chk_pos_cash_tender_amounts' AND convalidated) AS complete,
      has_table_privilege('public.tenders', 'SELECT') AND has_table_privilege('public.tenders', 'INSERT')
      AND has_table_privilege('public.sales', 'SELECT') AND has_table_privilege('public.sales', 'UPDATE')
      AND has_table_privilege('public.shifts', 'SELECT') AND has_table_privilege('public.shifts', 'UPDATE')
        AS permitted`);
  if (shape.rows[0]?.permitted !== true) return "runtime_grants_missing";
  if (shape.rows[0]?.complete !== true) return "cash_schema_incomplete";
  return "current";
}
