/**
 * Removes phone interface text ("chrome") from a screenshot transcription: status bar,
 * timestamps and dates, "Tap to load preview", "Sending with <carrier>", the "Text message"
 * input box. Only whole lines that are nothing but chrome are removed, so the message body is
 * never edited, and quotes are checked against the cleaned text afterwards.
 */
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const WEEKDAY = "(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\\.?";
const TIME = "\\d{1,2}[:.]\\d{2}(?:\\s?[ap]\\.?\\s?m\\.?)?";
const DAYWORD = "(?:today|yesterday|now|just now)";
const DATE = `(?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+\\d{4})?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?)`;
const SEP = "[\\s,·•|-]*(?:at\\s+)?";

/** A date and/or time, nothing else: "9:38 AM", "Today 9:38 AM", "Mon, 14 Dec 2026 at 18:02", "Yesterday". */
const WHEN = `(?:${WEEKDAY}${SEP})?(?:${DAYWORD}|${DATE})?${SEP}(?:${TIME})?`;
const LABEL = "(?:text message|imessage|sms(?:\\s?/\\s?mms)?|mms|rcs message|rcs chat|chat message)";

const CHROME_LINES: RegExp[] = [
  new RegExp(`^${WHEN}$`, "i"),
  // Thread labels, alone or with a date/time: "Text Message · Today 9:38 AM", "iMessage", "SMS/MMS"
  new RegExp(`^${LABEL}(?:\\s*[·•|,-]?\\s*${WHEN})?$`, "i"),
  // Input box placeholders
  /^(?:type a message|write a message|message|text message|imessage|rcs message)$/i,
  /^(?:tap to (?:load preview|download|view|retry|see more)|load preview)$/i,
  /^(?:sending with|sending via)\s+\S.*$/i,
  // Delivery receipts, alone or with a time: "Delivered", "Read 9:40 AM"
  new RegExp(`^(?:delivered|read|seen|sent|not delivered|failed to send|sending(?:\\.\\.\\.|…)?)(?:\\s+${WHEN})?$`, "i"),
  // Status bar: "9:41 5G 87%", "LTE 64%", "Wi-Fi", "100%"
  /^(?:\d{1,2}[:.]\d{2}\s*)?(?:(?:4G\+?|5G|3G|LTE\+?|VoLTE|H\+?|Wi-?Fi|●+|•+)\s*)*(?:\d{1,3}\s?%)?$/i,
];

function isChrome(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  return CHROME_LINES.some((re) => re.test(t));
}

export function stripScreenshotChrome(text: string): string {
  const kept = text.split("\n").filter((line) => !isChrome(line));
  return kept
    .join("\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
