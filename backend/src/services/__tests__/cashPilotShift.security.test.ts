import { getPool } from "../../database/connection.js";
import { ShiftService } from "../shiftService.js";

jest.mock("../../database/connection.js", () => ({
  getPool: jest.fn(),
  query: jest.fn(),
}));

const db = jest.fn();

beforeEach(() => {
  db.mockReset();
  (getPool as jest.Mock).mockReturnValue({
    connect: async () => ({ query: db, release: jest.fn() }),
  });
});

test("a shift with a completed cash sale cannot be voided", async () => {
  db.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM shifts")) return { rows: [{ id: "shift", status: "OPEN" }] };
    if (sql.includes("FROM sales")) return { rows: [{ "?column?": 1 }] };
    return { rows: [] };
  });
  await expect(new ShiftService().voidShift("shift")).rejects.toThrow("completed sales cannot be voided");
  expect(db.mock.calls.some(([sql]) => sql.includes("UPDATE shifts"))).toBe(false);
  expect(db).toHaveBeenCalledWith("ROLLBACK");
});

test("closing cash is compared with opening cash plus committed sales", async () => {
  db.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM shifts")) return { rows: [{ id: "shift", status: "OPEN" }] };
    if (sql.includes("FROM sales")) return { rows: [{ sale_count: 1, sales: "251.00", discounts: "0.00" }] };
    if (sql.includes("UPDATE shifts")) return { rows: [{ status: "CLOSED", expected_cash: "351.00", cash_variance: "49.00" }] };
    return { rows: [] };
  });
  await expect(new ShiftService().closeShift("shift", { closed_by: "cashier", closing_cash: 400 })).resolves.toMatchObject({ expected_cash: "351.00", cash_variance: "49.00" });
  const update = db.mock.calls.find(([sql]) => sql.includes("UPDATE shifts"));
  expect(update?.[1]).toEqual(["cashier", 400, "251.00", 1, "0.00", null, "shift"]);
  expect(db).toHaveBeenCalledWith("COMMIT");
});
