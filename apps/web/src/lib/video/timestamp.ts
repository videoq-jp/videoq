/**
 * Convert video time string (HH:MM:SS,mmm / MM:SS / SS) to seconds
 */
export function timeStringToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(part => part.trim());
  if (parts.length > 3 || parts.some((part, index) => !(
    index === parts.length - 1 ? /^\d+(?:[,.]\d+)?$/ : /^\d+$/
  ).test(part))) {
    return 0;
  }

  const numbers = parts.map(part => Number(part.replace(',', '.')));
  if (numbers.slice(1).some(part => part >= 60)) return 0;
  const seconds = numbers.reduce((total, part) => total * 60 + part, 0);
  return Number.isSafeInteger(Math.trunc(seconds)) ? seconds : 0;
}
