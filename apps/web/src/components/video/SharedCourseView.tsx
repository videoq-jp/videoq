import { PUBLIC_DEMO_SHARE_SLUG } from '@videoq/trpc/public-demo';
import { ViewerPlayerLoading } from '@/components/video/ViewerPlayerLoading';
import { InlineLoading } from '@/components/common/InlineLoading';
import { ViewerPlayerFrame } from '@/components/video/ViewerPlayerFrame';
import { useViewerViewport } from '@/hooks/useViewerViewport';
import { CourseLearningDetails } from '@/components/video/CourseLearningDetails';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient, type VideoInCourse } from '@/lib/api';
import { StatusBadge } from '@/components/common/StatusBadge';
import { SharedVideoItemView } from '@/components/video/SharedVideoItemView';
import { Button } from '@/components/ui/button';
import { UtilityLink } from '@/components/ui/utility-link';
import { Link } from '@/lib/i18n';
import { ChipLabel } from '@/components/ui/chip-label';
import { ViewerHeader } from '@/components/video/ViewerHeader';
import { PanelTabs, type PanelTab } from '@/components/video/ViewerPanels';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { ChatPanelLoading } from '@/components/chat/ChatPanelFrame';
import { useVideoPlayback } from '@/hooks/useVideoPlayback';
import { useMobileTab } from '@/hooks/useMobileTab';
import { useSharedCourseQuery } from '@/hooks/useSharePageData';
import { useI18nNavigate } from '@/lib/i18n';
import { buildYoutubeEmbedSrc } from '@/lib/video/embed';
import { embedMustNotTrack, usePauseTrackingForKids } from '@/lib/video/kidsTracking';
import { VIEWER_GRID_CLASS, VIEWER_PLAYER_FRAME_CLASS } from '@/components/layout/layoutTokens';

// ── Video list item ───────────────────────────────────────────────────────────

interface VideoItemProps {
  video: VideoInCourse;
  isSelected: boolean;
  onSelect: (videoId: number) => void;
}

function VideoItem({ video, isSelected, onSelect }: VideoItemProps) {
  return <SharedVideoItemView title={video.title} isSelected={isSelected} onClick={() => onSelect(video.id)}
    status={<StatusBadge status={video.status} size="xs" className="mt-1 ml-0" />} />;
}

// ── Side panel tabs ───────────────────────────────────────────────────────────

// ── Shared course view ─────────────────────────────────────────────────────────────────

interface SharedCourseViewProps {
  shareToken: string;
  headerAction?: ReactNode;
  intro?: ReactNode;
  suggestedQuestions?: string[];
  onCitationPlay?: () => void;
  /** False on public courses, which offer no community Q&A (#2178). */
  communityQa?: boolean;
}

export function SharedCourseView({ shareToken, headerAction, intro, suggestedQuestions, onCitationPlay, communityQa = true }: SharedCourseViewProps) {
  const { t } = useTranslation();
  const navigate = useI18nNavigate();
  const viewportHeight = useViewerViewport();
  const [playerExpanded, setPlayerExpanded] = useState(true);
  const panelIdPrefix = useId();
  const pageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);

  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null);

  const { mobileTab: requestedTab, setMobileTab: setPanelTab, isMobile } = useMobileTab<PanelTab>('assistant');
  const courseQuery = useSharedCourseQuery(shareToken);
  const course = courseQuery.data ?? null;
  const error = courseQuery.error ? t('common.messages.shareLoadFailed') : null;
  const isLoading = courseQuery.isLoading;

  const selectedVideo = useMemo(() => {
    if (!course?.videos?.length) return null;
    const selected = selectedVideoId
      ? course.videos.find((video) => video.id === selectedVideoId)
      : null;
    return selected ?? course.videos[0];
  }, [course, selectedVideoId]);

  const { videoRef, handleVideoSelect, handleVideoCanPlay, handleVideoPlayFromTime, youtubeStartSeconds, youtubeSeekId } = useVideoPlayback({
    selectedVideo,
    onVideoSelect: setSelectedVideoId,
  });
  usePauseTrackingForKids(selectedVideo?.source_type === 'youtube' && embedMustNotTrack(selectedVideo));

  const panelTabs: PanelTab[] = isMobile ? ['assistant', 'videos', 'details'] : ['videos', 'assistant'];
  const activeTab = panelTabs.includes(requestedTab) ? requestedTab : 'assistant';

  const revealPlayer = () => {
    setPlayerExpanded(true);
    if (pageRef.current) pageRef.current.scrollTop = 0;
    if (contentRef.current) contentRef.current.scrollTop = 0;
  };

  const panelProps = (tab: PanelTab) => ({
    id: `${panelIdPrefix}-panel-${tab}`,
    role: 'tabpanel',
    'aria-labelledby': `${panelIdPrefix}-tab-${tab}`,
    // Hide without unmounting or display:none: a streaming answer and its scroll
    // position must survive switching tabs.
    className: `absolute inset-0 flex min-h-0 flex-col ${activeTab === tab ? '' : 'invisible'}`,
  });

  // ── Error ──────────────────────────────────────────────────────────────────

  if (!isLoading && (error || !course)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-solid-gray-50 gap-4">
        <p className="text-error-1">{error || t('common.messages.shareNotFound')}</p>
        <Button variant="solid" size="md" onClick={() => navigate('/')}>
          {t('common.actions.backToHome')}
        </Button>
      </div>
    );
  }

  // Registration fingerprints belong to the demo's provisioning script, not its lesson overview.
  const readableDescription = (description?: string) => {
    if (shareToken !== PUBLIC_DEMO_SHARE_SLUG) return description;
    return description?.replace(/^\[videoq-campus-basics-v1\]\s*/, '')
      .replace(/^\S+ sha256:[a-f0-9]{64}$/, '');
  };
  const learningDetails = <CourseLearningDetails key={shareToken} loading={isLoading} courseId={course?.id} shareSlug={shareToken} communityQa={communityQa}
    videoId={selectedVideo?.id} videoTitle={selectedVideo?.title} videoDescription={readableDescription(selectedVideo?.description)} courseDescription={readableDescription(course?.description)}
    onVideoPlay={(id, time) => { onCitationPlay?.(); handleVideoPlayFromTime(id, time); revealPlayer(); }} />;

  // ── Main ───────────────────────────────────────────────────────────────────

  return (
    <div ref={pageRef} data-course-viewer style={{ height: viewportHeight }} className="flex h-dvh flex-col overflow-hidden bg-white">
      <ViewerHeader title={course?.name ?? t(shareToken === PUBLIC_DEMO_SHARE_SLUG ? 'tryDemo.title' : 'navigation.coursesNav')}>
          {headerAction ?? (
            <ChipLabel variant="filled-1" color="blue" className="min-h-0 text-oln-14N-100">
              {t('videos.shared.publicBadge')}
            </ChipLabel>
          )}
      </ViewerHeader>

      {intro ? <div className="max-h-[22dvh] shrink-0 overflow-y-auto border-b border-solid-gray-420 px-4 py-1 lg:px-6 lg:py-2">{intro}</div> : null}

      <main className={VIEWER_GRID_CLASS}>
        {/* LEFT: player, then details that scroll under it */}
        <section ref={contentRef} aria-label={t('videos.shared.playerRegion')} className="shrink-0 lg:min-h-0 lg:overflow-y-auto">
          {isLoading ? <ViewerPlayerLoading expanded={playerExpanded} onExpandedChange={setPlayerExpanded} /> : <ViewerPlayerFrame title={selectedVideo?.title ?? t('videos.shared.playerPlaceholder')} expanded={playerExpanded} onExpandedChange={setPlayerExpanded}>
          <div className={`flex items-center justify-center bg-black ${VIEWER_PLAYER_FRAME_CLASS}`}>
            {selectedVideo ? (
              selectedVideo.source_type === 'youtube' && selectedVideo.youtube_embed_url ? (
                <iframe
                  key={`${selectedVideo.id}-${youtubeSeekId}`}
                  className="w-full h-full"
                  src={buildYoutubeEmbedSrc(selectedVideo.youtube_embed_url, youtubeStartSeconds)}
                  title={selectedVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : selectedVideo.file ? (
                <video
                  ref={videoRef}
                  key={selectedVideo.id}
                  controls
                  className="w-full h-full object-contain"
                  src={apiClient.getSharedVideoUrl(selectedVideo.file, shareToken)}
                  onCanPlay={handleVideoCanPlay}
                >
                  {t('common.messages.browserNoVideoSupport')}
                </video>
              ) : (
                <p className="text-solid-gray-200 text-std-17N-170">{t('videos.shared.videoNoFile')}</p>
              )
            ) : (
              <p className="text-solid-gray-200 text-std-17N-170 text-center px-4">{t('videos.shared.playerPlaceholder')}</p>
            )}
          </div>
          </ViewerPlayerFrame>}
          {!isMobile && learningDetails}
        </section>

        {/* RIGHT: one mounted chat beside the player on desktop, below it on mobile. */}
        <aside className="flex min-h-0 flex-1 flex-col border-t border-solid-gray-420 pb-[env(safe-area-inset-bottom)] lg:min-h-0 lg:border-l lg:border-t-0">
          <PanelTabs tabs={panelTabs} activeTab={activeTab} idPrefix={panelIdPrefix} onChange={setPanelTab} />
          <div className="relative min-h-0 flex-1">
            {isMobile && <div {...panelProps('details')}><div className="min-h-0 flex-1 overflow-y-auto">{learningDetails}</div></div>}
            <div {...panelProps('videos')}>
              {/* InlineLoading renders a <div>, which is invalid inside <p>. */}
              <div className="shrink-0 px-4 pt-3 text-dns-14N-130 text-solid-gray-600">
                {isLoading ? <InlineLoading /> : t('videos.courseDetail.videoCount', { count: course?.videos?.length ?? 0 })}
              </div>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
                {isLoading ? <div className="flex h-full items-center justify-center"><InlineLoading /></div> : course?.videos && course.videos.length > 0 ? (
                  course.videos.map((video) => (
                    <VideoItem
                      key={video.id}
                      video={video}
                      isSelected={selectedVideo?.id === video.id}
                      onSelect={(videoId) => {
                        handleVideoSelect(videoId);
                        revealPlayer();
                      }}
                    />
                  ))
                ) : (
                  <p className="text-center text-solid-gray-600 py-8 text-std-17N-170">
                    {t('videos.shared.noVideos')}
                  </p>
                )}
              </div>
            </div>
            <div {...panelProps('assistant')}>
              {isLoading ? <ChatPanelLoading suggestedQuestions={suggestedQuestions} shareToken={shareToken} showTitle={false} className="min-h-0 flex-1 border-0" /> : <ChatPanel
                onComposerFocus={() => { if (isMobile) setPlayerExpanded(false); }}
                courseId={course?.id}
                onVideoPlay={(videoId, startTime) => {
                  onCitationPlay?.();
                  handleVideoPlayFromTime(videoId, startTime);
                  revealPlayer();
                }}
                shareToken={shareToken}
                suggestedQuestions={suggestedQuestions}
                sendSuggestedQuestions={!!suggestedQuestions}
                showTitle={false}
                className="min-h-0 flex-1 border-0"
              />}
            </div>
          </div>
        </aside>
      </main>
      <footer className="shrink-0 border-t border-solid-gray-420 px-4 py-1 text-center lg:px-6">
        <UtilityLink asChild>
          <Link href="/privacy" target="_blank" rel="noopener">{t('legal.privacy.title')}</Link>
        </UtilityLink>
      </footer>
    </div>
  );
}
