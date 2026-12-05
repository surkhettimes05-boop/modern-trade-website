import { compareMigrationState } from "../migrationState.js";

describe("migration ledger comparison", () => {
  const canonical = [
    { id: "053_pos_cash_tender", checksum: "abc" },
    { id: "054_web_checkout_release_approvals", checksum: "def" },
  ];

  it("accepts only the exact manifest IDs and checksums", () => {
    expect(compareMigrationState(canonical, [
      { migration_id: "053_pos_cash_tender", checksum: "abc" },
      { migration_id: "054_web_checkout_release_approvals", checksum: "def" },
    ])).toEqual([]);
  });

  it("reports missing, changed, and unexpected migrations", () => {
    expect(compareMigrationState(canonical, [
      { migration_id: "053_pos_cash_tender", checksum: "changed" },
      { migration_id: "999_unreviewed", checksum: "xyz" },
    ])).toEqual([
      { id: "053_pos_cash_tender", reason: "CHECKSUM_MISMATCH" },
      { id: "054_web_checkout_release_approvals", reason: "MISSING" },
      { id: "999_unreviewed", reason: "UNEXPECTED" },
    ]);
  });
});
