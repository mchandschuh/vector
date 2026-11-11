import { normalizeSystemContextProposalInput, SystemContextProposalError } from './SystemContextProposalContract.mjs';

export class SystemContextProposalService {
  constructor(records){if(!records?.get||!records?.getHistory||!records?.update)throw new SystemContextProposalError('RECORDS_REQUIRED','Generic records façade is required.');this.records=records;}
  async apply(input,{namespace}={}){
    const n=normalizeSystemContextProposalInput(input,namespace),design=await this.current(n.designSpecRef.logicalId,n.designSpecRef.namespace);
    const prior=design.payload?.systemContextProposal;
    if(prior?.sourceIdempotencyKey===n.sourceIdempotencyKey){if(prior.inputDigest!==n.inputDigest)fail('IDEMPOTENCY_CONFLICT','The proposal key was used for different content.');return result('unchanged',design,n,true);}
    if(!same(ref(design),n.designSpecRef))fail('DESIGN_SPEC_STALE',`The design-spec reference is not current: expected ${JSON.stringify(n.designSpecRef)}, current ${JSON.stringify(ref(design))}.`);
    if(design.logicalType!=='design-spec'||design.payload?.lifecycle!=='proposed')fail('DESIGN_SPEC_INVALID','Target must be a current proposed design-spec.');
    await this.exact(n.productRef,'feature','PRODUCT');if(!same(design.payload.product,n.productRef))fail('PRODUCT_MISMATCH','Design product and proposal product differ.');
    for(const r of n.requirementRefs){const x=await this.exact(r,'requirement','REQUIREMENT');if(x.payload?.status!=='approved')fail('REQUIREMENT_INVALID','Requirements must be approved.');}
    for(const r of n.decisionRefs){const x=await this.exact(r,'decision','DECISION');if(x.payload?.status!=='accepted')fail('DECISION_INVALID','Architecture decisions must be accepted.');}
    for(const u of n.proposal.materialUnknowns){const x=await this.exact(u.issueRef,'planning-issue','ISSUE');if(!same(x.payload?.product,n.productRef))fail('ISSUE_PRODUCT_MISMATCH','Unknown issue must belong to this exact product.');}
    const payload=structuredClone(design.payload);payload.systemBoundary=n.proposal.systemBoundary;payload.actors=n.proposal.actors;payload.externalSystems=n.proposal.externalSystems;payload.flows=n.proposal.flows;payload.views=n.proposal.views;payload.unresolvedIssueRefs=n.proposal.materialUnknowns.map(x=>x.issueRef);payload.sourceRefs=unique([...payload.sourceRefs,...n.requirementRefs,...n.decisionRefs,...payload.unresolvedIssueRefs]);payload.systemContextProposal={sourceIdempotencyKey:n.sourceIdempotencyKey,inputDigest:n.inputDigest,baseDesignRef:n.designSpecRef,productRef:n.productRef,requirementRefs:n.requirementRefs,decisionRefs:n.decisionRefs,materialUnknowns:n.proposal.materialUnknowns};
    const updated=await this.records.update(design.logicalId,{expectedVersion:design.currentVersion??design.version,payload,changeReason:'P9-61 system context proposal'},design.namespace);
    return result('updated',updated,n,false);
  }
  async current(id,ns){const logical=await this.records.get(id,ns),history=await this.records.getHistory(id,ns),version=logical.currentVersion??logical.version;return history.find(x=>(x.currentVersion??x.version)===version)||[...history].sort((a,b)=>(b.currentVersion??b.version)-(a.currentVersion??a.version))[0]||logical;}
  async exact(r,type,prefix){const h=await this.records.getHistory(r.logicalId,r.namespace);const x=h.find(v=>(v.currentRecordId??v.recordId)===r.recordId&&(v.currentVersion??v.version)===r.version);if(!x||x.logicalType!==type)fail(`${prefix}_INVALID`,`${prefix} exact ref is invalid.`);const c=await this.current(r.logicalId,r.namespace);if(!same(ref(c),r))fail(`${prefix}_STALE`,`${prefix} exact ref is stale.`);return x;}
}
function result(status,record,n,replayed){return Object.freeze({status,persisted:true,replayed,authoritative:false,finalized:false,current:false,ready:false,designSpec:ref(record),inputDigest:n.inputDigest});}
function ref(x){return{namespace:x.namespace,logicalId:x.logicalId,recordId:x.currentRecordId??x.recordId,version:x.currentVersion??x.version};}function key(x){return`${x?.namespace}\0${x?.logicalId}\0${x?.recordId}\0${x?.version}`;}function same(a,b){return key(a)===key(b);}function unique(v){return[...new Map(v.map(x=>[key(x),x])).values()].sort((a,b)=>key(a).localeCompare(key(b)));}function fail(c,m){throw new SystemContextProposalError(c,m);}