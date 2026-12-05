import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { preHandler } from "../../middleware/authentication.js";
import { adminRoutes } from "../admin.js";

describe("admin checkout release approvals", () => {
  const app = Fastify();
  const staffId = randomUUID();
  let scopeType = "STORE";
  let authenticate: jest.SpyInstance;

  beforeAll(async () => {
    await query(
      `INSERT INTO staff(id,staff_number,first_name,last_name,role,status)
       VALUES ($1,$2,'Checkout','Approver','MANAGER','ACTIVE')`,
      [staffId, `APPROVAL-${staffId.slice(0, 8)}`],
    );
    authenticate = jest
      .spyOn(preHandler, "authenticate")
      .mockImplementation(async (request) => {
        (request as typeof request & { user: unknown }).user = {
          id: staffId,
          roleKey: "platform_admin",
          capabilities: ["system.manage", "settings.manage"],
          scopeType,
        };
      });
    app.setErrorHandler(errorHandler);
    await app.register(adminRoutes, { prefix: "/api/admin" });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    authenticate?.mockRestore();
    await query("DELETE FROM audit_events WHERE actor_id=$1", [staffId]);
    await query(
      "DELETE FROM web_checkout_release_approvals WHERE approved_by=$1 OR revoked_by=$1",
      [staffId],
    );
    await query("DELETE FROM staff WHERE id=$1", [staffId]);
  });

  it("requires global authority and a supported gate key", async () => {
    const payload = {
      signer_name: "Tax reviewer",
      evidence_reference: "review/launch/tax",
    };
    const scoped = await app.inject({
      method: "POST",
      url: "/api/admin/checkout-control/approvals/nepal_tax",
      payload,
    });
    expect(scoped.statusCode).toBe(403);
    scopeType = "GLOBAL";
    const invalid = await app.inject({
      method: "POST",
      url: "/api/admin/checkout-control/approvals/unknown_gate",
      payload,
    });
    expect(invalid.statusCode).toBe(400);
    const emptyEvidence = await app.inject({
      method: "POST",
      url: "/api/admin/checkout-control/approvals/nepal_tax",
      payload: { ...payload, evidence_reference: " " },
    });
    expect(emptyEvidence.statusCode).toBe(400);
  });

  it("records and revokes a signoff through the admin route", async () => {
    const saved = await app.inject({
      method: "POST",
      url: "/api/admin/checkout-control/approvals/nepal_tax",
      payload: {
        signer_name: "Tax reviewer",
        evidence_reference: "review/launch/tax",
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().readiness).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "approval:nepal_tax", ready: true }),
      ]),
    );
    const revoked = await app.inject({
      method: "DELETE",
      url: "/api/admin/checkout-control/approvals/nepal_tax",
    });
    expect(revoked.statusCode).toBe(200);
    expect(revoked.json().readiness).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "approval:nepal_tax", ready: false }),
      ]),
    );
  });

  it("records native identity evidence separately from website signoffs", async () => {
    const previousFlag = await query(
      "SELECT default_value FROM feature_flags WHERE flag_key='web_checkout_open'",
    );
    await query(
      `INSERT INTO feature_flags(flag_key,flag_name,description,flag_type,default_value,is_active,created_by,updated_by)
       VALUES ('web_checkout_open','Website checkout','Test release switch','DEPLOYMENT',TRUE,TRUE,$1,$1)
       ON CONFLICT (flag_key) DO UPDATE SET default_value=TRUE, is_active=TRUE`,
      [staffId],
    );
    try {
      const saved = await app.inject({
        method: "POST",
        url: "/api/admin/checkout-control/approvals/app_identity",
        payload: {
          signer_name: "App identity reviewer",
          evidence_reference: "review/app-otp-identity",
        },
      });
      expect(saved.statusCode).toBe(200);
      const status = await app.inject({
        method: "GET",
        url: "/api/admin/checkout-control",
      });
      expect(status.statusCode).toBe(200);
      expect(status.json().appReadiness).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "approval:app_identity",
            ready: true,
          }),
        ]),
      );
      expect(
        status
          .json()
          .readiness.some(
            (check: { key: string }) => check.key === "approval:app_identity",
          ),
      ).toBe(false);
      const revoked = await app.inject({
        method: "DELETE",
        url: "/api/admin/checkout-control/approvals/app_identity",
      });
      expect(revoked.statusCode).toBe(200);
      const after = await app.inject({
        method: "GET",
        url: "/api/admin/checkout-control",
      });
      expect(after.json().appReadiness).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "approval:app_identity",
            ready: false,
          }),
        ]),
      );
      const stillOpen = await query(
        "SELECT default_value FROM feature_flags WHERE flag_key='web_checkout_open'",
      );
      expect(stillOpen.rows[0].default_value).toBe(true);
    } finally {
      if (previousFlag.rowCount) {
        await query(
          "UPDATE feature_flags SET default_value=$1 WHERE flag_key='web_checkout_open'",
          [previousFlag.rows[0].default_value],
        );
      } else {
        await query(
          "DELETE FROM feature_flags WHERE flag_key='web_checkout_open'",
        );
      }
    }
  });
});
