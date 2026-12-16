import type { Bindings } from "../types/bindings";
import type { MaintenanceWindows } from "../persistence/contracts/maintenance-repository";
import { createMaintenanceRepository } from "../persistence/factory";
export type { MaintenanceWindows, MaintenanceWakeup } from "../persistence/contracts/maintenance-repository";

export async function getNextMaintenanceWakeup(env: Bindings, windows: MaintenanceWindows, materialsEnabled: boolean) {
  return (await createMaintenanceRepository(env, materialsEnabled)).getNextWakeup(windows);
}

export async function getNextMaterialsWakeup(env: Bindings, materialsEnabled: boolean) {
  return (await createMaintenanceRepository(env, materialsEnabled)).getNextMaterialsWakeup();
}
