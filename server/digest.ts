import { Temporal } from "@js-temporal/polyfill";
export function digestWindow(at: number, zone: string) {
  const local =
    Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone);
  const monday = local.toPlainDate().subtract({ days: local.dayOfWeek - 1 });
  const start = monday.toZonedDateTime(zone).toInstant();
  const end = monday.add({ days: 7 }).toZonedDateTime(zone).toInstant();
  const previous = monday
    .subtract({ days: 7 })
    .toZonedDateTime(zone)
    .toInstant();
  return {
    local,
    week: monday.toString(),
    start: start.toString({ smallestUnit: "millisecond" }),
    end: end.toString({ smallestUnit: "millisecond" }),
    previous: previous.toString({ smallestUnit: "millisecond" }),
  };
}
export async function digestContent(
  db: D1Database,
  circle: string,
  user: string,
  at: number,
  zone: string,
) {
  const w = digestWindow(at, zone);
  const list = async (sql: string, ...args: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...args)
        .all()
    ).results as Record<string, any>[];
  const shifts = await list(
    "SELECT title,starts,status,assignee,minutes FROM shifts WHERE circle_id=? AND starts>=? AND starts<? AND status<>'cancelled' ORDER BY starts",
    circle,
    w.start,
    w.end,
  );
  const requests = await list(
    "SELECT kind,status,owner FROM requests WHERE circle_id=? AND status='pending'",
    circle,
  );
  const previous = await list(
    "SELECT SUM(COALESCE(actual,minutes)) AS minutes FROM shifts WHERE circle_id=? AND assignee=? AND status='completed' AND starts>=? AND starts<?",
    circle,
    user,
    w.previous,
    w.start,
  );
  const mine = shifts.filter((s) => s.assignee === user);
  const open = shifts.filter((s) => s.status === "open");
  return {
    week: w.week,
    assigned: mine.map((s) => ({
      title: s.title,
      starts: s.starts,
      minutes: s.minutes,
    })),
    unclaimed: open.length,
    pendingSwaps: requests.filter((r) => r.kind === "swap").length,
    respiteRequests: requests.filter((r) => r.kind === "respite").length,
    previousCompletedMinutes: Number(previous[0]?.minutes || 0),
  };
}
export function digestText(d: Awaited<ReturnType<typeof digestContent>>) {
  return [
    "Weekly coordination summary",
    "Assigned commitments",
    ...d.assigned.map((s) => s.starts + " · " + s.title),
    "Unclaimed shifts: " + d.unclaimed,
    "Pending swaps: " + d.pendingSwaps,
    "Respite requests: " + d.respiteRequests,
    "Previous completed hours: " + (d.previousCompletedMinutes / 60).toFixed(1),
  ].join("\n");
}
