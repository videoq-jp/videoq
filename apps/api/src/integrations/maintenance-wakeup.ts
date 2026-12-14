import { ltiMaterialsEnabled } from '../features/lti/config';
import { MAINTENANCE_WINDOWS } from '../lib/scheduled-maintenance';
import { getNextMaintenanceWakeup } from '../repositories/maintenance-schedule-repository';
import type { Bindings } from '../types/bindings';

/** The next time maintenance must run, with the deployment's optional LTI materials sync taken into account. */
export function nextMaintenanceWakeup(env: Bindings) {
  return getNextMaintenanceWakeup(env, MAINTENANCE_WINDOWS, ltiMaterialsEnabled(env));
}
