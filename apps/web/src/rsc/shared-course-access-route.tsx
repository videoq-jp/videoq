import { data } from 'react-router';
import { requestScope } from '../server/request-scope.server';
import { sharedCourseData } from '../server/shared-course.server';

/** Interaction checks are explicitly nonce-bound; do not replay an old fetcher. */
export function shouldRevalidate() { return false; }

export async function loader() {
  const scope = requestScope(), url = new URL(scope.request.url);
  const view = url.searchParams.get('_view'), request = url.searchParams.get('_request');
  if (!view || !request || !/^[a-f0-9-]{36}$/.test(view) || !/^[a-f0-9-]{36}$/.test(request)) throw new Response(null, { status: 400 });
  try {
    const [model, session] = await Promise.all([sharedCourseData(), scope.session().catch((error: unknown) => {
      // Match useAuthSession: a denied/expired personal identity is a visitor on
      // a public link. The shared API still independently authorizes this cookie.
      if (error instanceof Response && error.status === 403) return null;
      throw error;
    })]);
    return data({ access: { ok: true as const, view, request, slug: model.slug, courseId: model.course.id,
      subject: session?.user.id ?? null, expiresAt: session?.session.expiresAt ?? null,
    } });
  } catch (error) {
    if (error instanceof Response && error.status >= 300 && error.status < 400) throw error;
    const status = error instanceof Response && [401, 403, 404, 410].includes(error.status) ? error.status : 503;
    return data({ access: { ok: false as const, view, request, status } }, { status });
  }
}
/** No viewer, profile or course records cross this interaction-only resource. */
export function ServerComponent() { return null; }
