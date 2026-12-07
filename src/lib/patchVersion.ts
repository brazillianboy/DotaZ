export function isPatchVersion(value: unknown): value is string {
  return typeof value === 'string' && /^\d+\.\d+[a-z]?$/.test(value)
}

export function matchesPatchVersion(snapshot: string, match: string | undefined): boolean {
  // OpenDota numeric IDs identify a patch family. A lettered snapshot needs an exact version.
  return match === undefined ? !/[a-z]$/.test(snapshot) : isPatchVersion(match) && match === snapshot
}
