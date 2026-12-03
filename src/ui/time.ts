/** Date relative en français : « il y a 3 jours ». */
export function relTime(ts: number, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
  const s = Math.round((ts - now) / 1000);
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.35, 'week'],
    [12, 'month'],
  ];
  let v = s;
  for (const [n, unit] of steps) {
    if (Math.abs(v) < n) return unit === 'second' ? 'à l’instant' : rtf.format(Math.round(v), unit);
    v /= n;
  }
  return rtf.format(Math.round(v), 'year');
}
