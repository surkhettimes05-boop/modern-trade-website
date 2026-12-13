import { getPool, query } from "../database/connection.js";
import type { CheckoutReadinessCheck } from "./webCheckoutControlService.js";

export const releaseApprovalGates = [
  {
    key: "store_contact_hours",
    label: "Verified store address, contact, and hours",
  },
  {
    key: "catalogue_prices_stock",
    label: "Approved catalogue, prices, and counted stock",
  },
  { key: "delivery_area_fees", label: "Approved delivery wards and fees" },
  {
    key: "privacy_terms_returns_cod",
    label: "Approved privacy, terms, returns, and COD policy",
  },
  { key: "nepal_tax", label: "Nepal tax and receipt review" },
  {
    key: "google_identity",
    label: "Real Google sign-in and customer isolation",
  },
  {
    key: "cod_cash_operations",
    label: "Real COD fulfilment, cash, and stock drill",
  },
  {
    key: "recovery_monitoring",
    label: "Backup restore, rollback, and alert drill",
  },
  {
    key: "security_release",
    label: "Final quality and security release approval",
  },
] as const;

export const appIdentityApprovalGate = {
  key: "app_identity",
  label: "Real app OTP sign-in and customer isolation",
} as const;
export const allReleaseApprovalGates = [
  ...releaseApprovalGates,
  appIdentityApprovalGate,
] as const;
export type ReleaseApprovalKey = (typeof allReleaseApprovalGates)[number]["key"];
type ApprovalGate = { key: ReleaseApprovalKey; label: string };
type QueryFunction = typeof query;

type ApprovalRow = {
  gate_key: string;
  signer_name: string;
  evidence_reference: string;
  approved_at: Date;
  revoked_at: Date | null;
};

export async function releaseApprovalChecks(
  run: QueryFunction = query,
  gates: readonly ApprovalGate[] = releaseApprovalGates,
): Promise<CheckoutReadinessCheck[]> {
  const result = await run(
    `SELECT gate_key, signer_name, evidence_reference, approved_at, revoked_at
       FROM web_checkout_release_approvals`,
  );
  const byKey = new Map<string, ApprovalRow>(
    result.rows.map((row: ApprovalRow) => [row.gate_key, row]),
  );
  return gates.map((gate) => {
    const approval = byKey.get(gate.key);
    const ready = Boolean(approval && !approval.revoked_at);
    return {
      key: `approval:${gate.key}`,
      label: gate.label,
      ready,
      detail: ready
        ? `Signed by ${approval!.signer_name}; evidence: ${approval!.evidence_reference}`
        : approval?.revoked_at
          ? "Signoff revoked"
          : "Named signoff and evidence required",
    };
  });
}

export async function releaseApprovalsComplete(
  run: QueryFunction = query,
): Promise<boolean> {
  const result = await run(
    `SELECT gate_key FROM web_checkout_release_approvals WHERE revoked_at IS NULL`,
  );
  const approved = new Set(
    result.rows.map((row: { gate_key: string }) => row.gate_key),
  );
  return releaseApprovalGates.every((gate) => approved.has(gate.key));
}

type ApprovalActor = {
  id: string;
  roleKey?: string;
  capabilities?: string[];
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
};

export async function changeReleaseApproval(
  input: ApprovalActor & {
    gateKey: ReleaseApprovalKey;
    signerName?: string;
    evidenceReference?: string;
    revoke: boolean;
  },
): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "web_checkout_open",
    ]);
    let changed;
    if (input.revoke) {
      changed = await client.query(
        `UPDATE web_checkout_release_approvals
            SET revoked_at = NOW(), revoked_by = $2
          WHERE gate_key = $1 AND revoked_at IS NULL
          RETURNING id`,
        [input.gateKey, input.id],
      );
    } else {
      changed = await client.query(
        `INSERT INTO web_checkout_release_approvals
           (gate_key, signer_name, evidence_reference, approved_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (gate_key) DO UPDATE SET
           signer_name = EXCLUDED.signer_name,
           evidence_reference = EXCLUDED.evidence_reference,
           approved_by = EXCLUDED.approved_by,
           approved_at = NOW(), revoked_by = NULL, revoked_at = NULL
         RETURNING id`,
        [input.gateKey, input.signerName, input.evidenceReference, input.id],
      );
    }
    if (changed.rowCount) {
      if (input.revoke && input.gateKey !== appIdentityApprovalGate.key) {
        const checkout = await client.query(
          `UPDATE feature_flags
              SET default_value = FALSE, updated_by = $1, updated_at = NOW()
            WHERE flag_key = 'web_checkout_open' AND default_value = TRUE
            RETURNING id`,
          [input.id],
        );
        if (checkout.rowCount) {
          await client.query(
            `INSERT INTO audit_events
               (event_type, entity_type, entity_id, actor_id, actor_role,
                actor_capabilities, actor_scope_type, changes, correlation_id)
             VALUES ('UPDATE', 'web_checkout', $1, $2, $3, $4::jsonb,
                     'GLOBAL', $5::jsonb, $6)`,
            [
              checkout.rows[0].id,
              input.id,
              input.roleKey || null,
              JSON.stringify(input.capabilities || []),
              JSON.stringify({
                before: { enabled: true },
                after: { enabled: false },
                reason: `Release signoff ${input.gateKey} revoked`,
              }),
              input.correlationId || null,
            ],
          );
        }
      }
      await client.query(
        `INSERT INTO audit_events
           (event_type, entity_type, entity_id, actor_id, actor_role,
            actor_capabilities, actor_scope_type, changes, ip_address,
            user_agent, correlation_id)
         VALUES ('UPDATE', 'web_checkout_approval', $1, $2, $3, $4::jsonb,
                 'GLOBAL', $5::jsonb, $6, $7, $8)`,
        [
          changed.rows[0].id,
          input.id,
          input.roleKey || null,
          JSON.stringify(input.capabilities || []),
          JSON.stringify({
            gate_key: input.gateKey,
            action: input.revoke ? "REVOKE" : "APPROVE",
            signer_name: input.signerName || null,
            evidence_reference: input.evidenceReference || null,
          }),
          input.ipAddress || null,
          input.userAgent || null,
          input.correlationId || null,
        ],
      );
    }
    await client.query("COMMIT");
    return Boolean(changed.rowCount);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
