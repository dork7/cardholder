// Show the region around the first matching phrase, even when it is far into an OCR result.
export function searchSnippet(text: string, query: string): string {
  const flattened = text.replace(/\s+/g, ' ').trim();
  const lower = flattened.toLowerCase();
  const needle = query.trim().toLowerCase();
  const phrase = lower.indexOf(needle);
  const word = needle.split(/\s+/).map((part) => lower.indexOf(part)).find((index) => index >= 0);
  const start = Math.max(0, (phrase >= 0 ? phrase : word ?? 0) - 32);
  const end = start + 128;
  return `${start ? '…' : ''}${flattened.slice(start, end)}${end < flattened.length ? '…' : ''}`;
}
