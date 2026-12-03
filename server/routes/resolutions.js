"use strict";
const express=require("express");
const router=express.Router();
const {supaAdmin}=require("../supabaseClient");
const {requireUser}=require("../mw/auth");
const {notifyUser}=require("../lib/userNotify");
const {localizedPair}=require("../lib/messages");
const {parties,closeAndAward,ownerAndHelper}=require("../lib/resolutionCore");
// T1.9CC: the owner (the one who lost something) knows whether it is back, so the owner alone can
// mark the case solved: both cases close at once and the helper is told. A helper's proposal still
// waits for the owner to confirm (a helper must not close a case the owner has not got back).
const entityOf=(kind)=>kind==="MATCH"?"match":"observation";
async function closeByOwner(kind,id,p,ownerId,pending){
  const now=new Date().toISOString();
  let proposal;
  if(pending){const u=await supaAdmin.from("resolution_proposals").update({status:"ACCEPTED",responded_at:now}).eq("id",pending.id).select("*").single();if(u.error)throw u.error;proposal=u.data;}
  else{const x=await supaAdmin.from("resolution_proposals").insert({context_type:kind,context_id:id,proposed_by:ownerId,requested_from:ownerAndHelper(kind,p).helper,status:"ACCEPTED",responded_at:now}).select("*").single();if(x.error)throw x.error;proposal=x.data;}
  await closeAndAward(kind,id,p,now);
  const helper=ownerAndHelper(kind,p).helper;
  if(helper)await notifyUser({userId:helper,type:"RESOLUTION_CONFIRMED",entityType:entityOf(kind),entityId:id,titles:localizedPair("push.resolutionClosedByOwner.title"),bodies:localizedPair("push.resolutionClosedByOwner.body")});
  return proposal;
}
router.get("/context/:kind/:id",requireUser,async(req,res)=>{try{const kind=String(req.params.kind||"").toUpperCase(),id=String(req.params.id||"");const p=await parties(kind,id);if(!p||![p.a,p.b].includes(req.user.id))return res.status(404).json({error:"CONTEXT_NOT_FOUND"});const q=await supaAdmin.from("resolution_proposals").select("*").eq("context_type",kind).eq("context_id",id).order("created_at",{ascending:false}).limit(1).maybeSingle();if(q.error)throw q.error;const proposal=q.data||null;return res.json({ok:true,proposal,isOwner:ownerAndHelper(kind,p)?.owner===req.user.id,role:proposal?(proposal.proposed_by===req.user.id?"PROPOSER":proposal.requested_from===req.user.id?"RESPONDER":"PARTY"):"PARTY"});}catch(e){return res.status(500).json({error:e?.message||"RESOLUTION_CONTEXT_FAILED"});}});
router.post("/propose",requireUser,async(req,res)=>{try{const kind=String(req.body?.contextType||"").toUpperCase(),id=String(req.body?.contextId||"");if(!["MATCH","OBSERVATION"].includes(kind))return res.status(400).json({error:"INVALID_CONTEXT"});const p=await parties(kind,id);if(!p||![p.a,p.b].includes(req.user.id))return res.status(404).json({error:"CONTEXT_NOT_FOUND"});const other=req.user.id===p.a?p.b:p.a;const existing=await supaAdmin.from("resolution_proposals").select("*").eq("context_type",kind).eq("context_id",id).eq("status","PENDING").maybeSingle();if(existing.error)throw existing.error;if(ownerAndHelper(kind,p)?.owner===req.user.id){const proposal=await closeByOwner(kind,id,p,req.user.id,existing.data&&existing.data.requested_from===req.user.id?existing.data:null);return res.json({ok:true,proposal,closed:true});}if(existing.data)return res.status(409).json({error:"RESOLUTION_ALREADY_PENDING",proposal:existing.data});const x=await supaAdmin.from("resolution_proposals").insert({context_type:kind,context_id:id,proposed_by:req.user.id,requested_from:other}).select("*").single();if(x.error)throw x.error;await notifyUser({userId:other,type:"RESOLUTION_PROPOSED",entityType:kind==="MATCH"?"match":"observation",entityId:id,titles:localizedPair("push.resolutionProposed.title"),bodies:localizedPair("push.resolutionProposed.body")});return res.json({ok:true,proposal:x.data});}catch(e){return res.status(500).json({error:e?.message||"RESOLUTION_PROPOSE_FAILED"});}});
router.post("/:id/respond",requireUser,async(req,res)=>{try{const accept=req.body?.accept===true;const q=await supaAdmin.from("resolution_proposals").select("*").eq("id",req.params.id).eq("requested_from",req.user.id).eq("status","PENDING").maybeSingle();if(q.error)throw q.error;if(!q.data)return res.status(404).json({error:"PROPOSAL_NOT_FOUND"});const p=await parties(q.data.context_type,q.data.context_id);if(!p)return res.status(404).json({error:"CONTEXT_NOT_FOUND"});const now=new Date().toISOString();if(!accept){await supaAdmin.from("resolution_proposals").update({status:"REJECTED",responded_at:now}).eq("id",q.data.id);await notifyUser({userId:q.data.proposed_by,type:"RESOLUTION_REJECTED",entityType:q.data.context_type==="MATCH"?"match":"observation",entityId:q.data.context_id,titles:localizedPair("push.resolutionRejected.title"),bodies:localizedPair("push.resolutionRejected.body")});return res.json({ok:true,accepted:false});}
 await supaAdmin.from("resolution_proposals").update({status:"ACCEPTED",responded_at:now}).eq("id",q.data.id);
 // T1.9BP: closing the case and the bonus live in lib/resolutionCore.js (also used by the handover code).
 await closeAndAward(q.data.context_type,q.data.context_id,p,now);await notifyUser({userId:q.data.proposed_by,type:"RESOLUTION_CONFIRMED",entityType:q.data.context_type==="MATCH"?"match":"observation",entityId:q.data.context_id,titles:localizedPair("push.resolutionConfirmed.title"),bodies:localizedPair("push.resolutionConfirmed.body")});return res.json({ok:true,accepted:true});
}catch(e){return res.status(500).json({error:e?.message||"RESOLUTION_RESPONSE_FAILED"});}});
module.exports=router;
