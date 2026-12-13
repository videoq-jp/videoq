import { useEffect, useRef, useState } from 'react';
import { Link as DesignLink } from '@/components/ui/link';
import { useTranslation } from 'react-i18next';
import { ConnectedAppCard, DisconnectAppDialog } from '@/components/auth/ConnectedAppCard';
import { MessageAlert } from '@/components/common/MessageAlert';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import { LmsApiError, teachingApi, type TeachingConnection as Connection } from '@/lib/teachingApi';

export function MoodleConnectionSection({ embedded = false, headingLevel = 'h2', onConnectionCountChange }: { embedded?: boolean; headingLevel?: 'h2' | 'h3' | 'h4'; onConnectionCountChange?: (count: number) => void }) {
  const { t } = useTranslation();
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<string | null>(null);
  const [disconnectPending, setDisconnectPending] = useState(false);
  const [disconnectError, setDisconnectError] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const wasConfirming = useRef(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const data = await teachingApi.connections(abort.signal);
        setConnections(data.filter(connection => connection.active));
      } catch (error) {
        if (abort.signal.aborted) return;
        // Unconfigured deployments do not expose this optional section (404).
        // Any other failure is shown rather than silently hiding the section.
        if (!(error instanceof LmsApiError && error.status === 404)) setLoadFailed(true);
      }
    }
    void load();
    return () => abort.abort();
  }, []);
  useEffect(() => {
    onConnectionCountChange?.(connections?.length ?? 0);
  }, [connections, onConnectionCountChange]);
  useEffect(() => {
    if (disconnectError || disconnected) statusRef.current?.focus();
    else if (!disconnectTarget && wasConfirming.current) triggerRef.current?.focus();
    wasConfirming.current = disconnectTarget !== null;
  }, [disconnectTarget, disconnectError, disconnected]);
  if (connections === null) {
    if (!loadFailed) return null;
    return <section id="moodle" aria-label={embedded ? t('settings.moodle.title') : undefined} aria-labelledby={embedded ? undefined : 'moodle-heading'} className={embedded ? 'mb-3 scroll-mt-24' : 'scroll-mt-24 pt-6'}>
      {!embedded && <Heading size="20" className="mb-2"><HeadingTitle id="moodle-heading" level={headingLevel}>{t('settings.moodle.title')}</HeadingTitle></Heading>}
      <MessageAlert type="error" message={t('settings.moodle.loadError')} />
    </section>;
  }
  async function disconnect(id: string) {
    setDisconnectPending(true); setDisconnectError(false); setDisconnected(false);
    try {
      await teachingApi.disconnect(id);
      setConnections(current => current?.filter(connection => connection.id !== id) ?? null);
      setDisconnected(true);
    } catch { setDisconnectError(true); }
    finally { setDisconnectPending(false); setDisconnectTarget(null); }
  }
  const target = connections.find(connection => connection.id === disconnectTarget);
  const setupGuide = <DesignLink icon={{}} href="https://github.com/videoq-jp/videoq-moodle#installation" target="_blank" rel="noopener noreferrer">{t('settings.moodle.setupGuide')}</DesignLink>;
  return (
    <section id="moodle" aria-label={embedded ? t('settings.moodle.title') : undefined} aria-labelledby={embedded ? undefined : 'moodle-heading'} className={embedded ? 'mb-3 scroll-mt-24' : 'scroll-mt-24 pt-6'}>
      {!embedded && <Heading size="20" className="mb-2"><HeadingTitle id="moodle-heading" level={headingLevel}>{t('settings.moodle.title')}</HeadingTitle></Heading>}
      {!embedded && connections.length === 0 && <p className="mb-4 text-std-17N-170 text-solid-gray-600">{t('settings.moodle.description')}</p>}
      {(disconnectError || disconnected) && <div ref={statusRef} tabIndex={-1} className="mb-5 focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-2">
        <MessageAlert type={disconnectError ? 'error' : 'success'} message={t(disconnectError ? 'settings.connectedApps.errorRevoking' : 'settings.connectedApps.successRevoked')} />
      </div>}
      {connections.length > 0 && <ul aria-label={t('settings.moodle.title')} className="space-y-3">
        {connections.map(connection => <li key={connection.id} data-connection-id={connection.id}>
          <ConnectedAppCard
            name={connection.name}
            subtitle={(connection.provider === 'classroom' ? 'Google Classroom' : 'Moodle') + ' · ' + connection.contextId}
            headingLevel={embedded ? headingLevel : 'h3'}
            disabled={disconnectPending}
            disconnecting={disconnectPending && disconnectTarget === connection.id}
            onDisconnect={(event) => {
              triggerRef.current = event.currentTarget;
              setDisconnectTarget(connection.id);
              setDisconnectError(false);
              setDisconnected(false);
            }}
          >
            {setupGuide}
          </ConnectedAppCard>
        </li>)}
      </ul>}
      {connections.length === 0 && <div className="text-std-17N-170">
        {!embedded && <p className="mb-3">{t('settings.moodle.empty')}</p>}
        {setupGuide}
      </div>}
      <DisconnectAppDialog
        open={target !== undefined}
        name={target?.name ?? t('settings.moodle.title')}
        subtitle={target?.contextId}
        description={t('settings.moodle.disconnectDescription')}
        pending={disconnectPending}
        onOpenChange={(open) => { if (!open) setDisconnectTarget(null); }}
        onConfirm={() => { if (target) void disconnect(target.id); }}
      />
    </section>
  );
}
