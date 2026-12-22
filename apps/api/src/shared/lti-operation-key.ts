import { sha256Hex } from './crypto';
export type LtiOperationKind='material'|'tag';
export const operationReservationKey=(kind:LtiOperationKind,id:string)=>sha256Hex('videoq:lti-operation:v1:'+kind+':'+id.toLowerCase());
