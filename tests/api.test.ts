import { afterAll, describe, expect, it } from "vitest";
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
describe("private circle coordination", () => {
  it("requires authentication", async () => {
    expect((await call("circles")).status).toBe(401);
  });
  it("isolates circles and atomically claims shifts", async () => {
    const a = await call("auth/demo", {}),
      ac = a.headers.get("set-cookie")!.split(";")[0],
      aid = ((await a.json()) as any).circle;
    const b = await call("auth/demo", {}),
      bc = b.headers.get("set-cookie")!.split(";")[0];
    expect((await call("c/" + aid + "/workspace", undefined, bc)).status).toBe(
      403,
    );
    const w = (await (
      await call("c/" + aid + "/workspace", undefined, ac)
    ).json()) as any;
    expect(w.members).toHaveLength(5);
    expect(w.templates).toHaveLength(15);
    db.sql
      .prepare(
        "UPDATE shifts SET status='open',assignee=NULL WHERE circle_id=? AND assignee=? AND status='assigned'",
      )
      .run(aid, w.user);
    const shift = w.shifts.find((s: any) => s.status === "open");
    const results = await Promise.all([
      call("c/" + aid + "/shift-action", { id: shift.id, action: "claim" }, ac),
      call("c/" + aid + "/shift-action", { id: shift.id, action: "claim" }, ac),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("consumes sign-in links once", async () => {
    const link = (await (
      await call("auth/sign-in", { email: "test@example.com" })
    ).json()) as any;
    expect(link.link).toContain("/api/auth/magic-link/verify");
    const url = new URL(link.link);
    const verified = await worker.fetch(
      new Request(url),
      { DB: db, MODE: "demo" } as any,
      {} as any,
    );
    expect(verified.status).toBe(302);
    const cookie = verified.headers.get("set-cookie")!.split(";")[0];
    expect((await call("circles", undefined, cookie)).status).toBe(200);
    const reused = await worker.fetch(
      new Request(url),
      { DB: db, MODE: "demo" } as any,
      {} as any,
    );
    expect(reused.headers.get("location")).not.toBe("http://localhost/");
  });
});
