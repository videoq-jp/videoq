'use client';
import { cloneElement, createContext, Suspense, useCallback, useContext, useLayoutEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { useFetcher, useRevalidator } from 'react-router';
import { useCourseVideoSelection } from '../hooks/useCourseVideoSelection';
import { useVideoPlayback } from '../hooks/useVideoPlayback';
import { buildYoutubeEmbedSrc } from '../lib/video/embed';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { useSessionAdmission } from './session-admission';
import { courseSelectionToken } from './course-selection-token';
import { preparedElement } from './prepared-element';
import type { PreparedCourseVideo } from './course-selection-contract';
import type { loader } from './course-selection-route';
import type { loader as sharedLoader } from './shared-course-selection-route';

type Props = {
  subject: string; courseId: number; snapshot: string; action: string; enabled?: boolean;
  videos: readonly { id: number; title: string }[]; initial: PreparedCourseVideo;
  loading: ReactNode; failure: ReactNode; retry: ReactElement<ComponentProps<'button'>>; children: ReactNode;
};
export type PreparedSelectionProps = Omit<Props, 'subject'> & {
  admitted: boolean; identity: { kind: 'private'; subject: string } | { kind: 'shared'; slug: string };
  subscribePause?: (pause: () => void) => () => void;
};
type Attempt = { id: number; token: string; expired: boolean };
type State = { enabled: boolean; revision: string; attempt: Attempt | null; accepted: PreparedCourseVideo | null; seen?: unknown; failed: boolean };
type Playback = ReturnType<typeof useVideoPlayback>;
type Selection = {
  view: PreparedCourseVideo | null; initial: PreparedCourseVideo; selectedId: number | null; title: string | undefined;
  enabled: boolean; pending: boolean; failed: boolean; busy: boolean; loading: ReactNode; failure: ReactNode; retryView: Props['retry'];
  select: (id: number) => void; playFromTime: (id: number, time: string) => void; clear: (id: number) => void; retry: () => void;
  playback: Playback;
};
const SelectionContext = createContext<Selection | null>(null);
export function useCourseSelection() {
  const selection = useContext(SelectionContext);
  if (!selection) throw new Error('Missing course selection');
  return selection;
}

/** A new verified owner/course/locale owns a completely new fetcher and media lifetime. */
export function CourseSelection(props: Props) {
  const admitted = useSessionAdmission(props.subject);
  return <PreparedCourseSelection key={JSON.stringify([props.subject, props.courseId, props.action, props.videos.length === 0])} {...props} admitted={admitted} identity={{ kind: 'private', subject: props.subject }} />;
}
/** Shared media lifetime and fetch protocol; callers supply distinct admission. */
export function PreparedCourseSelection(props: PreparedSelectionProps) {
  const { identity, courseId, action, snapshot, videos, initial, subscribePause } = props;
  const enabled = props.enabled !== false && props.admitted;
  const { revalidate } = useRevalidator();
  const { selectedVideoId, selectVideo, clearVideo, lifetime } = useCourseVideoSelection(JSON.stringify([identity, courseId, action]), videos.map(video => video.id));
  const [base] = useState(snapshot);
  const [state, setState] = useState<State>({ enabled, revision: snapshot, attempt: null, accepted: initial.playback ? initial : null, failed: false });
  const { load, reset, data, state: fetchState } = useFetcher<typeof loader | typeof sharedLoader>();
  const response = data?.selection;
  const sharedRefresh = identity.kind === 'shared' && state.revision !== snapshot;
  if (state.enabled !== enabled || state.revision !== snapshot) setState({ ...state, enabled, revision: snapshot,
    accepted: !enabled ? null : sharedRefresh ? initial.playback?.id === selectedVideoId ? initial : null
      : state.revision !== snapshot && !state.attempt && initial.playback?.id === selectedVideoId ? initial : state.accepted,
    attempt: sharedRefresh && initial.playback?.id === selectedVideoId ? null : (!enabled || sharedRefresh) && state.attempt ? { ...state.attempt, expired: true } : state.attempt,
    failed: state.enabled !== enabled || sharedRefresh ? false : state.failed });
  if (selectedVideoId === null && (state.attempt || state.accepted || state.failed)) setState({ enabled, revision: snapshot, attempt: null, accepted: null, failed: false });
  if (enabled && state.attempt && state.attempt.id !== selectedVideoId && initial.playback?.id === selectedVideoId) {
    setState(current => ({ ...current, attempt: null, accepted: initial, failed: false }));
  }
  const attempt = state.attempt;
  const matchesCourse = response && ('courseId' in response ? response.courseId === courseId : identity.kind === 'shared');
  const belongs = enabled && !!attempt && !attempt.expired && response?.view === base && response.request === attempt.token && matchesCourse && response.videoId === selectedVideoId && attempt.id === selectedVideoId;
  const correctIdentity = response?.ok && (identity.kind === 'private' ? 'subject' in response && response.subject === identity.subject : 'slug' in response && response.slug === identity.slug);
  const accepted = belongs && response.ok && correctIdentity && response.playback?.id === selectedVideoId;
  if (accepted && state.seen !== response) setState({ ...state, accepted: response, seen: response, failed: false });
  const view = !enabled ? null : selectedVideoId === null ? initial.playback === null ? initial : null
    : state.accepted?.playback?.id === selectedVideoId ? state.accepted
      : !attempt && initial.playback?.id === selectedVideoId ? initial : null;
  const pending = view === null;
  const failed = enabled && (state.failed || (!!attempt && fetchState === 'idle' && !!response && !accepted && (response.request === attempt.token || response !== state.seen)));
  const playback = useVideoPlayback({ selectedVideo: view?.playback ?? null, onVideoSelect: selectVideo, scope: lifetime, requireBoundVideo: true });
  const { cancelPendingVideo } = playback;
  const active = useRef(true), desired = useRef(selectedVideoId), available = useRef(new Set(videos.map(video => video.id)));
  const allowed = useRef(enabled), previouslyEnabled = useRef(enabled);
  const currentAttempt = useRef<Attempt | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const oldIds = useRef(new Set(videos.map(video => video.id)));
  useLayoutEffect(() => {
    allowed.current = enabled; desired.current = selectedVideoId; available.current = new Set(videos.map(video => video.id));
    for (const id of oldIds.current) if (!available.current.has(id)) { clearVideo(id); playback.cancelPendingVideo(id); }
    oldIds.current = available.current;
  });
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; clearTimeout(timer.current); reset(); }; }, [reset]);
  useLayoutEffect(() => subscribePause?.(() => {
    if (!allowed.current) return;
    allowed.current = false; clearTimeout(timer.current);
    if (desired.current !== null) cancelPendingVideo(desired.current);
    if (currentAttempt.current) currentAttempt.current.expired = true;
    reset();
  }), [subscribePause, reset, cancelPendingVideo]);
  useLayoutEffect(() => { if (accepted || (fetchState === 'idle' && response?.request === attempt?.token)) clearTimeout(timer.current); }, [accepted, response, fetchState, attempt?.token]);
  const missing = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (belongs && !response.ok && response.missing && missing.current !== response.request) {
      missing.current = response.request; void revalidate().catch(() => {});
    }
  }, [belongs, response, revalidate]);
  const notified = useRef<unknown>(undefined);
  useLayoutEffect(() => {
    if (belongs && response.ok && !correctIdentity && notified.current !== response) {
      notified.current = response; notifySession(SESSION_CHECK_EVENT);
    }
  }, [belongs, response, correctIdentity]);
  const begin = useCallback((id: number) => {
    if (!active.current || !allowed.current || desired.current !== id || !available.current.has(id)) return;
    const next = { id, token: courseSelectionToken(), expired: false };
    currentAttempt.current = next; clearTimeout(timer.current);
    setState(current => ({ ...current, attempt: { ...next }, failed: false }));
    timer.current = setTimeout(() => {
      if (active.current && currentAttempt.current === next) {
        next.expired = true; setState(current => ({ ...current, attempt: { ...next }, failed: true }));
      }
    }, 15000);
    void load(`${action}?_view=${encodeURIComponent(base)}&_request=${next.token}&_video=${id}`).catch(() => {
      if (active.current && currentAttempt.current === next) {
        clearTimeout(timer.current); next.expired = true; setState(current => ({ ...current, attempt: { ...next }, failed: true }));
      }
    });
  }, [load, action, base]);
  const previousSnapshot = useRef(snapshot);
  useLayoutEffect(() => {
    const refreshed = identity.kind === 'shared' && previousSnapshot.current !== snapshot; previousSnapshot.current = snapshot;
    const wasEnabled = previouslyEnabled.current, resumed = enabled && !wasEnabled; previouslyEnabled.current = enabled;
    if (!enabled) {
      if (wasEnabled) reset();
      clearTimeout(timer.current);
      if (selectedVideoId !== null) cancelPendingVideo(selectedVideoId);
      if (currentAttempt.current) {
        currentAttempt.current.expired = true;
      }
    } else if (selectedVideoId === null) {
      clearTimeout(timer.current); currentAttempt.current = null;
    } else if (!attempt && initial.playback?.id === selectedVideoId) {
      clearTimeout(timer.current); currentAttempt.current = null;
    } else if (refreshed || (resumed && !!attempt) || (!attempt && initial.playback?.id !== selectedVideoId) || (attempt && attempt.id !== selectedVideoId)) begin(selectedVideoId);
  }, [enabled, selectedVideoId, attempt, state.accepted, state.failed, initial, begin, cancelPendingVideo, reset, identity.kind, snapshot]);
  const select = (id: number) => {
    if (!enabled || !active.current || !allowed.current || !available.current.has(id)) return;
    playback.videoRef.current?.pause(); playback.handleVideoSelect(id);
  };
  const playFromTime = (id: number, time: string) => {
    if (!enabled || !active.current || !allowed.current || !available.current.has(id)) return;
    if (view?.playback?.id !== id) playback.videoRef.current?.pause();
    playback.handleVideoPlayFromTime(id, time);
  };
  return <SelectionContext value={{ view, initial, selectedId: selectedVideoId, title: videos.find(video => video.id === selectedVideoId)?.title,
    enabled, pending, failed, busy: fetchState !== 'idle' && !attempt?.expired, loading: props.loading, failure: props.failure, retryView: props.retry,
    select, playFromTime, clear: id => { clearVideo(id); playback.cancelPendingVideo(id); }, retry: () => { if (desired.current !== null) begin(desired.current); }, playback,
  }}>{props.children}</SelectionContext>;
}

export function CourseMediaSlot() {
  const selection = useCourseSelection();
  if (!selection.enabled) return null;
  return <Suspense fallback={selection.loading}>{selection.view ? <BoundCourseMedia view={selection.view} playback={selection.playback} /> : selection.failed ? null : selection.loading}</Suspense>;
}
function BoundCourseMedia({ view, playback }: { view: PreparedCourseVideo; playback: Playback }) {
  const id = view.playback?.id ?? 0;
  const { bindVideo } = playback;
  const bind = useCallback((node: HTMLVideoElement | null) => node ? bindVideo(id, node) : undefined, [id, bindVideo]);
  if (view.kind === 'file') return cloneElement(preparedElement<ComponentProps<'video'>>(view.media), { key: id, ref: bind, onCanPlay: playback.handleVideoCanPlay });
  if (view.kind === 'youtube') {
    const media = preparedElement<ComponentProps<'iframe'>>(view.media);
    return cloneElement(media, { key: `${id}-${playback.youtubeSeekId}`, src: buildYoutubeEmbedSrc(media.props.src ?? '', playback.youtubeStartSeconds) });
  }
  return view.media;
}
export function CourseHeadingSlot() {
  const selection = useCourseSelection();
  if (!selection.enabled) return null;
  return <Suspense fallback={null}>{selection.view ? selection.view.heading : selection.title ? <PendingHeading template={selection.initial.heading} title={selection.title} /> : null}</Suspense>;
}
function PendingHeading({ template, title }: { template: ReactNode; title: string }) {
  return cloneElement(preparedElement<ComponentProps<'h2'>>(template), { title, children: title });
}
export function CourseOverviewSlot() {
  const selection = useCourseSelection();
  if (!selection.enabled) return null;
  return <Suspense fallback={selection.loading}>{selection.view ? selection.view.overview : selection.failed ? null : selection.loading}</Suspense>;
}
export function CourseSelectionStatus() {
  const selection = useCourseSelection();
  if (!selection.failed) return null;
  return <>{selection.failure}{cloneElement(preparedElement<ComponentProps<'button'>>(selection.retryView), { disabled: selection.busy, onClick: selection.retry })}</>;
}
