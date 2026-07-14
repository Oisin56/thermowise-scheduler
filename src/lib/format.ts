// Shared date formatting, all in Irish locale to match the prototype.

export function fmtDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  // Accept both "YYYY-MM-DD" and full ISO timestamps.
  const d = dateStr.length <= 10 ? new Date(dateStr + "T00:00") : new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IE", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function fmtDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IE", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Today's date as YYYY-MM-DD (for date-input defaults). */
export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function inDaysISO(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Strip spaces so tel:/sms: links work. */
export function telHref(phone: string | null | undefined): string {
  return (phone ?? "").replace(/[^\d+]/g, "");
}
