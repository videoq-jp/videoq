import { redirectDocument } from 'react-router';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { checkedQuery } from './query.server';
import { requestScope } from './request-scope.server';
import { documentPathname, unlocalizedPath } from './runtime';

const key = Symbol('shared-course');

/** Public access is authorized by the existing shared-course API on every request. */
export function sharedCourseData() {
  const scope = requestScope();
  return scope.memo(key, async () => {
    const url = new URL(scope.request.url);
    const match = /^\/share\/([^/]+)(\/_(?:selection|access))?$/.exec(unlocalizedPath(url.href));
    let slug: string;
    try { slug = decodeURIComponent(match?.[1] ?? ''); }
    catch { throw new Response(null, { status: 404 }); }
    if (!slug.trim() || slug.length > 255) throw new Response(null, { status: 404 });
    const document = `${scope.locale === 'en' ? '/en' : ''}/share/${encodeURIComponent(slug)}`;
    const canonical = document + (match?.[2] ?? '');
    if (documentPathname(url.href) !== canonical) throw redirectDocument(canonical + url.search);
    const course = await checkedQuery(scope.rpc.courses.shared.query({ slug }));
    return { slug, course, initialVideo: course.videos?.[0] ?? null };
  });
}

/** Do not permit selecting a video through its unshared/private detail endpoint. */
export async function sharedCourseVideoData(videoId: number) {
  if (parseResourceId(String(videoId)) === null) throw new Response(null, { status: 400 });
  const model = await sharedCourseData();
  const video = model.course.videos?.find(video => video.id === videoId);
  if (!video) throw new Response(null, { status: 404 });
  return { slug: model.slug, courseId: model.course.id, video, courseDescription: model.course.description };
}

/** Course records stay on the Server; loader data is only document metadata. */
export async function sharedCourseLoader() {
  const { course } = await sharedCourseData();
  return { title: `${course.name} | VideoQ` };
}
