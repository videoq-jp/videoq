import { data, type ShouldRevalidateFunctionArgs } from 'react-router';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { requestScope } from '../server/request-scope.server';
import { documentPathname } from '../server/runtime';
import { sharedCourseVideoData } from '../server/shared-course.server';
import { sharedCourseVideoPresentation } from '../server/course-video-presentation.server';
import { serverTranslations } from '../server/translations.server';

export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return documentPathname(currentUrl.href) === documentPathname(nextUrl.href);
}

export async function loader() {
  const scope = requestScope(), url = new URL(scope.request.url);
  const view = url.searchParams.get('_view'), request = url.searchParams.get('_request');
  const videoId = parseResourceId(url.searchParams.get('_video') ?? undefined);
  if (!view || !request || !/^[a-f0-9-]{36}$/.test(view) || !/^[a-f0-9-]{36}$/.test(request) || videoId === null) throw new Response(null, { status: 400 });
  const identity = { view, request, videoId };
  try {
    const [model, t] = await Promise.all([sharedCourseVideoData(videoId), serverTranslations(scope.locale)]);
    return data({ selection: { ok: true as const, ...identity, slug: model.slug, courseId: model.courseId,
      ...sharedCourseVideoPresentation(model.video, model.courseDescription, t, model.slug),
    } });
  } catch (error) {
    if (error instanceof Response && error.status < 500 && error.status !== 404) throw error;
    const missing = error instanceof Response && error.status === 404;
    return data({ selection: { ok: false as const, ...identity, missing } }, { status: missing ? 404 : 503 });
  }
}
/** Resource results never replace the visible shared viewer. */
export function ServerComponent() { return null; }
