import {createLmsResourceReadRepository} from '../persistence/factory';
import type {LmsGrant} from '../persistence/contracts/lms-resource-repository';
import type {Bindings} from '../types/bindings';
export type {LmsGrant} from '../persistence/contracts/lms-resource-repository';
export async function getLmsResource(env:Bindings,grant:LmsGrant,externalId:string){return (await createLmsResourceReadRepository(env)).get(grant,externalId);}
