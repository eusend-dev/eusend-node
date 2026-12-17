// Validate before URL normalization. An invalid path never reaches fetchRequest's network
// loop and uses the same error channel as the other client-side validation failures.
export function isResourceId(value: string): boolean {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
}

export function resourcePath(parts: TemplateStringsArray, ...ids: string[]): string {
  return ids.every(isResourceId) ? parts.reduce((path, part, i) => path + ids[i - 1] + part) : ''
}

export function suppressionPath(value: string): string {
  const email = typeof value === 'string' && /^[^\s@/\\]+@[^\s@/\\]+\.[^\s@/\\]+$/.test(value)
  return isResourceId(value) || email ? `/suppressions/${encodeURIComponent(value)}` : ''
}
