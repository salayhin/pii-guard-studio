/** Time-zone helpers for the clock and Settings. An empty time zone means the system's. */

export function systemTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Every IANA time zone the runtime knows (WebKit on macOS 14+ has them all). */
export function allTimeZones(): string[] {
  const values = (Intl as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
  return values?.length ? values : [systemTimeZone()];
}

// en-US alone says "GMT+9" for Tokyo: each zone's usual short name lives in its own region's locale.
const ABBR_LOCALES = ['en-US', 'en-GB', 'en-IN', 'en-AU', 'en-NZ', 'ja-JP'];

/** "JST", "EST", "BST"… or "GMT+9" when no locale has a name for it. */
export function zoneAbbr(timeZone: string, at = new Date()): string {
  const name = (loc: string) =>
    new Intl.DateTimeFormat(loc, { timeZone, timeZoneName: 'short' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? '';
  for (const loc of ABBR_LOCALES) {
    const n = name(loc);
    if (/^[A-Z]{2,5}$/.test(n)) return n;
  }
  return name('en-US') || timeZone;
}
