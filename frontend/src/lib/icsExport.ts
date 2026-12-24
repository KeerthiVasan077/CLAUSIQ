import type { DeadlineItem } from "./types";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function formatIcsDate(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function formatIcsTimestamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

/** Attempt to parse explicit calendar dates like "January 15, 2027" or "2027-01-15". */
function parseCalendarDate(raw: string): Date | null {
  const cleaned = raw.replace(/\s*\(.*?\)\s*/g, " ").trim();
  // Skip relative phrases such as "Within 30 days of..."
  if (/^within\b/i.test(cleaned) || /\bdays?\s+(?:of|after|from)\b/i.test(cleaned)) {
    return null;
  }
  const timestamp = Date.parse(cleaned);
  if (Number.isNaN(timestamp)) return null;
  const dt = new Date(timestamp);
  if (dt.getFullYear() < 2000 || dt.getFullYear() > 2100) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

/**
 * Build a valid RFC 5545 `.ics` calendar file with T-7 and T-2 day reminders
 * before every parseable extracted deadline.
 */
export function generateDeadlinesIcs(
  filename: string,
  deadlines: DeadlineItem[]
): { icsContent: string; eventCount: number; skippedCount: number } {
  const now = new Date();
  const stamp = formatIcsTimestamp(now);
  const safeName = filename.replace(/\.(pdf|jpe?g|png|webp)$/i, "");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CLAUSIQ//Local Deadline Exporter//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(`CLAUSIQ: ${safeName}`)}`,
  ];

  let eventCount = 0;
  let skippedCount = 0;

  deadlines.forEach((deadline, idx) => {
    const dueDate = parseCalendarDate(deadline.date);
    if (!dueDate) {
      skippedCount++;
      return;
    }

    const offsets = [
      { daysBefore: 7, label: "T-7 days" },
      { daysBefore: 2, label: "T-2 days" },
    ];

    offsets.forEach(({ daysBefore, label }) => {
      const eventDate = addDays(dueDate, -daysBefore);
      const nextDay = addDays(eventDate, 1);
      const uid = `noticeplain-${idx}-t${daysBefore}-${formatIcsDate(dueDate)}@local`;
      const summary = `[${label}] ${deadline.action}`.slice(0, 120);
      const description = [
        `Notice: ${filename} (Page ${deadline.page_number})`,
        `Due Date: ${deadline.date}`,
        `Action: ${deadline.action}`,
        `If Missed: ${deadline.consequence_if_missed}`,
        `Source Quote: "${deadline.exact_quote}"`,
        `Informational reminder only — verify against the original notice.`,
      ].join("\n");

      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${formatIcsDate(eventDate)}`,
        `DTEND;VALUE=DATE:${formatIcsDate(nextDay)}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(description)}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcsText(summary)}`,
        "TRIGGER:-PT9H",
        "END:VALARM",
        "END:VEVENT"
      );
      eventCount++;
    });
  });

  lines.push("END:VCALENDAR");
  return {
    icsContent: lines.join("\r\n") + "\r\n",
    eventCount,
    skippedCount,
  };
}

export function triggerIcsDownload(
  filename: string,
  icsContent: string
): void {
  const blob = new Blob([icsContent], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const base = filename.replace(/\.(pdf|jpe?g|png|webp)$/i, "") || "clausiq";
  a.href = url;
  a.download = `${base}-reminders.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
