// Always publish Australian time zones, even for crawlers and overseas browsers.
export function formatEventStart(startsAt: string) {
  const date = new Date(startsAt);
  const day = date.toLocaleDateString('en-AU', { timeZone: 'Australia/Brisbane', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const aest = date.toLocaleTimeString('en-AU', { timeZone: 'Australia/Brisbane', hour: 'numeric', minute: '2-digit' });
  const sydney = date.toLocaleTimeString('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return `${day} at ${aest} AEST / ${sydney}`;
}
