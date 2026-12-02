export function courseVideoRowClass(isSelected: boolean, isDragging = false) {
  return `group flex cursor-pointer items-center gap-3 rounded-8 px-4 py-3.5 transition-colors ${
    isSelected ? 'border-l-4 border-key-900 bg-blue-50' : 'hover:bg-solid-gray-50'
  } ${isDragging ? 'z-50 border border-solid-gray-420 bg-white' : ''}`;
}
