import { data, type ShouldRevalidateFunctionArgs } from 'react-router';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { requestScope } from '../server/request-scope.server';
import { documentPathname, unlocalizedPath } from '../server/runtime';
import { courseVideoData } from '../server/course-detail.server';
import { courseVideoPresentation } from '../server/course-video-presentation.server';
import { serverTranslations } from '../server/translations.server';

export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return documentPathname(currentUrl.href) === documentPathname(nextUrl.href);
}

export async function loader() {
  const scope = requestScope();
  const url = new URL(scope.request.url);
  const path = /^\/videos\/courses\/([^/]+)\/_selection$/i.exec(unlocalizedPath(url.href));
  const courseId = parseResourceId(path?.[1]);
  if (courseId === null) throw new Response(null, { status: 404 });
  const view = url.searchParams.get('_view'), request = url.searchParams.get('_request');
  const videoId = parseResourceId(url.searchParams.get('_video') ?? undefined);
  if (!view || !request || !/^[a-f0-9-]{36}$/.test(view) || !/^[a-f0-9-]{36}$/.test(request) || videoId === null) throw new Response(null, { status: 400 });
  const identity = { view, request, courseId, videoId };
  try {
    const [model, t] = await Promise.all([courseVideoData(videoId), serverTranslations(scope.locale)]);
    return data({ selection: { ok: true as const, ...identity, subject: model.subject,
      ...courseVideoPresentation(model.video, model.courseDescription, t),
    } });
  } catch (error) {
    if (error instanceof Response && error.status < 500 && error.status !== 404) throw error;
    const missing = error instanceof Response && error.status === 404;
    return data({ selection: { ok: false as const, ...identity, missing } }, { status: missing ? 404 : 503 });
  }
}
/** Selected view data never replaces the visible application/Viewer layout. */
export function ServerComponent() { return null; }
