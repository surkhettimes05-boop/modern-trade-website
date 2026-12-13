import {
  requiredOperationsCapabilities,
  requiresStepUpMfa,
} from "../protectedOperations.js";

test("cashiers can read only the store's open shift, while shift writes require managers", () => {
  const shift = {
    prefix: "/shifts",
    read: ["shifts.manage"],
    write: ["shifts.manage"],
  };
  expect(requiredOperationsCapabilities(shift, "/shifts/open", "GET")).toEqual([
    "shifts.manage",
    "pos.execute",
  ]);
  expect(requiredOperationsCapabilities(shift, "/shifts", "GET")).toEqual([
    "shifts.manage",
  ]);
  expect(requiredOperationsCapabilities(shift, "/shifts", "POST")).toEqual([
    "shifts.manage",
  ]);
  expect(
    requiredOperationsCapabilities(shift, "/shifts/123/close", "POST"),
  ).toEqual(["shifts.manage"]);
});

test("transfer approval and variance resolution require the approval capability", () => {
  const transfer = {
    prefix: "/transfers",
    read: ["transfers.request", "transfers.approve"],
    write: ["transfers.request", "transfers.approve"],
  };
  expect(
    requiredOperationsCapabilities(transfer, "/transfers", "POST"),
  ).toEqual(["transfers.request"]);
  expect(
    requiredOperationsCapabilities(transfer, "/transfers/id/ship", "POST"),
  ).toEqual(["transfers.request"]);
  expect(
    requiredOperationsCapabilities(transfer, "/transfers/id/approve", "POST"),
  ).toEqual(["transfers.approve"]);
  expect(
    requiredOperationsCapabilities(
      transfer,
      "/transfers/id/resolve-variance",
      "POST",
    ),
  ).toEqual(["transfers.approve"]);
});

describe("protected operations step-up policy", () => {
  it.each([
    ["POST", "/staff"],
    ["PUT", "/staff/00000000-0000-4000-8000-000000000001"],
    ["POST", "/payments/intents/00000000-0000-4000-8000-000000000001/refund"],
    ["POST", "/payments/reconcile"],
    [
      "POST",
      "/tender-reconciliations/00000000-0000-4000-8000-000000000001/resolve",
    ],
  ])("requires MFA for %s %s", (method, path) => {
    expect(requiresStepUpMfa(method, path)).toBe(true);
  });

  it.each([
    ["GET", "/staff"],
    ["POST", "/pos/sales"],
    ["GET", "/payments/reconcile"],
  ])("does not over-apply MFA to %s %s", (method, path) => {
    expect(requiresStepUpMfa(method, path)).toBe(false);
  });
});
