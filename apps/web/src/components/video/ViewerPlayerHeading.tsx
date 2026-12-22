export function ViewerPlayerHeading({ title }: { title: string }) {
  return <h2 className="min-w-0 flex-1 truncate text-std-17B-170 lg:whitespace-normal lg:text-std-20B-150" title={title}>{title}</h2>;
}
