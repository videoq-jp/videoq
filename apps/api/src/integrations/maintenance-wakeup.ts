import { MAINTENANCE_WINDOWS } from '../lib/scheduled-maintenance';
import { getNextMaintenanceWakeup } from '../repositories/maintenance-schedule-repository';
import type { Bindings } from '../types/bindings';

/** The next time maintenance must run. */
export function nextMaintenanceWakeup(env: Bindings) {
  return getNextMaintenanceWakeup(env, MAINTENANCE_WINDOWS);
}
