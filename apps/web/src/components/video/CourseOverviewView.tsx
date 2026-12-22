/** Original overview presentation, with labels supplied by the caller's locale. */
export function CourseOverviewView({ videoDescription, courseDescription, overviewLabel, courseLabel }: {
  videoDescription?: string; courseDescription?: string; overviewLabel: string; courseLabel: string;
}) {
  return <div className="space-y-6">
    {videoDescription ? <section className="space-y-2">
      <h3 className="text-std-17B-170 text-solid-gray-800">{overviewLabel}</h3>
      <p className="whitespace-pre-wrap break-words text-std-17N-170 text-solid-gray-700">{videoDescription}</p>
    </section> : null}
    {courseDescription ? <section className="space-y-2">
      <h3 className="text-std-17B-170 text-solid-gray-800">{courseLabel}</h3>
      <p className="whitespace-pre-wrap break-words text-std-17N-170 text-solid-gray-700">{courseDescription}</p>
    </section> : null}
  </div>;
}
