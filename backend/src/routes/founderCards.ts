import type { FastifyInstance } from "fastify";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { getPool } from "../database/connection.js";
import { authenticateStaff } from "../middleware/authentication.js";
import { csrfMatches } from "../utils/csrf.js";
import { hashPhone } from "../utils/phoneNormalization.js";
import { studio, storyPage, login } from "./founderViews.js";

const form=z.object({
  name:z.string().trim().min(2).max(95),
  phone:z.string().regex(/^(?:\+977)?9[6-9]\d{8}$/),
  number:z.string().regex(/^(?:0\d{3}|1000)$/).refine(n=>Number(n)>0),
  action:z.enum(["issue","revoke"]),story:z.boolean(),approvedSlot:z.string().regex(/^\d{4}$/).optional()
}).strict();
const eligible=` FROM founding_members f JOIN customers c ON c.id=f.customer_id
 WHERE f.campaign_key='FOUNDING_1000' AND c.status='ACTIVE'
 AND c.verification_status='VERIFIED'
 AND f.founder_number BETWEEN 1 AND 1000 AND f.founder_number NOT IN (555,777)
 AND NOT EXISTS (SELECT 1 FROM customer_memberships m WHERE m.customer_id=c.id
 AND m.tier_key='FOUNDING_1000' AND m.status<>'ACTIVE')`;
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const options={onRequest:authenticateStaff};
function allowed(actor:unknown){
 const a=actor as {roleKey:string,scopeType:string,mfaVerified:boolean,mfaEnabled:boolean,id:string};
 return a.roleKey==="platform_admin" && a.scopeType==="GLOBAL" && a.mfaEnabled && a.mfaVerified ? a.id : null;
}
export async function founderCards(app:FastifyInstance){
 app.addHook("onRequest",async(_req,reply)=>{
  reply.headers({"cache-control":"private,no-store","referrer-policy":"no-referrer","x-robots-tag":"noindex, nofollow","content-security-policy":"default-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
 });
 app.get("/login",async(_req,reply)=>reply.type("text/html").send(login));
 app.get("/story",async(_req,reply)=>reply.type("text/html").send(storyPage));
 app.post("/resolve",async(req,reply)=>{
  const parsed=z.object({key:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().safeParse(req.body);
  if(!parsed.success)return reply.code(404).send({});
  const result=await getPool().query(`SELECT f.display_name,f.founder_number ${eligible}
    AND EXISTS(SELECT 1 FROM founder_story_keys k WHERE k.founder_id=f.id AND k.customer_id=f.customer_id AND k.slot=f.founder_number
      AND k.token_hash=$1 AND k.revoked_at IS NULL)`,[digest(parsed.data.key)]);
  if(result.rowCount!==1)return reply.code(404).send({});
  const row=result.rows[0];
  return {name:row.display_name.trim().split(/\s+/)[0],number:String(row.founder_number).padStart(4,"0")};
 });
 app.get("/studio",options,async(req,reply)=>{
  if(!allowed(req.user))return reply.code(403).send({error:"Global administrator with MFA required"});
  await getPool().query("SELECT founder_id FROM founder_story_keys LIMIT 0");
  return reply.type("text/html").send(studio);
 });
 app.post("/studio",options,async(req,reply)=>{
  const actor=allowed(req.user);
  if(!actor || !csrfMatches(req))return reply.code(403).send({});
  const parsed=form.safeParse(req.body);
  if(!parsed.success || (parsed.data.action==="issue"&&!parsed.data.story))return reply.code(400).send({});
  const {phone,name,number,action}=parsed.data;
  if(action==="issue" && Number(number)<=74 && parsed.data.approvedSlot!==number)
    return reply.code(409).send({error:"Confirm this reserved number separately."});
  const key=randomBytes(32).toString("base64url");
  const sql=action==="issue"?
   `INSERT INTO founder_story_keys(founder_id,customer_id,slot,issued_by,token_hash)
    SELECT id,customer_id,founder_number,$4,$5 FROM matched ON CONFLICT DO NOTHING`:
   `UPDATE founder_story_keys SET revoked_by=$4,revoked_at=now()
    WHERE revoked_at IS NULL AND founder_id IN (SELECT id FROM matched)`;
  const params=[Number(number),name,hashPhone(phone),actor];
  if(action==="issue")params.push(digest(key));
  const result=await getPool().query(`WITH matched AS (SELECT f.id,f.customer_id,f.founder_number,f.display_name ${action==="issue"?eligible:"FROM founding_members f JOIN customers c ON c.id=f.customer_id WHERE f.campaign_key='FOUNDING_1000'"}
    AND f.founder_number=$1 AND lower(f.display_name)=lower($2) AND c.phone_hash=$3 FOR UPDATE OF f,c) ${sql} RETURNING (SELECT display_name FROM matched) AS registered_name`,params);
  if(result.rowCount!==1)return reply.code(409).send({});
  return action==="issue"?{name:result.rows[0].registered_name,number,key,story:true}:{number};
 });
}
