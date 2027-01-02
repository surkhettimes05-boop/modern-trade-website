import Fastify from "fastify";
import { founderCards } from "../founderCards.js";

describe("founder studio access boundaries", () => {
  const server = Fastify();
  beforeAll(async () => {
    await server.register(founderCards, { prefix: "/api/founder-cards" });
  });
  afterAll(async () => { await server.close(); });
  it("denies anonymous reads and issuance before database access", async () => {
    for (const method of ["GET","POST"] as const) {
      const r = await server.inject({method,url:"/api/founder-cards/studio"});
      expect(r.statusCode).toBe(401);
    }
  });
  it("requires staff authentication for checks and assignments", async () => {
    for(const action of ["check","assign"]){
      const r=await server.inject({method:"POST",url:"/api/founder-cards/studio",payload:{action,number:"0001",approvedSlot:"0001",name:"Mira Demo",phone:"9800000001",story:false,ward:"5",assisted:"callback",enrollmentConsent:true}});
      expect(r.statusCode).toBe(401);
    }
  });
  it("rejects ordinary phone numbers and private POS codes as story keys", async () => {
    for (const key of ["9800000001","PH1_"+"x".repeat(43)]) {
      const r = await server.inject({method:"POST",url:"/api/founder-cards/resolve",payload:{key}});
      expect(r.statusCode).toBe(404);
      expect(r.headers["cache-control"]).toContain("no-store");
    }
  });
});
