import { locale, tr } from "./i18n";
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function timeAgo(ts: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s} ${tr("sn")}`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} ${tr("dk")}`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} ${tr("sa")}`;
  return `${Math.round(h / 24)} ${tr("gün")}`;
}

export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString(locale(), { hour12: false });
}
