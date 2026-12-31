import { query } from "../../database/connection.js";
import { founderPass, founderMobile } from "../../services/founderPass.js";

describe("Founding referrals", () => {
  it("uses the Nepal anniversary and monthly release after hold", async () => {
    const result = await query(`SELECT
      founder_eligible('2024-02-29 00:00+05:45','2025-02-27 23:59:59+05:45') AS before_end,
      founder_eligible('2024-02-29 00:00+05:45','2025-02-28 00:00+05:45') AS at_end,
      founder_eligible('2025-01-01 00:00Z','2024-12-31 23:59Z') AS early,
      creator_settlement('2027-01-18 00:00+05:45',14)='2027-03-01 00:00+05:45'::timestamptz AS monthly`);
    expect(result.rows[0]).toMatchObject({before_end:true,at_end:false,early:false,monthly:true});
  });
  it("binds the original mobile and creator without exposing the number", () => {
    const prior = process.env.FOUNDER_PASS_SECRET;
    try {
      const key = "temporary-test-credential-for-website-spec";
      process.env.FOUNDER_PASS_SECRET = key;
      const row = {founder_number: 1000, joined_at: new Date("2027-01-01T00:00:00Z"),
        mobile_digest: founderMobile(key,"9800000000"), referral_code:"PAS-HARI"};
      const pass = founderPass(row);
      expect(pass).toMatch(/^F1\.1000\.\d{13}\.PAS-HARI\.[\w-]{43}$/);
      expect(pass).not.toContain("9800000000");
      expect(founderPass({...row, mobile_digest:founderMobile(key,"9800000001")})).not.toBe(pass);
      expect(founderPass({...row, mobile_digest:null})).toBeNull();
    } finally {
      if(prior === undefined) delete process.env.FOUNDER_PASS_SECRET;
      else process.env.FOUNDER_PASS_SECRET = prior;
    }
  });
});
