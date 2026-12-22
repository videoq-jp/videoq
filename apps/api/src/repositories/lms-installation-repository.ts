import {createLmsInstallationRepository} from '../persistence/factory';
import type {Bindings} from '../types/bindings';
export async function disconnectLmsInstallation(env:Bindings,ownerUserId:string,installationId:string){return (await createLmsInstallationRepository(env)).disconnect(ownerUserId,installationId);}
export async function listActiveLmsInstallations(env:Bindings,ownerUserId:string){return (await createLmsInstallationRepository(env)).listActive(ownerUserId);}
