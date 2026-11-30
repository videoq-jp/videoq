'use client';
/** One RSC reference module for the detail controllers; lazy interaction dependencies stay deferred. */
export { CourseOperations } from './CourseOperations';
export { CourseDialog, CourseDialogButton, CourseDialogCancel, CourseDialogRetry } from './CourseDialog';
export { CourseExit, CourseExitButton, CourseExitError, CourseExitErrorText, CourseExitRetry } from './CourseExit';
export { CourseFeedback, CourseFeedbackCancel, CourseFeedbackRetry } from './CourseFeedback';
export { CourseSelection } from './CourseSelection';
export { CourseHeadingSlot, CourseMediaSlot, CourseOverviewSlot } from './PreparedCourseSelection';
export { CourseViewer, CourseViewerDesktopDetails, CourseViewerPanel, CourseViewerPlayer, CourseViewerRoot, CourseViewerTabs, CourseViewerToggle, CourseViewerViewport } from './CourseViewer';
export { CourseChatViewer } from './CourseChatViewer';
export { CourseChat, CourseChatInput, CourseChatRetry, CourseChatSend, CourseChatTab } from './CourseChat';
export { CourseLearning, CourseLearningPanel, CourseLearningQa, CourseLearningRetry, CourseLearningTabs } from './CourseLearning';
export { CourseLibraryPicker, CourseLibraryPickerCancel, CourseLibraryPickerRetry } from './CourseLibraryPicker';
export { CourseVideoAdd, CourseVideoDrag, CourseVideoRemove, CourseVideoRows, CourseVideoTitle, CourseVideos } from './CourseVideos';
