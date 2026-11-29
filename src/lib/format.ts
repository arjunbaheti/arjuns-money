// Display helpers. Money arrives as integer cents.

const aud = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });

export function money(cents: number, opts: { sign?: boolean } = {}): string {
  const s = aud.format(Math.abs(cents) / 100);
  if (!opts.sign) return cents < 0 ? "−" + s : s;
  return (cents < 0 ? "−" : "+") + s;
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

export function relativeTime(iso: string | null, now = new Date()): string {
  if (!iso) return "never";
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return shortDate(iso);
}
