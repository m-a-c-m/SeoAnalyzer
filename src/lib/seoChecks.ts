export function charCount(s: string): number {
  return [...s].length;
}

export function isNoindex(robots: string): boolean {
  return /(?:^|[\s,])(?:[a-z]+:\s*)?(noindex|none)(?=$|[\s,])/i.test(robots);
}

export function hasAltAttr(imgTag: string): boolean {
  return /(?:^|\s)alt=/i.test(imgTag);
}
