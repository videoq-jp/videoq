import { GroupEditDialog } from './GroupEditDialog';
import { CourseVideoListView, CourseVideoListEmptyView } from './CourseVideoListView';
import { ViewerPlayerLoading } from '@/components/video/ViewerPlayerLoading';
import { canManageCourse } from '@/application/course-access';
import { CoursePlayerPanelView } from '@/components/video/CoursePlayerPanelView';
import { ViewerPlayerFrame } from '@/components/video/ViewerPlayerFrame';
import { useCourseViewerLayout } from '@/hooks/useCourseViewerLayout';
import { CourseLearningDetails } from '@/components/video/CourseLearningDetails';
import { features } from "@/lib/deployment";
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  ArrowLeft,
  BarChart3,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Users,
  LogOut,
  Globe,
} from 'lucide-react';
import { usePublicCoursesAvailable } from '@/hooks/usePublicCourse';
import { apiClient, type VideoCourse, type VideoInCourse } from '@/lib/api';
import { buildYoutubeEmbedSrc } from '@/lib/video/embed';
import { embedMustNotTrack, usePauseTrackingForKids } from '@/lib/video/kidsTracking';
import { Link } from '@/lib/i18n';
import { ViewerActionsMenu } from '@/components/video/ViewerActionsMenu';
import { ViewerHeader } from '@/components/video/ViewerHeader';
import { PanelTabs } from '@/components/video/ViewerPanels';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { ChatPanelLoading } from '@/components/chat/ChatPanelFrame';
import { DashboardDialog } from '@/components/dashboard/DashboardDialog';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { InlineSpinner } from '@/components/common/InlineSpinner';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Button } from '@/components/ui/button';
import { MenuList, MenuListItem, MenuListItemButton } from '@/components/ui/menu-list';
import { ChipLabel } from '@/components/ui/chip-label';
import { UtilityLink } from '@/components/ui/utility-link';
import { CourseParticipantsDialog } from './CourseParticipantsDialog';
import { SortableVideoItem } from './SortableVideoItem';
import { PickFromLibraryDialog } from './PickFromLibraryDialog';
import { ShareLinkDialog } from './ShareLinkDialog';
import { PublicCourseDialog } from './PublicCourseDialog';
import { VIEWER_GRID_CLASS } from '@/components/layout/layoutTokens';

interface VideoCourseDetailViewProps {
  course: VideoCourse | null;
  courseId: number | null;
  isLoading: boolean;
  error: string | null;
  selectedVideo: VideoInCourse | null;
  deleteError: string | null;
  isDeleting: boolean;
  /** Id of the video whose removal is in flight, or null when idle. */
  removingVideoId: number | null;
  isReordering: boolean;
  isEditing: boolean;
  editedName: string;
  editedDescription: string;
  updateError: string | null;
  isUpdating: boolean;
  isAddModalOpen: boolean;
  isMembersModalOpen: boolean;
  isLeaving: boolean;
  isMobile: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  youtubeStartSeconds: number | null;
  youtubeSeekId: number;
  shareSlug: string;
  shareLink: string | null;
  isGeneratingLink: boolean;
  isDeletingLink: boolean;
  isCopied: boolean;
  onOpenAddModalChange: (open: boolean) => void;
  onOpenMembersModalChange: (open: boolean) => void;
  onStartEditing: () => void;
  onCancelEdit: () => void;
  onEditedNameChange: (name: string) => void;
  onEditedDescriptionChange: (description: string) => void;
  onUpdateCourse: () => void;
  onDeleteCourse: () => void;
  onLeaveGroup: () => void;
  onVideoSelect: (videoId: number) => void;
  onRemoveVideo: (videoId: number) => Promise<void> | void;
  onDragEnd: (event: DragEndEvent) => Promise<void> | void;
  onVideoCanPlay: () => void;
  onVideoPlayFromTime: (videoId: number, startTime: string) => void;
  onGenerateShareLink: (shareSlug: string) => Promise<void> | void;
  onDeleteShareLink: () => void;
  onCopyShareLink: () => void;
}

function GroupVideoList({
  course,
  selectedVideo,
  isMobile,
  sensors,
  onOpenAdd,
  onVideoSelect,
  onRemoveVideo,
  removingVideoId,
  isMutationPending,
  onDragEnd,
  canManage,
}: {
  course: VideoCourse;
  selectedVideo: VideoInCourse | null;
  isMobile: boolean;
  sensors: ReturnType<typeof useSensors>;
  onOpenAdd: () => void;
  onVideoSelect: (videoId: number) => void;
  onRemoveVideo: (videoId: number) => Promise<void> | void;
  removingVideoId: number | null;
  isMutationPending: boolean;
  onDragEnd: (event: DragEndEvent) => Promise<void> | void;
  canManage: boolean;
}) {
  const { t } = useTranslation();

  return (
    <CourseVideoListView count={<ChipLabel variant="filled-1" color="gray" className="min-h-0 shrink-0 text-oln-14N-100">
            {t('videos.courseDetail.videoCount', { count: course.videos?.length ?? 0 })}
          </ChipLabel>} add={canManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenAdd}
              disabled={isMutationPending}
              aria-label={t('videos.courseDetail.pickFromLibrary')}
              className="ml-auto min-w-9 shrink-0 px-2.5"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          ) : null}>
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {course.videos && course.videos.length > 0 ? (
            <DndContext
              // SortableVideoItem disables dragging on mobile. Keep the sensor
              // list stable across resize for dnd-kit's effect dependencies.
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={(event) => { void onDragEnd(event); }}
            >
              <SortableContext items={course.videos.map((video) => video.id)} strategy={verticalListSortingStrategy}>
                {course.videos.map((video) => (
                  <SortableVideoItem
                    key={video.id}
                    video={video}
                    isSelected={selectedVideo?.id === video.id}
                    isMobile={isMobile}
                    canManage={canManage}
                    onSelect={(videoId) => {
                      onVideoSelect(videoId);
                    }}
                    onRemove={(id) => { void onRemoveVideo(id); }}
                    isRemoving={removingVideoId === video.id}
                    isMutationPending={isMutationPending}
                  />
                ))}
              </SortableContext>
            </DndContext>
          ) : (
            <CourseVideoListEmptyView message={t('videos.courseDetail.videoListEmpty')}
              hint={canManage ? t('videos.courseDetail.videoListEmptyHint') : undefined}
              add={<Button type="button" variant="outline" size="sm" onClick={onOpenAdd} disabled={isMutationPending}>
                {t('videos.courseDetail.pickFromLibrary')}
              </Button>} />
          )}
        </div>
    </CourseVideoListView>
  );
}

function GroupPlayerPanel({
  selectedVideo,
  videoRef,
  youtubeStartSeconds,
  youtubeSeekId,
  onVideoCanPlay,
  expanded,
  onExpandedChange,
}: {
  selectedVideo: VideoInCourse | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  youtubeStartSeconds: number | null;
  youtubeSeekId: number;
  onVideoCanPlay: () => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  usePauseTrackingForKids(selectedVideo?.source_type === 'youtube' && embedMustNotTrack(selectedVideo));

  return (
    <ViewerPlayerFrame title={selectedVideo?.title ?? t('videos.courseDetail.playerPlaceholder')} expanded={expanded} onExpandedChange={onExpandedChange}>
      <CoursePlayerPanelView>
          {selectedVideo ? (
            features.youtube && selectedVideo.source_type === 'youtube' && selectedVideo.youtube_embed_url ? (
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
                src={apiClient.getVideoUrl(selectedVideo.file)}
                onCanPlay={onVideoCanPlay}
              >
                {t('common.messages.browserNoVideoSupport')}
              </video>
            ) : (
              <p className="text-solid-gray-200 text-std-17N-170">{t('videos.courseDetail.videoNoFile')}</p>
            )
          ) : (
            <p className="text-solid-gray-200 text-std-17N-170 text-center px-4">{t('videos.courseDetail.playerPlaceholder')}</p>
          )}
      </CoursePlayerPanelView>
    </ViewerPlayerFrame>
  );
}

export function VideoCourseDetailView({
  course,
  courseId,
  isLoading,
  error,
  selectedVideo,
  deleteError,
  isDeleting,
  isEditing,
  editedName,
  editedDescription,
  updateError,
  isUpdating,
  isAddModalOpen,
  isMembersModalOpen,
  isLeaving,
  isMobile,
  videoRef,
  youtubeStartSeconds,
  youtubeSeekId,
  shareSlug,
  shareLink,
  isGeneratingLink,
  isDeletingLink,
  isCopied,
  onOpenAddModalChange,
  onOpenMembersModalChange,
  onStartEditing,
  onCancelEdit,
  onEditedNameChange,
  onEditedDescriptionChange,
  onUpdateCourse,
  onDeleteCourse,
  onLeaveGroup,
  onVideoSelect,
  onRemoveVideo,
  removingVideoId,
  isReordering,
  onDragEnd,
  onVideoCanPlay,
  onVideoPlayFromTime,
  onGenerateShareLink,
  onDeleteShareLink,
  onCopyShareLink,
}: VideoCourseDetailViewProps) {
  const { t } = useTranslation();
  const { viewportHeight, playerExpanded, setPlayerExpanded, panelId, pageRef, playerRef,
    panelTabs, activeTab, setPanelTab, panelProps, revealPlayer, onComposerFocus } = useCourseViewerLayout(isMobile);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isPublicDialogOpen, setIsPublicDialogOpen] = useState(false);

  const canManage = canManageCourse(course);
  const publicCoursesAvailable = usePublicCoursesAvailable(courseId, canManage);
  const isMutationPending = isDeleting || isReordering || removingVideoId !== null;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const learningDetails = courseId ? <CourseLearningDetails key={courseId} loading={!course} courseId={courseId}
    videoId={selectedVideo?.id} videoTitle={selectedVideo?.title} videoDescription={selectedVideo?.description} courseDescription={course?.description}
    onVideoPlay={(id, time) => { onVideoPlayFromTime(id, time); revealPlayer(); }} /> : null;

  return (
    <>
      {error && !course && !isLoading ? (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
          <ErrorMessage message={error} />
          <UtilityLink asChild>
            <Link href="/videos/courses" className="inline-flex items-center gap-1">
              <ArrowLeft className="w-4 h-4" />
              {t('common.actions.backToList')}
            </Link>
          </UtilityLink>
        </div>
      ) : !course && !isLoading ? (
        <div className="flex min-h-dvh items-center justify-center">
          <p className="text-solid-gray-700">{t('common.messages.courseNotFound')}</p>
        </div>
      ) : (
        <>
          {canManage ? <GroupEditDialog
            isOpen={isEditing}
            editedName={editedName}
            editedDescription={editedDescription}
            updateError={updateError}
            isUpdating={isUpdating}
            onOpenChange={(open) => !open && onCancelEdit()}
            onNameChange={onEditedNameChange}
            onDescriptionChange={onEditedDescriptionChange}
            onSave={onUpdateCourse}
          /> : null}

          {canManage && isMembersModalOpen && courseId ? (
            <CourseParticipantsDialog
              courseId={courseId}
              isOpen={isMembersModalOpen}
              onOpenChange={onOpenMembersModalChange}
            />
          ) : null}

          {canManage && isShareDialogOpen && (
            <ShareLinkDialog
              key={shareSlug}
              isOpen={isShareDialogOpen}
              shareSlug={shareSlug}
              shareLink={shareLink}
              isGeneratingLink={isGeneratingLink}
              isDeletingLink={isDeletingLink}
              isCopied={isCopied}
              onOpenChange={setIsShareDialogOpen}
              onGenerate={onGenerateShareLink}
              onDelete={onDeleteShareLink}
              onCopy={onCopyShareLink}
            />
          )}


          {canManage && courseId && isPublicDialogOpen ? (
            <PublicCourseDialog courseId={courseId} isOpen={isPublicDialogOpen} onOpenChange={setIsPublicDialogOpen} />
          ) : null}

          {canManage && courseId ? <DashboardDialog courseId={courseId} open={isDashboardOpen} onOpenChange={setIsDashboardOpen} /> : null}

          <div ref={pageRef} data-course-viewer style={{ height: viewportHeight }} className="flex h-dvh flex-col overflow-hidden bg-white">
            <ViewerHeader title={course?.name ?? t('navigation.coursesNav')} backHref="/videos/courses">
                {canManage ? <ViewerActionsMenu label={t('videos.courseDetail.manage')}>
                  <MenuList>
                    <MenuListItem>
                      <MenuListItemButton type="box" size="regular" onClick={() => setIsShareDialogOpen(true)}>
                        <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t('videos.courseDetail.shareOpen')}</span>
                      </MenuListItemButton>
                    </MenuListItem>
                    {publicCoursesAvailable ? <MenuListItem>
                      <MenuListItemButton type="box" size="regular" onClick={() => setIsPublicDialogOpen(true)}>
                        <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t('videos.publicCourse.open')}</span>
                      </MenuListItemButton>
                    </MenuListItem> : null}
                    <MenuListItem>
                      <MenuListItemButton type="box" size="regular" onClick={() => onOpenMembersModalChange(true)}>
                        <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t('videos.courseMembers.open')}</span>
                      </MenuListItemButton>
                    </MenuListItem>
                    {courseId ? <MenuListItem>
                      <MenuListItemButton type="box" size="regular" onClick={() => setIsDashboardOpen(true)}>
                        <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t('dashboard.button')}</span>
                      </MenuListItemButton>
                    </MenuListItem> : null}
                    <MenuListItem>
                      <MenuListItemButton type="box" size="regular" onClick={onStartEditing}
                        disabled={isMutationPending} title={t('videos.courseDetail.editTitle')}>
                        <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{t('videos.courseDetail.editTitle')}</span>
                      </MenuListItemButton>
                    </MenuListItem>
                    <MenuListItem className="mt-1 border-t border-solid-gray-200 pt-1">
                      <MenuListItemButton type="box" size="regular" onClick={onDeleteCourse}
                        disabled={isMutationPending} title={t('videos.courseDetail.delete')}
                        className="text-error-1 hover:bg-red-50">
                        {isDeleting ? <InlineSpinner className="h-4 w-4 shrink-0" /> : <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        <span>{t('videos.courseDetail.delete')}</span>
                      </MenuListItemButton>
                    </MenuListItem>
                  </MenuList>
                </ViewerActionsMenu> : course ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onLeaveGroup}
                    disabled={isLeaving}
                    aria-label={t('videos.courseDetail.leave')}
                    className="min-w-9 px-2.5 sm:min-w-20 sm:px-3 bg-white text-key-900"
                  >
                    {isLeaving ? <InlineSpinner className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" />}
                    <span className="inline">{t('videos.courseDetail.leave')}</span>
                  </Button>
                ) : null}
            </ViewerHeader>

            {deleteError ? <div className="shrink-0"><ErrorMessage message={deleteError} /></div> : null}

            <main className={VIEWER_GRID_CLASS}>
              <div ref={playerRef} role="region" aria-label={t('videos.courseDetail.playerRegion')} className="shrink-0 lg:min-h-0 lg:overflow-y-auto">
                {course ? <GroupPlayerPanel
                  selectedVideo={selectedVideo}
                  videoRef={videoRef}
                  youtubeStartSeconds={youtubeStartSeconds}
                  youtubeSeekId={youtubeSeekId}
                  onVideoCanPlay={onVideoCanPlay}
                  expanded={playerExpanded}
                  onExpandedChange={setPlayerExpanded}
                /> : <ViewerPlayerLoading expanded={playerExpanded} onExpandedChange={setPlayerExpanded} />}

                {!isMobile && learningDetails}
              </div>
              <aside className="flex min-h-0 flex-1 flex-col border-t border-solid-gray-420 pb-[env(safe-area-inset-bottom)] lg:min-h-0 lg:border-l lg:border-t-0">
                <PanelTabs tabs={panelTabs} activeTab={activeTab} idPrefix={panelId} onChange={setPanelTab} />
                <div className="relative min-h-0 flex-1">
                  {isMobile && <div {...panelProps('details')}><div className="min-h-0 flex-1 overflow-y-auto">{learningDetails}</div></div>}
                  <div {...panelProps('videos')}>
                    {course ? <GroupVideoList
                      course={course}
                      selectedVideo={selectedVideo}
                      isMobile={isMobile}
                      sensors={sensors}
                      onOpenAdd={() => onOpenAddModalChange(true)}
                      onVideoSelect={(id) => { onVideoSelect(id); revealPlayer(); }}
                      onRemoveVideo={onRemoveVideo}
                      removingVideoId={removingVideoId}
                      isMutationPending={isMutationPending}
                      onDragEnd={(event) => { void onDragEnd(event); }}
                      canManage={canManage}
                    /> : <LoadingSpinner />}

                  </div>
                  <div {...panelProps('assistant')}>
                    {course ? <ChatPanel
                onComposerFocus={onComposerFocus}
                      courseId={courseId ?? undefined}
                      showHistory={canManage}
                      showTitle={false}
                      onVideoPlay={(id, time) => { onVideoPlayFromTime(id, time); revealPlayer(); }}
                      className="min-h-0 flex-1 border-0"
                    /> : <ChatPanelLoading showTitle={false} showHistory={false} className="min-h-0 flex-1 border-0" />}
                  </div>
                </div>
              </aside>
            </main>
          </div>

          {canManage && course ? <PickFromLibraryDialog
            isOpen={isAddModalOpen}
            onOpenChange={onOpenAddModalChange}
            courseId={courseId}
            course={course}
          /> : null}
        </>
      )}
    </>
  );
}
