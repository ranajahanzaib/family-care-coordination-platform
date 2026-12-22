import { afterAll, describe, expect, it } from "vitest";
import { digestContent, digestWindow } from "../server/digest";
import { defaultStages, dueStages, runEscalations } from "../server/escalation";
import worker from "../server/index";
import { database } from "../server/sqlite";
const db = database(":memory:");
afterAll(() => db.sql.close());
async function call(path: string, body?: unknown, cookie = "") {
  return worker.fetch(
    new Request("http://localhost/api/v1/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { DB: db, MODE: "demo" } as any,
    {} as any,
  );
}
describe("coordination", () => {
  it("orders escalation thresholds and deduplicates notifications", async () => {
    expect(
      dueStages(
        defaultStages,
        "2026-01-03T00:00:00Z",
        Date.parse("2026-01-01T12:00:00Z"),
      ),
    ).toEqual([0]);
    const a = await call("auth/demo", {}),
      circle = ((await a.json()) as any).circle;
    const shift = db.sql
      .prepare(
        "SELECT id FROM shifts WHERE circle_id=? AND status='open' LIMIT 1",
      )
      .get(circle) as any;
    const at = Date.now();
    db.sql
      .prepare("UPDATE shifts SET starts=? WHERE id=?")
      .run(new Date(at + 3600000).toISOString(), shift.id);
    await runEscalations(db as any, at);
    const count = () =>
      Number(
        (
          db.sql
            .prepare(
              "SELECT COUNT(*) AS n FROM escalation_events WHERE shift_id=?",
            )
            .get(shift.id) as any
        ).n,
      );
    const first = count();
    expect(first).toBe(3);
    await runEscalations(db as any, at);
    expect(count()).toBe(first);
  });
  it("builds a local-time digest window across daylight saving", () => {
    const w = digestWindow(
      Date.parse("2026-03-08T16:00:00Z"),
      "America/New_York",
    );
    expect(w.start).toBe("2026-03-02T05:00:00.000Z");
    expect(w.end).toBe("2026-03-09T04:00:00.000Z");
  });
  it("previews a personalized digest", async () => {
    const a = await call("auth/demo", {}),
      circle = ((await a.json()) as any).circle,
      cookie = a.headers.get("set-cookie")!.split(";")[0];
    const workspace = (await (
      await call("c/" + circle + "/workspace", undefined, cookie)
    ).json()) as any;
    const d = await digestContent(
      db as any,
      circle,
      workspace.user,
      Date.now(),
      "UTC",
    );
    expect(d.unclaimed).toBeGreaterThan(0);
    expect(d.assigned.length).toBeGreaterThan(0);
  });
});
describe("multi-caregiver coverage", () => {
  it("generates a two-person shift and accepts distinct claims", async () => {
    const a = await call("auth/demo", {}),
      circle = ((await a.json()) as any).circle,
      cookie = a.headers.get("set-cookie")!.split(";")[0];
    const w = (await (
      await call("c/" + circle + "/workspace", undefined, cookie)
    ).json()) as any;
    const starts = new Date(Date.now() + 86400000 * 10).toISOString();
    const created = await call(
      "c/" + circle + "/templates",
      {
        title: "Two-person outing",
        recipient_id: w.recipients[0].id,
        start: starts,
        minutes: 30,
        recurrence: "weekly",
        zone: "UTC",
        required_count: 2,
      },
      cookie,
    );
    expect(created.status).toBe(200);
    const shift = db.sql
      .prepare("SELECT id FROM shifts WHERE circle_id=? AND title=? LIMIT 1")
      .get(circle, "Two-person outing") as any;
    expect(
      (
        await call(
          "c/" + circle + "/shift-action",
          { id: shift.id, action: "claim" },
          cookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        db.sql
          .prepare("SELECT status FROM shifts WHERE id=?")
          .get(shift.id) as any
      ).status,
    ).toBe("open");
    expect(
      (
        await call(
          "c/" + circle + "/shift-action",
          {
            id: shift.id,
            action: "assign",
            user: w.members.find((m: any) => m.id !== w.user).id,
          },
          cookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        db.sql
          .prepare("SELECT status FROM shifts WHERE id=?")
          .get(shift.id) as any
      ).status,
    ).toBe("assigned");
  });
});
it("exchanges two assignments together", async () => {
  const a = await call("auth/demo", {}),
    circle = ((await a.json()) as any).circle,
    cookie = a.headers.get("set-cookie")!.split(";")[0];
  const w = (await (
    await call("c/" + circle + "/workspace", undefined, cookie)
  ).json()) as any;
  const target = w.members.find((m: any) => m.id !== w.user).id;
  const first = crypto.randomUUID(),
    second = crypto.randomUUID();
  const start = new Date(Date.now() + 86400000 * 20).toISOString();
  const later = new Date(Date.now() + 86400000 * 21).toISOString();
  const insert = db.sql.prepare(
    "INSERT INTO shifts(id,circle_id,title,category,starts,minutes,status,assignee) VALUES(?,?,?,'Other',?,30,'assigned',?)",
  );
  insert.run(first, circle, "First", start, w.user);
  insert.run(second, circle, "Second", later, target);
  const token = crypto.randomUUID();
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  db.sql
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(hash, target, Date.now() + 3600000);
  const response = await call(
    "c/" + circle + "/requests",
    { kind: "swap", shift_id: first, target, alternative_shift_id: second },
    cookie,
  );
  expect(response.status).toBe(200);
  const request = db.sql
    .prepare("SELECT id FROM requests WHERE circle_id=? AND shift_id=?")
    .get(circle, first) as any;
  expect(
    (
      await call(
        "c/" + circle + "/request-action",
        { id: request.id, action: "accept" },
        "dp_session=" + token,
      )
    ).status,
  ).toBe(200);
  expect(
    (db.sql.prepare("SELECT assignee FROM shifts WHERE id=?").get(first) as any)
      .assignee,
  ).toBe(target);
  expect(
    (
      db.sql
        .prepare("SELECT assignee FROM shifts WHERE id=?")
        .get(second) as any
    ).assignee,
  ).toBe(w.user);
});
