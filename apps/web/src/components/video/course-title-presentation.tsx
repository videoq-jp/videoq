export const COURSE_TITLE_BUTTON_CLASS = 'min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black focus-visible:bg-yellow-300';
export function courseTitleContent(name?: string, description?: string) {
  return [
    <span key="name" className="block truncate text-std-17B-170 text-solid-gray-800 hover:underline">{name}</span>,
    <span key="description" className="mt-1 block truncate text-std-17N-170 text-solid-gray-600">{description}</span>,
  ];
}

