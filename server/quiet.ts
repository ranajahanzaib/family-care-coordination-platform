import { Temporal } from "@js-temporal/polyfill";
export function inQuietHours(
  at: number,
  zone: string,
  start: string,
  end: string,
) {
  const time = Temporal.Instant.fromEpochMilliseconds(at)
    .toZonedDateTimeISO(zone)
    .toPlainTime();
  const a = Temporal.PlainTime.from(start),
    b = Temporal.PlainTime.from(end);
  if (Temporal.PlainTime.compare(a, b) === 0) return false;
  return Temporal.PlainTime.compare(a, b) < 0
    ? Temporal.PlainTime.compare(time, a) >= 0 &&
        Temporal.PlainTime.compare(time, b) < 0
    : Temporal.PlainTime.compare(time, a) >= 0 ||
        Temporal.PlainTime.compare(time, b) < 0;
}
