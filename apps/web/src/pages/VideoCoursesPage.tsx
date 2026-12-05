import { useCourseMoveFocus } from '@/hooks/useCourseMoveFocus';
import { partitionCourseAccess, loadedCourseOrder } from '@/application/course-editing';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { revealAfterScrollSettles } from '@/lib/revealAfterScrollSettles';
import { SupportText } from '@/components/ui/support-text';
import { courseOrderNotice } from '@/lib/course-order-notice';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Announcements,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslation } from 'react-i18next';
import type { CourseListItem } from '@videoq/trpc';
import { Link } from '@/lib/i18n';
import { BrowsePageHeader } from '@/components/browse/BrowsePageHeader';
import { BrowseGrid } from '@/components/browse/BrowseCard';
import { BrowseDisclosure } from '@/components/browse/BrowseDisclosure';
import { BrowseCourseCard } from '@/components/browse/BrowseCourseCard';
import { BrowseProgress } from '@/components/video/BrowseProgress';
import { ErrorMessage } from '@/components/auth/ErrorMessage';
import { useVideoCourses } from '@/hooks/useVideoCourses';
import {
  useCreateVideoCourseMutation,
  useReorderVideoCoursesMutation,
} from '@/hooks/useVideoCoursesPageData';
import { VideoCourseCreateModal } from '@/components/video/VideoCourseCreateModal';
import { Button } from '@/components/ui/button';
import { UtilityLink } from '@/components/ui/utility-link';
import { VideoCourseCount, VideoCourseMemberBadge, VideoCourseSharingBadge } from '@/components/video/VideoCourseRowView';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
} from '@/components/video/CourseIcons';

interface SortableCourseRowProps {
  course: CourseListItem;
  isFirst: boolean;
  isLast: boolean;
  canReorder: boolean;
  isSortingDisabled: boolean;
  onMove: (courseId: number, direction: 'up' | 'down') => void;
}

function SortableCourseRow({
  course,
  isFirst,
  isLast,
  canReorder,
  isSortingDisabled,
  onMove,
}: SortableCourseRowProps) {
  const rememberFocus = useCourseMoveFocus();
  const noticeId = useId();
  const { t } = useTranslation();
  const notice = courseOrderNotice(isFirst, isLast, isSortingDisabled, {
    first: t('videos.courses.orderFirst'), last: t('videos.courses.orderLast'), saving: t('videos.courses.orderSaving'),
  });
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: course.id,
    disabled: isSortingDisabled,
    attributes: { roleDescription: t('videos.courses.dragRole') },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return <li ref={setNodeRef} style={style} className={`min-w-0 ${isDragging ? 'z-50 bg-white' : ''}`}>
    <BrowseCourseCard preview={course.preview_video} title={course.name} primaryLink={<Link href={`/videos/courses/${course.id}`} />}
      description={course.description || t('common.messages.noDescription')}
      count={<VideoCourseCount label={t('videos.courses.videoCount', { count: course.video_count })} />}
      sharing={typeof course.sharing_enabled === 'boolean' ? <VideoCourseSharingBadge label={t(course.sharing_enabled ? 'videos.courses.publicShare' : 'videos.courses.noPublicShare')} /> : undefined}
      member={course.access_role === 'member' ? <VideoCourseMemberBadge label={t('videos.courses.memberBadge')} /> : undefined}
      actions={canReorder ? <BrowseDisclosure title={t('videos.courses.orderOptions')}>
        <div className="flex flex-wrap items-center gap-4">
          <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners}
            onClick={event => event.stopPropagation()} aria-disabled={isSortingDisabled} aria-describedby={isSortingDisabled ? noticeId : attributes['aria-describedby']}
            className="app-focus inline-flex min-h-11 min-w-11 shrink-0 touch-none items-center justify-center gap-2 rounded-4 px-3 py-2 text-std-16N-170 text-solid-gray-600 cursor-grab active:cursor-grabbing aria-disabled:cursor-wait aria-disabled:text-solid-gray-420"
            ><GripVertical className="h-5 w-5 shrink-0" aria-hidden="true" />{t('videos.courses.dragHandle')}</button>
          <Button type="button" variant="outline" size="md" onClick={event => { rememberFocus(event.currentTarget); onMove(course.id, 'up'); }} aria-disabled={isFirst || isSortingDisabled} aria-describedby={isFirst || isSortingDisabled ? noticeId : undefined} aria-label={t('videos.courses.moveUp', { name: course.name })}><ArrowUp className="h-4 w-4" aria-hidden="true" />{t('videos.courses.moveEarlier')}</Button>
          <Button type="button" variant="outline" size="md" onClick={event => { rememberFocus(event.currentTarget); onMove(course.id, 'down'); }} aria-disabled={isLast || isSortingDisabled} aria-describedby={isLast || isSortingDisabled ? noticeId : undefined} aria-label={t('videos.courses.moveDown', { name: course.name })}><ArrowDown className="h-4 w-4" aria-hidden="true" />{t('videos.courses.moveLater')}</Button>
        </div>
        {notice && <p id={noticeId} className="mt-2 text-std-16N-170 text-solid-gray-700">{notice}</p>}
      </BrowseDisclosure> : undefined}
    />
  </li>;
}

export default function VideoCoursesPage() {
  const {
    courses,
    isLoading,
    error: loadError,
    isFetchingNextPage,
    isFetching,
    retry,
    sentinelRef,
  } = useVideoCourses();
  const [retrying, setRetrying] = useState(false);
  const retryInFlight = useRef(false);
  const retryOutcome = useRef<'success' | 'error' | null>(null);
  const resultsFrame = useRef<HTMLDivElement>(null);
  const cancelResultReveal = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelResultReveal.current?.(), []);
  const retryButton = useRef<HTMLButtonElement>(null);
  const retryHintId = useId();
  const retryBusy = retrying || isFetching;
  const retryResults = async () => {
    if (retryInFlight.current || isFetching) return;
    retryInFlight.current = true;
    setRetrying(true);
    try {
      const result = await retry();
      retryOutcome.current = result && typeof result === 'object' && 'isSuccess' in result && result.isSuccess === true ? 'success' : 'error';
    } catch {
      retryOutcome.current = 'error';
    } finally {
      retryInFlight.current = false;
      setRetrying(false);
    }
  };
  useLayoutEffect(() => {
    const outcome = retryOutcome.current;
    if (retryBusy || !outcome || (outcome === 'success' && loadError) || (outcome === 'error' && !loadError)) return;
    retryOutcome.current = null;
    if (document.activeElement !== retryButton.current && document.activeElement !== document.body) return;
    if (outcome === 'success') {
      const target = resultsFrame.current;
      cancelResultReveal.current?.();
      if (target) {
        target.focus({ preventScroll: true });
        cancelResultReveal.current = revealAfterScrollSettles(target);
      }
    } else retryButton.current?.focus();
  }, [retryBusy, loadError]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [orderedCourseIds, setOrderedCourseIds] = useState<number[] | null>(null);
  const { t } = useTranslation();

  const createCourseMutation = useCreateVideoCourseMutation();
  const reorderCoursesMutation = useReorderVideoCoursesMutation();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      scrollBehavior: 'auto',
    }),
  );

  const handleCreate = async (name: string, description: string) => {
    await createCourseMutation.mutateAsync({ name, description });
  };

  const { ownedCourses, joinedCourses } = useMemo(() => partitionCourseAccess(courses), [courses]);
  const visibleCourses = useMemo(() => loadedCourseOrder(ownedCourses, orderedCourseIds), [orderedCourseIds, ownedCourses]);
  const reorderError = reorderCoursesMutation.error instanceof Error
    ? reorderCoursesMutation.error.message
    : null;
  const canReorder = visibleCourses.length > 1;
  const isSortingDisabled = !canReorder || reorderCoursesMutation.isPending;

  const dragAnnouncements = useMemo<Announcements>(() => {
    const name = (id: string | number) => visibleCourses.find(course => course.id === id)?.name;
    return {
      onDragStart: ({ active }) => {
        const title = name(active.id);
        return title ? t('videos.courses.dragStarted', { name: title }) : undefined;
      },
      onDragOver: ({ active, over }) => {
        if (over?.id === active.id) return undefined;
        const title = name(active.id), target = over && name(over.id);
        return title ? t(target ? 'videos.courses.dragOver' : 'videos.courses.dragOutside', { name: title, target }) : undefined;
      },
      onDragEnd: ({ active, over }) => {
        const title = name(active.id);
        return title ? t(over ? 'videos.courses.dragDropped' : 'videos.courses.dragCanceled', { name: title }) : undefined;
      },
      onDragCancel: ({ active }) => {
        const title = name(active.id);
        return title ? t('videos.courses.dragCanceled', { name: title }) : undefined;
      },
    };
  }, [t, visibleCourses]);

  const applyCourseOrder = (nextCourses: CourseListItem[]) => {
    const previousIds = orderedCourseIds;
    const nextIds = nextCourses.map((course) => course.id);
    setOrderedCourseIds(nextIds);
    reorderCoursesMutation.mutate(
      { courseIds: nextIds },
      {
        onSuccess: () => setOrderedCourseIds(null),
        onError: () => setOrderedCourseIds(previousIds),
      },
    );
  };

  const handleMoveCourse = (courseId: number, direction: 'up' | 'down') => {
    if (isSortingDisabled) return;
    const oldIndex = visibleCourses.findIndex((course) => course.id === courseId);
    if (oldIndex === -1) return;
    const newIndex = direction === 'up' ? oldIndex - 1 : oldIndex + 1;
    if (newIndex < 0 || newIndex >= visibleCourses.length) return;
    applyCourseOrder(arrayMove(visibleCourses, oldIndex, newIndex));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (isSortingDisabled) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = visibleCourses.findIndex((course) => course.id === active.id);
    const newIndex = visibleCourses.findIndex((course) => course.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    applyCourseOrder(arrayMove(visibleCourses, oldIndex, newIndex));
  };

  return (
    <>
      <BrowsePageHeader
        title={t('videos.courses.title')}
        description={t('videos.courses.subtitle')}
        action={(
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => setIsModalOpen(true)}
            data-course-action="create"
            className="shrink-0"
          >
            <Plus className="w-4 h-4 mr-2" />
            {t('videos.courses.create')}
          </Button>
        )}
      />

      <VideoCourseCreateModal
        inline
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreate={handleCreate}
      />

      <div className="w-full">
        {reorderError && <div className="mb-6"><ErrorMessage iconLabel={t('common.notificationTypes.error')} message={reorderError} /></div>}

        <div ref={resultsFrame} data-results-frame role="region" aria-label={t('videos.courses.resultsLabel')} tabIndex={-1} className="app-focus min-h-96 scroll-mt-[calc(var(--app-header-offset,5rem)+1rem)]">

        {isLoading && courses.length === 0 && !retrying ? (
          <div className="flex min-h-96 items-center justify-center">
            <BrowseProgress label={t('common.messages.loading')} />
          </div>
        ) : courses.length === 0 ? !loadError && !retrying && (
          <div className="flex flex-col items-start justify-center border-t border-solid-gray-420 py-12">
            <Heading size="20" hasChip className="mb-2">
              <HeadingTitle level="h2">{t('videos.courses.empty')}</HeadingTitle>
            </Heading>
            <p className="max-w-2xl text-std-17N-170 text-solid-gray-700">
              {t('videos.courses.emptyDescription')}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setIsModalOpen(true)}
              >
                <Plus className="w-4 h-4 mr-2" />
                {t('videos.courses.create')}
              </Button>
              <UtilityLink asChild>
                <Link href="/videos">{t('videos.goToLibrary')}</Link>
              </UtilityLink>
            </div>
          </div>
        ) : (
          <>
            <DndContext accessibility={{ screenReaderInstructions: { draggable: t('videos.courses.dragInstructions') }, announcements: dragAnnouncements }} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              {visibleCourses.length > 0 ? (
                <SortableContext
                  items={visibleCourses.map((course) => course.id)}
                  strategy={rectSortingStrategy}
                >
                  <BrowseGrid>
                    {visibleCourses.map((course, index) => (
                      <SortableCourseRow
                        key={course.id}
                        course={course}
                        isFirst={index === 0}
                        isLast={index === visibleCourses.length - 1}
                        canReorder={canReorder}
                        isSortingDisabled={isSortingDisabled}
                        onMove={handleMoveCourse}
                      />
                    ))}
                  </BrowseGrid>
                </SortableContext>
              ) : null}

              {joinedCourses.length > 0 ? (
                <section className={visibleCourses.length > 0 ? 'mt-10' : ''}>
                  <Heading size="20" className="mb-3">
                    <HeadingTitle level="h2">{t('videos.courses.joinedTitle')}</HeadingTitle>
                  </Heading>
                  <SortableContext
                    items={joinedCourses.map((course) => course.id)}
                    strategy={rectSortingStrategy}
                  >
                    <BrowseGrid>
                      {joinedCourses.map((course, index) => (
                        <SortableCourseRow
                          key={course.id}
                          course={course}
                          isFirst={index === 0}
                          isLast={index === joinedCourses.length - 1}
                          canReorder={false}
                          isSortingDisabled
                            onMove={handleMoveCourse}
                        />
                      ))}
                    </BrowseGrid>
                  </SortableContext>
                </section>
              ) : null}
            </DndContext>

            <div ref={sentinelRef} data-testid="courses-infinite-scroll-sentinel" />

            {isFetchingNextPage && (
              <div className="flex justify-center mt-4">
                <span className="text-std-17N-170 text-solid-gray-600">{t('videos.courses.loadingMore')}</span>
              </div>
            )}
          </>
        )}
        {(loadError || retrying) && <div className="mt-6 space-y-4">
          <ErrorMessage iconLabel={t('common.notificationTypes.error')} message={t('videos.courses.loadFailed')} />
          {retryBusy && <SupportText id={retryHintId}>{t('common.labels.retryUnavailable')}</SupportText>}
          <Button ref={retryButton} className="scroll-mt-[calc(var(--app-header-offset,5rem)+1rem)]" type="button" variant="outline" aria-disabled={retryBusy || undefined} aria-busy={retryBusy} aria-describedby={retryBusy ? retryHintId : undefined} onClick={() => { void retryResults(); }}>
            {t(retryBusy ? 'common.messages.loading' : 'videos.courses.retryLoad')}
          </Button>
        </div>}
        </div>
      </div>


    </>
  );
}
