import type { Clock } from '../contracts/Clock.js';
import type { AssertionActor } from '../assertions/contracts.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
export const TEMPORAL_STATES = ['active','pending-revalidation','superseded','closed','invalidated','disputed'] as const;
export type TemporalState = (typeof TEMPORAL_STATES)[number];
export const SUPPORT_STATUSES = ['direct','inherited-verified','inherited-unverified','computed','externally-observed','unsubstantiated'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export interface TemporalInterval { readonly from: string; readonly to?: string; }
export interface UnknownValidTime { readonly kind: 'unknown'; readonly reason: string; readonly provenance: string; }
export type ValidTime = TemporalInterval | UnknownValidTime;
export interface TemporalSegment { readonly segmentId:string; readonly representation:'direct'|'asserted'; readonly namespace:string; readonly predicate:string; readonly source:QualifiedRecordVersionRef; readonly target:QualifiedRecordVersionRef; }
export interface TemporalRevision { readonly revisionId:string; readonly segmentId:string; readonly ordinal:number; readonly state:TemporalState; readonly supportStatus:SupportStatus; readonly validTime:ValidTime; readonly transactionTime:TemporalInterval; readonly lifecycleActor:AssertionActor; }
const iso=(value:string,label:string):string=>{const parsed=new Date(value);if(!Number.isFinite(parsed.valueOf())||!value.endsWith('Z'))throw new Error(`${label} must be an RFC3339 UTC timestamp.`);return parsed.toISOString();};
export function temporalInterval(from:string,to?:string):TemporalInterval{const start=iso(from,'from');const end=to===undefined?undefined:iso(to,'to');if(end!==undefined&&end<=start)throw new Error('to must be strictly later than from.');return end===undefined?{from:start}:{from:start,to:end};}
export function unknownValidTime(reason:string,provenance:string):UnknownValidTime{if(!reason.trim()||!provenance.trim())throw new Error('Unknown valid time requires reason and provenance.');return {kind:'unknown',reason,provenance};}
export function containsValidTime(value:ValidTime,at:string):boolean{if('kind'in value)return false;const cut=iso(at,'at');return cut>=value.from&&(value.to===undefined||cut<value.to);}
export function coreTransactionTime(clock:Clock):TemporalInterval{return temporalInterval(clock.now());}
