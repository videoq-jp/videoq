/** Service-wide or per-feature stop announced by the API with a 503 JSON body. */
export type ServicePause =
  | { kind: 'service'; reason: 'preventive' | 'maintenance' }
  | { kind: 'feature'; feature: 'upload' | 'chat' };

export const SERVICE_PAUSE_EVENT = 'videoq:service-pause';

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

/** Parses the API error body; anything unknown is not treated as a stop. */
export function parseServicePause(status: number, body: unknown): ServicePause | null {
  if (status !== 503) return null;
  const error = record(record(body)?.error);
  const details = record(error?.details);
  if (error?.code === 'MIGRATION_PAUSED') {
    return { kind: 'service', reason: details?.reason === 'preventive' ? 'preventive' : 'maintenance' };
  }
  if (error?.code === 'FEATURE_PAUSED' && (details?.feature === 'upload' || details?.feature === 'chat')) {
    return { kind: 'feature', feature: details.feature };
  }
  return null;
}

/** Reads a clone so the caller can still consume the original response. */
export async function reportServicePause(response: Response): Promise<ServicePause | null> {
  if (response.status !== 503) return null;
  let body: unknown;
  try {
    body = await response.clone().json();
  } catch {
    return null;
  }
  const pause = parseServicePause(response.status, body);
  if (pause && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ServicePause>(SERVICE_PAUSE_EVENT, { detail: pause }));
  }
  return pause;
}
