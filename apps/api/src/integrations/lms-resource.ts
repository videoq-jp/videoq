import { asLmsSyncError } from '../application/lms-sync-error';
import { sha256Hex as digest } from '../shared/crypto';
import { createLmsResourceSyncRepository } from '../persistence/factory';
import { createLmsResourceService } from '../features/lms/resource-service';
import { lmsIdentity } from '../shared/lms-contracts';
import { features } from '../lib/deployment';
import type { LmsGrant as LmsResourceGrant } from '../persistence/contracts/lms-resource-repository';
import { ABANDONED_UPLOAD_MS } from '../features/maintenance/upload-reconcile-service';
import type { ResourceManifest } from '../domain/lms/lms-resource';
import type { LmsGrant } from '../domain/lms/lms-upload';
import { synchronizeLmsResourceWithRecovery } from '../features/lms/resource-service';
import { armMaintenance } from '../lib/task-scheduler';
import type { Bindings } from '../types/bindings';

export function syncLmsResourceWithRecovery(env: Bindings, grant: LmsGrant, externalId: string, manifest: ResourceManifest) {
  return synchronizeLmsResourceWithRecovery({
    sync: () => syncLmsResource(env, grant, externalId, manifest),
    now: Date.now, schedule: at => armMaintenance(env, at), abandonedUploadMs: ABANDONED_UPLOAD_MS,
  }, manifest);
}

export async function syncLmsResource(env:Bindings,grant:LmsResourceGrant,externalId:string,manifest:ResourceManifest){
 try {return await createLmsResourceService({
  youtube:()=>features(env).youtube,validExternalId:value=>lmsIdentity.safeParse(value).success,
  digest,repository:()=>createLmsResourceSyncRepository(env),
 }).sync(grant,externalId,manifest);}
 catch(error){throw asLmsSyncError(error)??error;}
}
