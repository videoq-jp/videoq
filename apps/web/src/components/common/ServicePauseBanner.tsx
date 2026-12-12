import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageAlert } from './MessageAlert';
import { SERVICE_PAUSE_EVENT, type ServicePause } from '@/lib/servicePause';

function messageKey(pause: ServicePause): string {
  if (pause.kind === 'feature') return `servicePause.feature.${pause.feature}`;
  return `servicePause.service.${pause.reason}`;
}

/** Shows the latest stop announced by an API 503 (preventive stop, maintenance or a stopped feature). */
export function ServicePauseBanner() {
  const { t } = useTranslation();
  const [pause, setPause] = useState<ServicePause | null>(null);
  useEffect(() => {
    const listener = (event: Event) => setPause((event as CustomEvent<ServicePause>).detail);
    window.addEventListener(SERVICE_PAUSE_EVENT, listener);
    return () => window.removeEventListener(SERVICE_PAUSE_EVENT, listener);
  }, []);
  if (!pause) return null;
  return <MessageAlert type="warning" message={t(messageKey(pause))} className="m-4" />;
}
