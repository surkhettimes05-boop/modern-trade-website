import Fastify from "fastify";
import bcrypt from "bcrypt";
import { query } from "../../database/connection.js";
import { authenticateStaff } from "../../middleware/authentication.js";
import { csrfMatches } from "../../utils/csrf.js";
import { encryptMfaSecret, verifyTotp } from "../../utils/totp.js";
import { operationsAuthRoutes } from "../operationsAuth.js";

jest.mock("../../database/connection.js", () => ({ query: jest.fn() }));
jest.mock("../../middleware/authentication.js", () => ({
  authenticateStaff: jest.fn(async (request) => {
    request.user = {
      id: "10000000-0000-4000-8000-000000000001",
      mfaEnabled: false,
    };
  }),
}));
jest.mock("../../utils/csrf.js", () => ({
  CSRF_COOKIE: "csrf_token",
  csrfMatches: jest.fn(() => true),
}));
jest.mock("../../utils/totp.js", () => ({
  encryptMfaSecret: jest.fn(() => "encrypted-secret"),
  verifyTotp: jest.fn(() => true),
}));
jest.mock("bcrypt", () => ({
  __esModule: true,
  default: { compare: jest.fn() },
}));
jest.mock("../../services/securityEventService.js", () => ({
  recordSecurityEvent: jest.fn(),
}));

describe("staff MFA enrollment", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (csrfMatches as jest.Mock).mockReturnValue(true);
  });

  it("requires CSRF before issuing a setup key", async () => {
    (csrfMatches as jest.Mock).mockReturnValue(false);
    const app = Fastify();
    await app.register(operationsAuthRoutes);
    const response = await app.inject({ method: "POST", url: "/mfa/setup" });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe("CSRF_INVALID");
    expect(query).not.toHaveBeenCalled();
    await app.close();
  });

  it("requires the staff password and an authenticator code before enabling MFA", async () => {
    const app = Fastify();
    await app.register(operationsAuthRoutes);
    const setup = await app.inject({ method: "POST", url: "/mfa/setup" });
    expect(setup.statusCode).toBe(200);
    expect(setup.json().secret).toMatch(/^[A-Z2-7]{32}$/);

    (query as jest.Mock).mockResolvedValueOnce({ rows: [{ password_hash: "hash" }] });
    (bcrypt.compare as jest.Mock).mockResolvedValueOnce(false);
    const payload = {
      secret: setup.json().secret,
      code: "123456",
      password: "wrong-password",
    };
    const rejected = await app.inject({ method: "POST", url: "/mfa/confirm", payload });
    expect(rejected.statusCode).toBe(403);
    expect(encryptMfaSecret).not.toHaveBeenCalled();

    (query as jest.Mock)
      .mockResolvedValueOnce({ rows: [{ password_hash: "hash" }] })
      .mockResolvedValueOnce({ rowCount: 1 });
    (bcrypt.compare as jest.Mock).mockResolvedValueOnce(true);
    const confirmed = await app.inject({ method: "POST", url: "/mfa/confirm", payload });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json()).toEqual({ enabled: true, signInAgain: true });
    expect(verifyTotp).toHaveBeenCalledWith(payload.secret, payload.code);
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining("mfa_enabled = FALSE RETURNING id"),
      ["10000000-0000-4000-8000-000000000001", "encrypted-secret"],
    );
    expect(authenticateStaff).toHaveBeenCalled();
    await app.close();
  });
});
