import type { FastifyInstance } from "fastify";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { getPool } from "../database/connection.js";
import { authenticateStaff } from "../middleware/authentication.js";
import { csrfMatches } from "../utils/csrf.js";
import { hashPhone, normalizePhone, maskPhone } from "../utils/phoneNormalization.js";
import { studio, storyPage, login } from "./founderViews.js";

const form=z.object({
  name:z.string().trim().min(2).max(95),
  phone:z.string().regex(/^(?:\+977)?9[6-9]\d{8}$/),
  number:z.string().regex(/^(?:0\d{3}|1000)$/).refine(n=>Number(n)>0),
  assisted:z.enum(["in_person","callback"]).optional(), enrollmentConsent:z.literal(true).optional(),
  action:z.enum(["check","assign","issue","revoke"]),ward:z.string().trim().min(1).max(80).optional(),story:z.boolean(),approvedSlot:z.string().regex(/^\d{4}$/).optional()
}).strict();
const eligible=` FROM founding_members f JOIN customers c ON c.id=f.customer_id
 WHERE f.campaign_key='FOUNDING_1000' AND c.status='ACTIVE'
 AND (c.verification_status='VERIFIED' OR (
   c.verification_status='UNVERIFIED' AND f.founder_number BETWEEN 1 AND 74
   AND f.acquisition_source IN ('admin_in_person','admin_callback')
   AND c.enrollment_source='FOUNDER_ASSISTED' AND c.enrolled_by IS NOT NULL
   AND c.phone_hash IS NOT NULL))
 AND f.founder_number BETWEEN 1 AND 1000 AND f.founder_number NOT IN (555,777)
 AND NOT EXISTS (SELECT 1 FROM customer_memberships m WHERE m.customer_id=c.id
 AND m.tier_key='FOUNDING_1000' AND m.status<>'ACTIVE')`;
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const options={onRequest:authenticateStaff};
function allowed(actor:unknown){
 const a=actor as {roleKey:string,scopeType:string,mfaVerified:boolean,mfaEnabled:boolean,id:string};
 return a.roleKey==="platform_admin" && a.scopeType==="GLOBAL" && a.mfaEnabled && a.mfaVerified ? a.id : null;
}
type CardInput=z.infer<typeof form>;
const campaign="FOUNDING_1000";
async function inspectRegistry(data:CardInput,actor:string){
 let committed=false;
 const db=await getPool().connect();
 const slot=Number(data.number), assign=data.action==="assign";
 const result=(message:string,available=false,assigned=false)=>({message,available,assigned});
 try{
  await db.query(assign?"BEGIN":"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const state=await db.query(`SELECT capacity,allocated_count,active FROM founding_campaign_state
    WHERE campaign_key=$1 ${assign?"FOR UPDATE":""}`,[campaign]);
  const config=state.rows[0];
  if(!config)return result("Founding campaign unavailable.");
  if(slot===555||slot===777)return result("This number is on hold.");
  const found=await db.query(`SELECT id,verification_status,status,enrollment_source,enrolled_by,
    lower(trim(preferred_name))=lower(trim($2)) AS same_name
    FROM customers WHERE phone_hash=$1 ${assign?"FOR UPDATE":""}`,
    [hashPhone(data.phone),data.name]);
  let customer=found.rows[0];
  let source="admin_verified";
  if(!found.rowCount){
    if(slot>74)return result("Assisted enrollment is only available for numbers 0001 through 0074.");
    if(!config.active||slot>config.capacity||Number(config.allocated_count)>=Number(config.capacity))
      return result("The campaign is closed or full.");
    const taken=await db.query("SELECT 1 FROM founding_members WHERE campaign_key=$1 AND founder_number=$2",[campaign,slot]);
    if(taken.rowCount)return result("That number is already assigned. Check the mobile number. No record was changed.");
    if(!assign)return {...result("Number "+data.number+" is available. Confirm the applicant’s identity and enrollment consent below. No website account is required.",true),needsEnrollment:true};
    if(!data.assisted||!data.enrollmentConsent||data.approvedSlot!==data.number||!data.ward)
      return result("Check the registry again, then confirm identity, consent, ward and number.");
    source="admin_"+data.assisted;
    const created=await db.query(`INSERT INTO customers
      (phone_normalized,phone_hash,phone_masked,preferred_name,enrollment_source,enrollment_channel,enrolled_by,verification_status)
      VALUES ($1,$2,$3,$4,'FOUNDER_ASSISTED',$5,$6,'UNVERIFIED')
      ON CONFLICT DO NOTHING RETURNING id,status,verification_status,enrollment_source,enrolled_by,true AS same_name`,
      [normalizePhone(data.phone),hashPhone(data.phone),maskPhone(data.phone),data.name,
       data.assisted==="in_person"?"IN_STORE":"PHONE",actor]);
    if(created.rowCount!==1)return result("A customer record already exists. Check the registry again.");
    customer=created.rows[0];
  }else if(found.rowCount!==1)return result("Multiple records match. Request a registry review.");
  else if(assign && data.assisted)return result("The registry changed. Check the existing account before assigning.");
  if(customer.status!=="ACTIVE")return result("The customer account is inactive. Request a registry review.");
  const entries=await db.query(`SELECT f.founder_number, f.customer_id,f.acquisition_source, lower(trim(f.display_name))=lower(trim($4)) AS same_name,
    EXISTS(SELECT 1 FROM founder_story_keys k WHERE k.founder_id=f.id AND k.revoked_at IS NULL) AS has_card
    FROM founding_members f WHERE f.campaign_key=$1 AND (f.customer_id=$2 OR f.founder_number=$3)`,
    [campaign,customer.id,slot,data.name]);
  const own=entries.rows.find(row=>row.customer_id===customer.id);
  if(own && Number(own.founder_number)!==slot)
    return result("This customer already has founding number "+String(own.founder_number).padStart(4,"0")+". Use that number.");
  if(!own && entries.rowCount)return result("This number belongs to another account. Check the phone and assigned number.");
  if(own && !own.same_name)return result("The name does not match the founding registry. Use the registered full name.");
  if(customer.verification_status!=="VERIFIED" && !(customer.verification_status==="UNVERIFIED" &&
    customer.enrollment_source==="FOUNDER_ASSISTED" && customer.enrolled_by && slot<=74 &&
    ["admin_in_person","admin_callback"].includes(own?.acquisition_source??source)))
    return result("An existing account needs mobile verification. Complete phone verification in PASALHO before continuing.");
  const blocked=await db.query("SELECT 1 FROM customer_memberships WHERE customer_id=$1 AND tier_key='FOUNDING_1000' AND status<>'ACTIVE'",[customer.id]);
  if(blocked.rowCount)return result("The founding membership is inactive. Review its status first.");
  if(own)return result(own.has_card?"An active QR already exists. Use the saved card. Revoke only to replace it.":"Assignment verified. Confirm consent and tap Issue card.");
  if(slot>74)return result("No assignment found. Only 0001 through 0074 can be assigned here.");
  if(!customer.same_name)return result("The customer profile name is missing or different. Check the verified account name before assigning.");
  if(!config.active||slot>config.capacity||Number(config.allocated_count)>=Number(config.capacity))
    return result("The campaign is closed or full.");
  if(!assign)return result(data.number+" is available. Confirm the verified member’s ward and assign the number before issuing.",true);
  if(data.approvedSlot!==data.number||!data.ward)return result("Confirm the number and enter the member’s ward.");
  const inserted=await db.query(`INSERT INTO founding_members
    (campaign_key,customer_id,founder_number,display_name,ward,acquisition_source)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING founder_number`,
    [campaign,customer.id,slot,data.name,data.ward,source]);
  if(inserted.rowCount!==1 || Number(inserted.rows[0].founder_number)!==slot)
    return result("The registry did not accept this number. No assignment was saved. Check again.");
  if(data.assisted){
    await db.query(`INSERT INTO customer_audit_log
      (customer_id,entity_type,entity_id,action,new_values,performed_by)
      VALUES ($1,'CUSTOMER',$1,'CREATE',$2::jsonb,$3)`,
      [customer.id,JSON.stringify({source,slot,enrollmentConsent:true}),actor]);
  }
  const updated=await db.query(`UPDATE founding_campaign_state SET allocated_count=allocated_count+1,
    updated_at=NOW() WHERE campaign_key=$1 AND allocated_count=$2 AND allocated_count<capacity`,[campaign,config.allocated_count]);
  if(updated.rowCount!==1)return result("Campaign state changed. Check the registry again.");
  await db.query("COMMIT");
  committed=true;
  return result(data.number+" assigned. Confirm consent and tap Issue card.",false,true);
 }finally{
  try{if(!committed)await db.query("ROLLBACK")}finally{db.release()}
 }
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
  if(action==="check"||action==="assign"){
    const status=await inspectRegistry(parsed.data,actor);
    if(status.assigned)req.log.info({event:"founder_slot_assigned",actor,slot:number},"Founder assignment");
    return status;
  }
  const key=randomBytes(32).toString("base64url");
  const sql=action==="issue"?
   `INSERT INTO founder_story_keys(founder_id,customer_id,slot,issued_by,token_hash)
    SELECT id,customer_id,founder_number,$4,$5 FROM matched ON CONFLICT DO NOTHING`:
   `UPDATE founder_story_keys SET revoked_by=$4,revoked_at=now()
    WHERE revoked_at IS NULL AND founder_id IN (SELECT id FROM matched)`;
  const params=[Number(number),name,hashPhone(phone),actor];
  if(action==="issue")params.push(digest(key));
  const result=await getPool().query(`WITH matched AS (SELECT f.id,f.customer_id,f.founder_number,f.display_name ${action==="issue"?eligible:"FROM founding_members f JOIN customers c ON c.id=f.customer_id WHERE f.campaign_key='FOUNDING_1000'"}
    AND f.founder_number=$1 AND lower(trim(f.display_name))=lower(trim($2)) AND c.phone_hash=$3 FOR UPDATE OF f,c) ${sql} RETURNING (SELECT display_name FROM matched) AS registered_name`,params);
  if(result.rowCount!==1){
    if(action==="revoke")return reply.code(409).send({error:"No matching active QR was revoked. Check the registry first."});
    const status=await inspectRegistry(parsed.data,actor);
    return reply.code(409).send({...status,error:status.message});
  }
  return action==="issue"?{name:result.rows[0].registered_name,number,key,story:true}:{number};
 });
}
