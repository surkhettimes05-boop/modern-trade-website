import { assertKhaltiHostedUrl, assertSandboxEndpoint, esewaStatus, khaltiStatus, nprToPaisa } from "../paymentProviderContracts.js";

describe("official payment boundaries", () => {
  it("converts NPR exactly to integer paisa", () => {
    expect(nprToPaisa("1,000.05")).toBe(100005);
    expect(nprToPaisa("0.01")).toBe(1);
    expect(() => nprToPaisa("10.001")).toThrow("Invalid NPR amount");
    expect(() => nprToPaisa("1e3")).toThrow("Invalid NPR amount");
  });

  it("maps only documented final states to completed", () => {
    expect(esewaStatus("COMPLETE")).toBe("COMPLETED");
    expect(esewaStatus("AMBIGUOUS")).toBe("PENDING");
    expect(esewaStatus("NOT_FOUND")).toBe("EXPIRED");
    expect(khaltiStatus("Completed")).toBe("COMPLETED");
    expect(khaltiStatus("Pending")).toBe("PENDING");
    expect(khaltiStatus("User canceled")).toBe("CANCELLED");
    expect(() => khaltiStatus("Success")).toThrow("Unrecognized");
  });

  it("rejects live and redirected endpoints during sandbox work", () => {
    expect(() => assertSandboxEndpoint("https://dev.khalti.com/api/v2", "dev.khalti.com")).not.toThrow();
    expect(() => assertSandboxEndpoint("https://khalti.com/api/v2", "dev.khalti.com")).toThrow("sandbox host");
    expect(() => assertSandboxEndpoint("http://dev.khalti.com/api/v2", "dev.khalti.com")).toThrow("sandbox host");
  });

  it("accepts only the matching Khalti sandbox hosted link", () => {
    expect(() => assertKhaltiHostedUrl("https://test-pay.khalti.com/?pidx=PIDX-1", "PIDX-1")).not.toThrow();
    expect(() => assertKhaltiHostedUrl("https://pay.khalti.com/?pidx=PIDX-1", "PIDX-1")).toThrow("invalid sandbox");
    expect(() => assertKhaltiHostedUrl("https://test-pay.khalti.com/?pidx=other", "PIDX-1")).toThrow("invalid sandbox");
  });
});
