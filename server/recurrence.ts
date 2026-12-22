import { Temporal } from "@js-temporal/polyfill";
export function occurrence(
  start: string,
  zone: string,
  pattern: string,
  index: number,
): string {
  const local = Temporal.Instant.from(start).toZonedDateTimeISO(zone);
  const next =
    pattern === "monthly"
      ? local.add({ months: index })
      : local.add({ days: index * (pattern === "weekly" ? 7 : 1) });
  return next.toInstant().toString({ smallestUnit: "millisecond" });
}
