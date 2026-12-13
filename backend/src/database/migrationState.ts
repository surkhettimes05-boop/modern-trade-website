import type { CanonicalMigration } from "./migrationRunner.js";

export type AppliedMigration = { migration_id: string; checksum: string };
export type MigrationIssue = {
  id: string;
  reason: "MISSING" | "CHECKSUM_MISMATCH" | "UNEXPECTED";
};

export function compareMigrationState(
  canonical: Pick<CanonicalMigration, "id" | "checksum">[],
  applied: AppliedMigration[],
): MigrationIssue[] {
  const expectedById = new Map(canonical.map(({ id, checksum }) => [id, checksum]));
  const appliedById = new Map(applied.map(({ migration_id, checksum }) => [migration_id, checksum]));
  const issues: MigrationIssue[] = [];
  for (const [id, checksum] of expectedById) {
    const recorded = appliedById.get(id);
    if (recorded === undefined) issues.push({ id, reason: "MISSING" });
    else if (recorded !== checksum) issues.push({ id, reason: "CHECKSUM_MISMATCH" });
  }
  for (const id of appliedById.keys()) {
    if (!expectedById.has(id)) issues.push({ id, reason: "UNEXPECTED" });
  }
  return issues;
}
