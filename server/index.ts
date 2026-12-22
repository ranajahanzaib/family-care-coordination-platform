import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { digestContent, digestText, digestWindow } from "./digest";
import { runEscalations } from "./escalation";
import { openapi } from "./openapi";
import { inQuietHours } from "./quiet";
import { occurrence } from "./recurrence";
import { recipients as recipientTable } from "./schema";
type Env = {
  DB: D1Database;
  MODE: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  AUTH_SECRET?: string;
};
type State = { user: string };
const app = new Hono<{ Bindings: Env; Variables: State }>();
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const hash = async (s: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
const q = (db: D1Database, sql: string, ...args: unknown[]) =>
  db.prepare(sql).bind(...args);
const rows = async (db: D1Database, sql: string, ...args: unknown[]) =>
  (await q(db, sql, ...args).all()).results;
function publicOrigin(req: Request, env: Env) {
  const forwarded = req.headers.get("x-dp-origin") || "";
  return env.MODE === "demo" &&
    /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(forwarded)
    ? forwarded
    : new URL(req.url).origin;
}
async function notify(
  db: D1Database,
  circle: string,
  user: string,
  message: string,
  subject: string,
) {
  await q(
    db,
    "INSERT INTO notifications(id,circle_id,user_id,message,subject,dedupe) VALUES(?,?,?,?,?,?)",
    id(),
    circle,
    user,
    message,
    subject,
    id(),
  ).run();
}
const cookie = (req: Request) =>
  req.headers.get("cookie")?.match(/(?:^|; )dp_session=([^;]+)/)?.[1] ?? "";
const session = async (db: D1Database, user: string, secure: boolean) => {
  const token = id();
  await q(
    db,
    "INSERT INTO sessions VALUES(?,?,?)",
    await hash(token),
    user,
    Date.now() + 86400000 * 30,
  ).run();
  return (
    "dp_session=" +
    token +
    "; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000" +
    (secure ? "; Secure" : "")
  );
};
app.use("/api/*", async (c, next) => {
  if (c.req.path === "/api/v1/openapi.json") return next();
  const origin = c.req.header("origin");
  // Vite forwards requests to a separate loopback API in development.
  const localOrigin =
    c.env.MODE === "demo" &&
    !!origin &&
    /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(origin);
  if (
    c.req.method !== "GET" &&
    origin &&
    origin !== new URL(c.req.url).origin &&
    !localOrigin
  )
    return c.json({ error: "Invalid origin" }, 403);
  if (
    c.req.path === "/api/v1/auth/sign-in" ||
    c.req.path === "/api/v1/auth/demo" ||
    c.req.path === "/api/v1/auth/verify"
  ) {
    const key = await hash(
      (c.req.header("CF-Connecting-IP") || "local") + ":" + c.req.path,
    );
    const limit = await q(
      c.env.DB,
      "INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<? THEN 1 ELSE count+1 END,expires=CASE WHEN expires<? THEN excluded.expires ELSE expires END RETURNING count",
      key,
      Date.now() + 60000,
      Date.now(),
      Date.now(),
    ).first<{ count: number }>();
    if (limit && limit.count > 30)
      return c.json({ error: "Please try again later" }, 429);
  }
  if (
    c.req.path.startsWith("/api/v1/auth/") ||
    c.req.path.startsWith("/api/auth/")
  )
    return next();
  const s = await q(
    c.env.DB,
    "SELECT user_id FROM sessions WHERE token=? AND expires>?",
    await hash(cookie(c.req.raw)),
    Date.now(),
  ).first<{ user_id: string }>();
  if (!s) {
    const auth = createAuth(c.env, publicOrigin(c.req.raw, c.env));
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Sign in required" }, 401);
    await q(
      c.env.DB,
      "INSERT OR IGNORE INTO users VALUES(?,?,?)",
      id(),
      session.user.email.toLowerCase(),
      session.user.name,
    ).run();
    const user = await q(
      c.env.DB,
      "SELECT id FROM users WHERE email=?",
      session.user.email.toLowerCase(),
    ).first<{ id: string }>();
    c.set("user", user!.id);
  } else c.set("user", s.user_id);
  await next();
});
app.onError((_error, c) => {
  console.error("Request failed");
  return c.json({ error: "Unable to complete request" }, 500);
});
app.all("/api/auth/*", (c) =>
  createAuth(c.env, publicOrigin(c.req.raw, c.env)).handler(c.req.raw),
);
app.post("/api/v1/auth/sign-in", async (c) => {
  const parsed = z.object({ email: z.email() }).safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Invalid email" }, 400);
  const origin = publicOrigin(c.req.raw, c.env);
  let link = "";
  const auth = createAuth(c.env, origin, (url) => {
    link = url;
  });
  await auth.api.signInMagicLink({
    body: { email: parsed.data.email, callbackURL: origin + "/" },
    headers: c.req.raw.headers,
  });
  return c.json(link ? { link } : { ok: true });
});
app.get("/api/v1/openapi.json", (c) => c.json(openapi()));
app.get("/api/v1/auth/config", (c) => c.json({ demo: c.env.MODE === "demo" }));
app.post("/api/v1/auth/logout", async (c) => {
  await q(
    c.env.DB,
    "DELETE FROM sessions WHERE token=?",
    await hash(cookie(c.req.raw)),
  ).run();
  const response = await createAuth(
    c.env,
    publicOrigin(c.req.raw, c.env),
  ).api.signOut({ headers: c.req.raw.headers, asResponse: true });
  const headers = new Headers(response.headers);
  headers.append(
    "Set-Cookie",
    "dp_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
  );
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
});
app.post("/api/v1/auth/demo", async (c) => {
  if (c.env.MODE !== "demo") return c.json({ error: "Unavailable" }, 403);
  const db = c.env.DB,
    user = id(),
    circle = id();
  const names = [
    "Alex Morgan",
    "Jamie Morgan",
    "Taylor Morgan",
    "Sam Morgan",
    "Jordan Morgan",
  ];
  const users = [user, ...names.slice(1).map(() => id())];
  const rec = [id(), id(), id(), id()];
  const base = new Date();
  base.setUTCHours(0, 0, 0, 0);
  base.setUTCDate(base.getUTCDate() - ((base.getUTCDay() + 6) % 7));
  const statements = [
    q(
      db,
      "INSERT INTO circles(id,name,demo) VALUES(?,?,1)",
      circle,
      "Morgan family",
    ),
  ];
  names.forEach((n, i) => {
    statements.push(
      q(
        db,
        "INSERT INTO users VALUES(?,?,?)",
        users[i],
        users[i] + "@demo.invalid",
        n,
      ),
    );
    statements.push(
      q(
        db,
        "INSERT INTO members VALUES(?,?,?,?)",
        circle,
        users[i],
        i === 0 ? "owner" : "caregiver",
        [16, 12, 10, 8, 12][i],
      ),
    );
  });
  ["Mum", "Dad", "Emma", "Oliver"].forEach((n, i) =>
    statements.push(
      q(
        db,
        "INSERT INTO recipients VALUES(?,?,?,?,?,?)",
        rec[i],
        circle,
        n,
        i < 2 ? "Eldercare" : "Childcare",
        "",
        ["Home", "Home", "School", "School"][i],
      ),
    ),
  );
  const titles = [
    "Morning check-in",
    "School pickup",
    "Grocery shopping",
    "Meal preparation",
    "Companionship",
    "School drop-off",
    "Household assistance",
    "Appointment transport",
    "Afternoon childcare",
    "Evening check-in",
    "Overnight presence",
    "Lunch preparation",
    "Library outing",
    "Pharmacy collection",
    "Weekend childcare",
  ];
  let demoAssigned = "",
    demoOpen = "",
    demoAssignee = "";
  titles.forEach((t, i) => {
    const tid = id(),
      r = rec[i % 4],
      cat = i % 4 < 2 ? "Eldercare" : "Childcare",
      hour = [9, 15, 11, 17, 14, 8, 10, 13, 16, 18, 20, 12, 14, 10, 11][i];
    const first = new Date(
      base.getTime() + ((i % 7) * 24 + hour) * 3600000,
    ).toISOString();
    statements.push(
      q(
        db,
        "INSERT INTO templates(id,circle_id,recipient_id,title,category,start_local,duration,zone,recurrence,active) VALUES(?,?,?,?,?,?,?,?,?,1)",
        tid,
        circle,
        r,
        t,
        cat,
        first,
        60 + (i % 3) * 30,
        "UTC",
        "weekly",
      ),
    );
    for (let w = -6; w < 2; w++) {
      const starts = new Date(
        new Date(first).getTime() + w * 604800000,
      ).toISOString();
      const ass =
        w === 0 && [1, 10, 13].includes(i)
          ? null
          : users[[0, 0, 1, 0, 2, 0, 3, 1, 0, 4, 0, 2, 1, 4, 0][i]];
      const shiftId = id();
      if (w === 0 && i === 0) {
        demoAssigned = shiftId;
        demoAssignee = ass!;
      }
      if (w === 0 && i === 1) demoOpen = shiftId;
      statements.push(
        q(
          db,
          "INSERT INTO shifts(id,circle_id,template_id,recipient_id,title,category,starts,minutes,location,status,assignee,actual) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
          shiftId,
          circle,
          tid,
          r,
          t,
          cat,
          starts,
          60 + (i % 3) * 30,
          i % 4 < 2 ? "Home" : "School",
          w < 0 ? "completed" : ass ? "assigned" : "open",
          ass,
          w < 0 ? 60 + (i % 3) * 30 : null,
        ),
      );
    }
  });
  statements.push(
    q(
      db,
      "INSERT INTO requests(id,circle_id,kind,owner,shift_id,target) VALUES(?,?,?,?,?,?)",
      id(),
      circle,
      "swap",
      demoAssignee,
      demoAssigned,
      users[1],
    ),
  );
  statements.push(
    q(
      db,
      "INSERT INTO escalation_events(id,circle_id,shift_id,stage,created) VALUES(?,?,?,?,?)",
      id(),
      circle,
      demoOpen,
      0,
      now(),
    ),
  );
  statements.push(
    q(
      db,
      "INSERT INTO ledger VALUES(?,?,?,?,?,?)",
      id(),
      circle,
      users[2],
      45,
      base.toISOString().slice(0, 10),
      "Unscheduled assistance",
    ),
  );
  statements.push(
    q(
      db,
      "INSERT INTO requests(id,circle_id,kind,owner,start,end) VALUES(?,?,?,?,?,?)",
      id(),
      circle,
      "respite",
      users[0],
      new Date(base.getTime() + 5 * 86400000 + 9 * 3600000).toISOString(),
      new Date(base.getTime() + 5 * 86400000 + 17 * 3600000).toISOString(),
    ),
  );
  statements.push(
    q(
      db,
      "INSERT INTO plans VALUES(?,?,?,?,?,?)",
      id(),
      circle,
      "Weekend assistance estimate",
      8,
      25,
      "planned",
    ),
  );
  statements.push(
    q(
      db,
      "INSERT INTO notifications(id,circle_id,user_id,message,dedupe) VALUES(?,?,?,?,?)",
      id(),
      circle,
      user,
      "Review the requested respite period",
      "demo:" + circle,
    ),
  );
  await db.batch(statements);
  await q(
    db,
    "INSERT OR IGNORE INTO shift_assignments SELECT id,assignee FROM shifts WHERE circle_id=? AND assignee IS NOT NULL AND status IN ('assigned','completed')",
    circle,
  ).run();
  const headers = {
    "Set-Cookie": await session(
      db,
      user,
      new URL(c.req.url).protocol === "https:",
    ),
  };
  return c.json({ circle }, 200, headers);
});
app.post("/api/v1/auth/verify", async (c) => {
  const db = c.env.DB,
    token = z.string().parse((await c.req.json<any>()).token);
  const t = await q(
    db,
    "DELETE FROM tokens WHERE token=? AND expires>? RETURNING email,circle_id,role",
    await hash(token),
    Date.now(),
  ).first<{ email: string; circle_id: string | null; role: string | null }>();
  if (!t) return c.json({ error: "Link expired" }, 400);
  await q(
    db,
    "INSERT OR IGNORE INTO users VALUES(?,?,?)",
    id(),
    t.email,
    t.email.split("@")[0],
  ).run();
  const u = await q(db, "SELECT id FROM users WHERE email=?", t.email).first<{
    id: string;
  }>();
  if (t.circle_id)
    await q(
      db,
      "INSERT OR IGNORE INTO members VALUES(?,?,?,NULL)",
      t.circle_id,
      u!.id,
      t.role || "caregiver",
    ).run();
  return c.json({ ok: true }, 200, {
    "Set-Cookie": await session(
      db,
      u!.id,
      new URL(c.req.url).protocol === "https:",
    ),
  });
});
app.get("/api/v1/account/export", async (c) => {
  const u = c.get("user"),
    db = c.env.DB;
  const profile = await q(
    db,
    "SELECT id,email,name FROM users WHERE id=?",
    u,
  ).first();
  const memberships = await rows(
    db,
    "SELECT circle_id,role,capacity FROM members WHERE user_id=?",
    u,
  );
  const ledger = await rows(db, "SELECT * FROM ledger WHERE user_id=?", u);
  const availability = await rows(
    db,
    "SELECT * FROM availability WHERE user_id=?",
    u,
  );
  const requests = await rows(db, "SELECT * FROM requests WHERE owner=?", u);
  return c.json({ profile, memberships, ledger, availability, requests }, 200, {
    "Content-Disposition": "attachment; filename=account.json",
  });
});
app.post("/api/v1/account/delete", async (c) => {
  const u = c.get("user"),
    db = c.env.DB;
  if (
    await q(
      db,
      "SELECT circle_id FROM members WHERE user_id=? AND role='owner'",
      u,
    ).first()
  )
    return c.json(
      { error: "Transfer ownership or delete owned circles first" },
      409,
    );
  const user = await q(db, "SELECT email FROM users WHERE id=?", u).first<{
    email: string;
  }>();
  const au = await q(
    db,
    "SELECT id FROM auth_user WHERE email=?",
    user?.email || "",
  ).first<{ id: string }>();
  const statements = [
    q(db, "DELETE FROM sessions WHERE user_id=?", u),
    q(db, "DELETE FROM members WHERE user_id=?", u),
    q(db, "DELETE FROM availability WHERE user_id=?", u),
    q(db, "DELETE FROM notification_preferences WHERE user_id=?", u),
    q(db, "DELETE FROM notifications WHERE user_id=?", u),
    q(db, "DELETE FROM weekly_digests WHERE user_id=?", u),
    q(db, "DELETE FROM delivery_attempts WHERE user_id=?", u),
    q(
      db,
      "UPDATE users SET email=?,name='Deleted member' WHERE id=?",
      "deleted-" + u + "@invalid.local",
      u,
    ),
  ];
  if (au)
    statements.push(
      q(db, "DELETE FROM auth_session WHERE user_id=?", au.id),
      q(db, "DELETE FROM auth_account WHERE user_id=?", au.id),
      q(db, "DELETE FROM auth_verification WHERE identifier=?", user!.email),
      q(db, "DELETE FROM auth_user WHERE id=?", au.id),
    );
  await db.batch(statements);
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": "dp_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    },
  });
});
app.get("/api/v1/circles", async (c) =>
  c.json(
    await rows(
      c.env.DB,
      "SELECT c.*,m.role FROM circles c JOIN members m ON m.circle_id=c.id WHERE m.user_id=?",
      c.get("user"),
    ),
  ),
);
app.post("/api/v1/circles", async (c) => {
  const name = z
      .string()
      .min(1)
      .max(80)
      .parse((await c.req.json<any>()).name),
    circle = id(),
    db = c.env.DB;
  await db.batch([
    q(db, "INSERT INTO circles(id,name,demo) VALUES(?,?,0)", circle, name),
    q(
      db,
      "INSERT INTO members VALUES(?,?,?,NULL)",
      circle,
      c.get("user"),
      "owner",
    ),
  ]);
  return c.json({ id: circle });
});
app.use("/api/v1/c/:circle/*", async (c, next) => {
  const m = await q(
    c.env.DB,
    "SELECT role FROM members WHERE circle_id=? AND user_id=?",
    c.req.param("circle"),
    c.get("user"),
  ).first<{ role: string }>();
  if (!m) return c.json({ error: "Circle access denied" }, 403);
  if (c.req.method !== "GET" && m.role === "reader")
    return c.json({ error: "Read only" }, 403);
  await next();
});
app.get("/api/v1/c/:circle/workspace", async (c) => {
  const db = c.env.DB,
    k = c.req.param("circle");
  const tables = [
    "recipients",
    "templates",
    "shifts",
    "requests",
    "availability",
    "notifications",
    "ledger",
    "plans",
    "events",
    "escalation_policies",
    "escalation_events",
  ];
  const result: Record<string, unknown> = { user: c.get("user") };
  for (const t of tables)
    result[t] = await rows(
      db,
      "SELECT * FROM " +
        t +
        " WHERE circle_id=?" +
        (t === "notifications" ? " AND user_id=?" : ""),
      k,
      ...(t === "notifications" ? [c.get("user")] : []),
    );
  result.availability = (result.availability as Record<string, any>[]).filter(
    (a) => !a.private || a.user_id === c.get("user"),
  );
  result.recipients = await drizzle(db)
    .select()
    .from(recipientTable)
    .where(eq(recipientTable.circleId, k))
    .all();
  const viewerRole = await roles(db, k, c.get("user"));
  if (viewerRole === "owner" || viewerRole === "coordinator")
    result.invitations = await rows(
      db,
      "SELECT token AS id,email,expires,role FROM tokens WHERE circle_id=? AND expires>?",
      k,
      Date.now(),
    );
  result.digests = await rows(
    db,
    "SELECT * FROM weekly_digests WHERE circle_id=? AND user_id=? ORDER BY created DESC",
    k,
    c.get("user"),
  );
  result.deliveries = await rows(
    db,
    "SELECT * FROM delivery_attempts WHERE circle_id=? AND user_id=? ORDER BY created DESC",
    k,
    c.get("user"),
  );
  result.preferences = await q(
    db,
    "SELECT * FROM notification_preferences WHERE circle_id=? AND user_id=?",
    k,
    c.get("user"),
  ).first();
  result.respite_coverage = await rows(
    db,
    "SELECT rc.* FROM respite_coverage rc JOIN requests r ON r.id=rc.request_id WHERE r.circle_id=?",
    k,
  );
  result.shift_assignments = await rows(
    db,
    "SELECT a.* FROM shift_assignments a JOIN shifts s ON s.id=a.shift_id WHERE s.circle_id=?",
    k,
  );
  result.members = await rows(
    db,
    "SELECT u.id,u.name,m.role,m.capacity FROM members m JOIN users u ON u.id=m.user_id WHERE m.circle_id=?",
    k,
  );
  return c.json(result);
});
const roles = async (db: D1Database, k: string, u: string) =>
  (
    await q(
      db,
      "SELECT role FROM members WHERE circle_id=? AND user_id=?",
      k,
      u,
    ).first<{ role: string }>()
  )?.role;
app.post("/api/v1/c/:circle/:domain", async (c) => {
  const db = c.env.DB,
    k = c.req.param("circle"),
    u = c.get("user"),
    domain = c.req.param("domain"),
    body = await c.req.json<any>();
  const role = await roles(db, k, u),
    admin = role === "owner" || role === "coordinator";
  const event = () =>
    q(
      db,
      "INSERT INTO events VALUES(?,?,?,?,?,?)",
      id(),
      k,
      u,
      domain,
      body.id || domain,
      now(),
    );
  let stmt: D1PreparedStatement;
  let requestId: string | undefined;
  if (domain === "recipients" && admin) {
    const b = z
      .object({
        name: z.string().min(1).max(80),
        category: z.enum(["Eldercare", "Childcare"]),
        notes: z.string().max(500).default(""),
        location: z.string().max(100).default(""),
      })
      .parse(body);
    stmt = q(
      db,
      "INSERT INTO recipients VALUES(?,?,?,?,?,?)",
      id(),
      k,
      b.name,
      b.category,
      b.notes,
      b.location,
    );
  } else if (domain === "templates" && admin) {
    const b = z
      .object({
        title: z.string().min(1).max(100),
        recipient_id: z.string(),
        start: z.iso.datetime(),
        minutes: z.number().int().positive().max(1440),
        recurrence: z.enum(["daily", "weekly", "monthly"]),
        zone: z.string().default("UTC"),
        required_count: z.number().int().min(1).max(10).default(1),
        interval: z.number().int().min(1).max(52).default(1),
      })
      .parse(body);
    if (
      !(await q(
        db,
        "SELECT id FROM recipients WHERE id=? AND circle_id=?",
        b.recipient_id,
        k,
      ).first())
    )
      return c.json({ error: "Invalid recipient" }, 400);
    const tid = id();
    await q(
      db,
      "INSERT INTO templates(id,circle_id,recipient_id,title,category,start_local,duration,zone,recurrence,active) VALUES(?,?,?,?,?,?,?,?,?,1)",
      tid,
      k,
      b.recipient_id,
      b.title,
      "Other",
      b.start,
      b.minutes,
      b.zone,
      b.recurrence,
    ).run();
    await q(
      db,
      "UPDATE templates SET required_count=?,repeat_interval=? WHERE id=?",
      b.required_count,
      b.interval,
      tid,
    ).run();
    await generate(db, k);
    await event().run();
    return c.json({ id: tid });
  } else if (domain === "move-shift" && admin) {
    const b = z
      .object({ id: z.string(), starts: z.iso.datetime() })
      .parse(body);
    const shift = await q(
      db,
      "SELECT * FROM shifts WHERE id=? AND circle_id=?",
      b.id,
      k,
    ).first<{ assignee: string | null; minutes: number; status: string }>();
    if (!shift || !["open", "assigned"].includes(shift.status))
      return c.json({ error: "Shift cannot be moved" }, 409);
    const end = new Date(
      Date.parse(b.starts) + shift.minutes * 60000,
    ).toISOString();
    if (
      shift.assignee &&
      (await q(
        db,
        "SELECT id FROM shifts WHERE circle_id=? AND id<>? AND assignee=? AND status='assigned' AND julianday(starts)<julianday(?) AND julianday(starts)+minutes/1440.0>julianday(?)",
        k,
        b.id,
        shift.assignee,
        end,
        b.starts,
      ).first())
    )
      return c.json({ error: "Scheduling conflict" }, 409);
    const original = await q(
      db,
      "SELECT template_id,starts FROM shifts WHERE id=? AND circle_id=?",
      b.id,
      k,
    ).first<{ template_id: string | null; starts: string }>();
    if (original?.template_id) {
      await q(
        db,
        "INSERT OR IGNORE INTO recurrence_exceptions VALUES(?,?,?)",
        id(),
        original.template_id,
        original.starts,
      ).run();
    }
    stmt = q(
      db,
      "UPDATE shifts SET starts=? WHERE id=? AND circle_id=?",
      b.starts,
      b.id,
      k,
    );
  } else if (domain === "shift-action") {
    const b = z
      .object({
        id: z.string(),
        action: z.enum(["claim", "release", "complete", "cancel", "assign"]),
        user: z.string().optional(),
        actual: z.number().int().positive().optional(),
      })
      .parse(body);
    const shift = await q(
      db,
      "SELECT * FROM shifts WHERE id=? AND circle_id=?",
      b.id,
      k,
    ).first<{
      assignee: string | null;
      status: string;
      starts: string;
      minutes: number;
    }>();
    if (!shift) return c.json({ error: "Shift missing" }, 404);
    const staffing = await q(
      db,
      "SELECT required_count FROM shifts WHERE id=?",
      b.id,
    ).first<{ required_count: number }>();
    if ((b.action === "assign" || b.action === "cancel") && !admin)
      return c.json({ error: "Coordinator required" }, 403);
    if (
      staffing &&
      staffing.required_count > 1 &&
      ["claim", "assign", "release"].includes(b.action)
    ) {
      const ass = b.action === "assign" ? b.user : u;
      if (
        !ass ||
        !(await roles(db, k, ass)) ||
        (await roles(db, k, ass)) === "reader"
      )
        return c.json({ error: "Invalid caregiver" }, 400);
      if (!["open", "assigned"].includes(shift.status))
        return c.json({ error: "Shift unavailable" }, 409);
      if (b.action === "release" && ass !== u)
        return c.json({ error: "Forbidden" }, 403);
      const end = new Date(
        Date.parse(shift.starts) + shift.minutes * 60000,
      ).toISOString();
      if (
        b.action !== "release" &&
        (await q(
          db,
          "SELECT id FROM availability WHERE circle_id=? AND user_id=? AND julianday(start)<julianday(?) AND julianday(end)>julianday(?) UNION ALL SELECT s.id FROM shifts s JOIN shift_assignments a ON a.shift_id=s.id WHERE s.circle_id=? AND a.user_id=? AND s.id<>? AND s.status IN ('open','assigned') AND julianday(s.starts)<julianday(?) AND julianday(s.starts)+s.minutes/1440.0>julianday(?) LIMIT 1",
          k,
          ass,
          end,
          shift.starts,
          k,
          ass,
          b.id,
          end,
          shift.starts,
        ).first())
      )
        return c.json({ error: "Scheduling conflict" }, 409);
      const change =
        b.action === "release"
          ? q(
              db,
              "DELETE FROM shift_assignments WHERE shift_id=? AND user_id=?",
              b.id,
              ass,
            )
          : q(
              db,
              "INSERT OR IGNORE INTO shift_assignments SELECT ?,? WHERE (SELECT COUNT(*) FROM shift_assignments WHERE shift_id=?) < (SELECT required_count FROM shifts WHERE id=? AND status='open')",
              b.id,
              ass,
              b.id,
              b.id,
            );
      const result = await db.batch([
        change,
        q(
          db,
          "UPDATE shifts SET assignee=(SELECT user_id FROM shift_assignments WHERE shift_id=? ORDER BY user_id LIMIT 1),status=CASE WHEN (SELECT COUNT(*) FROM shift_assignments WHERE shift_id=?)>=required_count THEN 'assigned' ELSE 'open' END WHERE id=?",
          b.id,
          b.id,
          b.id,
        ),
        event(),
      ]);
      if (!result[0].meta.changes)
        return c.json({ error: "Assignment unavailable" }, 409);
      return c.json({ ok: true });
    }
    if (
      ["release", "complete"].includes(b.action) &&
      shift.assignee !== u &&
      !admin
    )
      return c.json({ error: "Assignment required" }, 403);
    if (b.action === "claim" && shift.status !== "open")
      return c.json({ error: "Shift is no longer open" }, 409);
    if (
      ["release", "complete"].includes(b.action) &&
      shift.status !== "assigned"
    )
      return c.json({ error: "Shift is not assigned" }, 409);
    const ass = b.action === "assign" ? b.user : u;
    if (["claim", "assign"].includes(b.action)) {
      if (!ass || !(await roles(db, k, ass)))
        return c.json({ error: "Invalid caregiver" }, 400);
      const end = new Date(
        Date.parse(shift.starts) + shift.minutes * 60000,
      ).toISOString();
      if ((await roles(db, k, ass)) === "reader")
        return c.json({ error: "Caregiver required" }, 400);
      if (
        await q(
          db,
          "SELECT id FROM availability WHERE circle_id=? AND user_id=? AND julianday(start)<julianday(?) AND julianday(end)>julianday(?)",
          k,
          ass,
          end,
          shift.starts,
        ).first()
      )
        return c.json({ error: "Caregiver is unavailable" }, 409);
      if (
        await q(
          db,
          "SELECT id FROM shifts WHERE circle_id=? AND assignee=? AND status='assigned' AND julianday(starts) < julianday(?) AND julianday(starts)+minutes/1440.0 > julianday(?)",
          k,
          ass,
          end,
          shift.starts,
        ).first()
      )
        return c.json({ error: "Scheduling conflict" }, 409);
    }
    const status =
      b.action === "complete"
        ? "completed"
        : b.action === "cancel"
          ? "cancelled"
          : b.action === "release"
            ? "open"
            : "assigned";
    const assigned =
      status === "open" ? null : status === "assigned" ? ass : shift.assignee;
    const res = await q(
      db,
      "UPDATE shifts SET status=?,assignee=?,actual=? WHERE id=? AND circle_id=? AND status=? AND assignee IS ?",
      status,
      assigned,
      b.actual || null,
      b.id,
      k,
      shift.status,
      shift.assignee,
    ).run();
    if (!res.meta.changes)
      return c.json({ error: "Shift changed, refresh and retry" }, 409);
    await db.batch([
      q(db, "DELETE FROM shift_assignments WHERE shift_id=?", b.id),
      ...(assigned && ["assigned", "completed"].includes(status)
        ? [
            q(
              db,
              "INSERT OR IGNORE INTO shift_assignments VALUES(?,?)",
              b.id,
              assigned,
            ),
          ]
        : []),
      event(),
    ]);
    if (assigned && assigned !== u && status === "assigned")
      await notify(db, k, assigned, "Assignment received", b.id);
    return c.json({ ok: true });
  } else if (domain === "requests") {
    const b = z
      .object({
        kind: z.enum(["respite", "swap"]),
        shift_id: z.string().optional(),
        target: z.string().optional(),
        alternative_shift_id: z.string().optional(),
        start: z.string().optional(),
        end: z.string().optional(),
      })
      .parse(body);
    if (b.kind === "respite" && (!b.start || !b.end || b.end <= b.start))
      return c.json({ error: "End must follow start" }, 400);
    if (
      b.kind === "swap" &&
      (await q(
        db,
        "SELECT id FROM shifts WHERE id=? AND circle_id=? AND required_count>1",
        b.shift_id || "",
        k,
      ).first())
    )
      return c.json(
        {
          error:
            "Use individual release and replacement for multi-caregiver shifts",
        },
        409,
      );
    if (
      b.kind === "swap" &&
      !(await q(
        db,
        "SELECT id FROM shifts WHERE id=? AND circle_id=? AND assignee=?",
        b.shift_id || "",
        k,
        u,
      ).first())
    )
      return c.json({ error: "Own assignment required" }, 403);
    if (b.target && (!(await roles(db, k, b.target)) || b.target === u))
      return c.json({ error: "Invalid recipient" }, 400);
    if (
      b.alternative_shift_id &&
      (!b.target ||
        !(await q(
          db,
          "SELECT id FROM shifts WHERE id=? AND circle_id=? AND assignee=? AND status='assigned' AND required_count=1",
          b.alternative_shift_id,
          k,
          b.target,
        ).first()))
    )
      return c.json({ error: "Invalid alternative shift" }, 400);
    requestId = id();
    stmt = q(
      db,
      "INSERT INTO requests(id,circle_id,kind,owner,shift_id,target,start,end,alternative_shift_id) VALUES(?,?,?,?,?,?,?,?,?)",
      requestId,
      k,
      b.kind,
      u,
      b.shift_id || null,
      b.target || null,
      b.start || null,
      b.end || null,
      b.alternative_shift_id || null,
    );
  } else if (domain === "request-action") {
    const b = z
      .object({
        id: z.string(),
        action: z.enum(["accept", "decline", "withdraw"]),
      })
      .parse(body);
    const r = await q(
      db,
      "SELECT * FROM requests WHERE id=? AND circle_id=?",
      b.id,
      k,
    ).first<{
      owner: string;
      target: string;
      kind: string;
      shift_id: string;
      alternative_shift_id: string | null;
      status: string;
    }>();
    if (!r || r.status !== "pending")
      return c.json({ error: "Request unavailable" }, 409);
    if (
      b.action === "withdraw"
        ? r.owner !== u
        : r.kind === "respite"
          ? !admin
          : r.owner === u || (r.target ? r.target !== u : false)
    )
      return c.json({ error: "Forbidden" }, 403);
    if (b.action === "accept" && r.kind === "respite") {
      const period = await q(
        db,
        "SELECT start,end FROM requests WHERE id=?",
        b.id,
      ).first<{ start: string; end: string }>();
      const conflicts = await q(
        db,
        "SELECT id FROM shifts WHERE circle_id=? AND assignee=? AND status='assigned' AND julianday(starts)<julianday(?) AND julianday(starts)+minutes/1440.0>julianday(?)",
        k,
        r.owner,
        period!.end,
        period!.start,
      ).all();
      if (conflicts.results.length)
        return c.json(
          { error: "Arrange replacement coverage before confirming respite" },
          409,
        );
      const unmet = await q(
        db,
        "SELECT s.id FROM respite_coverage rc JOIN shifts s ON s.id=rc.shift_id WHERE rc.request_id=? AND s.status<>'cancelled' AND (s.status<>'assigned' OR s.assignee=?)",
        b.id,
        r.owner,
      ).first();
      if (unmet)
        return c.json({ error: "Replacement coverage is still needed" }, 409);
    }
    if (b.action === "accept" && r.kind === "swap") {
      if (!(await roles(db, k, u))) return c.json({ error: "Forbidden" }, 403);
      const replacement = await q(
        db,
        "SELECT starts,minutes FROM shifts WHERE id=? AND circle_id=?",
        r.shift_id,
        k,
      ).first<{ starts: string; minutes: number }>();
      if (!replacement) return c.json({ error: "Shift missing" }, 404);
      const end = new Date(
        Date.parse(replacement.starts) + replacement.minutes * 60000,
      ).toISOString();
      if (
        await q(
          db,
          "SELECT id FROM availability WHERE circle_id=? AND user_id=? AND julianday(start)<julianday(?) AND julianday(end)>julianday(?)",
          k,
          u,
          end,
          replacement.starts,
        ).first()
      )
        return c.json({ error: "Replacement caregiver is unavailable" }, 409);
      const conflict = await q(
        db,
        "SELECT s.id FROM shifts s JOIN shifts t ON t.id=? WHERE s.circle_id=? AND s.assignee=? AND s.status='assigned' AND s.starts < datetime(t.starts,'+'||t.minutes||' minutes') AND datetime(s.starts,'+'||s.minutes||' minutes') > datetime(t.starts)",
        r.shift_id,
        k,
        u,
      ).first();
      if (conflict) return c.json({ error: "Scheduling conflict" }, 409);
      if (r.alternative_shift_id) {
        const alt = await q(
          db,
          "SELECT starts,minutes FROM shifts WHERE id=? AND circle_id=? AND assignee=? AND status='assigned' AND required_count=1",
          r.alternative_shift_id,
          k,
          u,
        ).first<{ starts: string; minutes: number }>();
        if (!alt) return c.json({ error: "Alternative shift changed" }, 409);
        const altEnd = new Date(
          Date.parse(alt.starts) + alt.minutes * 60000,
        ).toISOString();
        const blocked = await q(
          db,
          "SELECT id FROM availability WHERE circle_id=? AND user_id=? AND julianday(start)<julianday(?) AND julianday(end)>julianday(?) UNION ALL SELECT id FROM shifts WHERE circle_id=? AND assignee=? AND id NOT IN (?,?) AND status='assigned' AND julianday(starts)<julianday(?) AND julianday(starts)+minutes/1440.0>julianday(?) LIMIT 1",
          k,
          r.owner,
          altEnd,
          alt.starts,
          k,
          r.owner,
          r.shift_id,
          r.alternative_shift_id,
          altEnd,
          alt.starts,
        ).first();
        if (blocked)
          return c.json(
            { error: "Original caregiver is unavailable for the alternative" },
            409,
          );
      }
      const statements = [
        q(
          db,
          "UPDATE shifts SET assignee=? WHERE id=? AND circle_id=? AND assignee=? AND status='assigned' AND EXISTS(SELECT 1 FROM requests WHERE id=? AND status='pending') AND (? IS NULL OR EXISTS(SELECT 1 FROM shifts a WHERE a.id=? AND a.circle_id=? AND a.assignee=? AND a.status='assigned'))",
          u,
          r.shift_id,
          k,
          r.owner,
          b.id,
          r.alternative_shift_id,
          r.alternative_shift_id,
          k,
          u,
        ),
      ];
      if (r.alternative_shift_id)
        statements.push(
          q(
            db,
            "UPDATE shifts SET assignee=? WHERE id=? AND circle_id=? AND assignee=? AND changes()>0",
            r.owner,
            r.alternative_shift_id,
            k,
            u,
          ),
        );
      statements.push(
        q(
          db,
          "UPDATE requests SET status='accepted' WHERE id=? AND status='pending' AND changes()>0",
          b.id,
        ),
      );
      for (const [shiftId, person] of [
        [r.shift_id, u],
        ...(r.alternative_shift_id ? [[r.alternative_shift_id, r.owner]] : []),
      ]) {
        statements.push(
          q(
            db,
            "INSERT OR REPLACE INTO shift_assignments(shift_id,user_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM requests WHERE id=? AND status='accepted')",
            shiftId,
            person,
            b.id,
          ),
        );
        statements.push(
          q(
            db,
            "DELETE FROM shift_assignments WHERE shift_id=? AND user_id<>? AND EXISTS(SELECT 1 FROM requests WHERE id=? AND status='accepted')",
            shiftId,
            person,
            b.id,
          ),
        );
      }
      const result = await db.batch(statements);
      if (!result[0].meta.changes)
        return c.json({ error: "Assignment changed" }, 409);
    } else
      await q(
        db,
        "UPDATE requests SET status=? WHERE id=?",
        b.action === "accept"
          ? "accepted"
          : b.action === "decline"
            ? "declined"
            : "withdrawn",
        b.id,
      ).run();
    await event().run();
    return c.json({ ok: true });
  } else if (domain === "circle-settings" && role === "owner") {
    const b = z
      .object({
        name: z.string().min(1).max(80),
        retention_days: z.number().int().min(30).max(3650),
      })
      .parse(body);
    stmt = q(
      db,
      "UPDATE circles SET name=?,retention_days=? WHERE id=?",
      b.name,
      b.retention_days,
      k,
    );
  } else if (domain === "delete-circle" && role === "owner") {
    await db.batch([
      q(db, "DELETE FROM tokens WHERE circle_id=?", k),
      q(db, "DELETE FROM circles WHERE id=?", k),
    ]);
    return c.json({ ok: true });
  } else if (domain === "revoke-invite" && admin) {
    const token = z.string().parse(body.id);
    stmt = q(db, "DELETE FROM tokens WHERE token=? AND circle_id=?", token, k);
  } else if (domain === "remove-member" && role === "owner") {
    const target = z.string().parse(body.id);
    if (target === u) return c.json({ error: "Transfer ownership first" }, 400);
    if (
      await q(
        db,
        "SELECT id FROM shifts WHERE circle_id=? AND assignee=? AND status='assigned' AND julianday(starts)>=julianday(?)",
        k,
        target,
        now(),
      ).first()
    )
      return c.json({ error: "Reassign upcoming shifts first" }, 409);
    stmt = q(
      db,
      "DELETE FROM members WHERE circle_id=? AND user_id=?",
      k,
      target,
    );
  } else if (domain === "transfer-owner" && role === "owner") {
    const target = z.string().parse(body.id);
    if (target === u || !(await roles(db, k, target)))
      return c.json({ error: "Invalid member" }, 400);
    await db.batch([
      q(
        db,
        "UPDATE members SET role='coordinator' WHERE circle_id=? AND user_id=?",
        k,
        u,
      ),
      q(
        db,
        "UPDATE members SET role='owner' WHERE circle_id=? AND user_id=?",
        k,
        target,
      ),
      event(),
    ]);
    return c.json({ ok: true });
  } else if (domain === "escalation-policy" && admin) {
    const b = z
      .object({
        category: z.string().min(1).max(80),
        paused: z.boolean(),
        contact_chain: z.array(z.string()).max(50).default([]),
        stages: z
          .array(
            z.object({
              hours: z.number().min(0).max(720),
              audience: z.enum(["caregivers", "coordinators", "unresolved"]),
            }),
          )
          .min(1)
          .max(12),
      })
      .parse(body);
    if (b.stages.some((s, i) => i > 0 && s.hours >= b.stages[i - 1].hours))
      return c.json(
        { error: "Stages must be ordered from earliest to latest" },
        400,
      );
    for (const member of b.contact_chain)
      if (!(await roles(db, k, member)))
        return c.json({ error: "Invalid contact chain member" }, 400);
    stmt = q(
      db,
      "INSERT INTO escalation_policies(id,circle_id,category,stages,paused,contact_chain) VALUES(?,?,?,?,?,?) ON CONFLICT(circle_id,category) DO UPDATE SET stages=excluded.stages,paused=excluded.paused,contact_chain=excluded.contact_chain",
      id(),
      k,
      b.category,
      JSON.stringify(b.stages),
      Number(b.paused),
      JSON.stringify(b.contact_chain),
    );
  } else if (domain === "ack-escalation" && admin) {
    stmt = q(
      db,
      "UPDATE escalation_events SET acknowledged=1 WHERE id=? AND circle_id=?",
      z.string().parse(body.id),
      k,
    );
  } else if (domain === "ledger") {
    const b = z
      .object({
        minutes: z.number().int().positive().max(10080),
        date: z.iso.date(),
        category: z.string().min(1).max(80),
      })
      .parse(body);
    stmt = q(
      db,
      "INSERT INTO ledger VALUES(?,?,?,?,?,?)",
      id(),
      k,
      u,
      b.minutes,
      b.date,
      b.category,
    );
  } else if (domain === "edit-template" && admin) {
    const b = z
      .object({
        id: z.string(),
        title: z.string().min(1).max(100),
        minutes: z.number().int().positive().max(1440),
        recurrence: z.enum(["daily", "weekly", "monthly"]),
        interval: z.number().int().min(1).max(52),
      })
      .parse(body);
    const template = await q(
      db,
      "SELECT id FROM templates WHERE id=? AND circle_id=?",
      b.id,
      k,
    ).first();
    if (!template) return c.json({ error: "Template missing" }, 404);
    if (
      await q(
        db,
        "SELECT id FROM shifts WHERE template_id=? AND status='assigned' AND julianday(starts)>julianday(?) LIMIT 1",
        b.id,
        now(),
      ).first()
    )
      return c.json(
        { error: "Release future assignments before editing the series" },
        409,
      );
    await db.batch([
      q(
        db,
        "UPDATE templates SET title=?,duration=?,recurrence=?,repeat_interval=? WHERE id=? AND circle_id=?",
        b.title,
        b.minutes,
        b.recurrence,
        b.interval,
        b.id,
        k,
      ),
      q(
        db,
        "DELETE FROM shifts WHERE template_id=? AND circle_id=? AND status='open' AND julianday(starts)>julianday(?)",
        b.id,
        k,
        now(),
      ),
      event(),
    ]);
    await generate(db, k);
    return c.json({ ok: true });
  } else if (domain === "template-state" && admin) {
    const b = z.object({ id: z.string(), active: z.boolean() }).parse(body);
    stmt = q(
      db,
      "UPDATE templates SET active=? WHERE id=? AND circle_id=?",
      Number(b.active),
      b.id,
      k,
    );
  } else if (domain === "digest-preview") {
    const zone = await q(
      db,
      "SELECT zone FROM notification_preferences WHERE circle_id=? AND user_id=?",
      k,
      u,
    ).first<{ zone: string }>();
    return c.json(
      await digestContent(db, k, u, Date.now(), zone?.zone || "UTC"),
    );
  } else if (domain === "preferences") {
    const b = z
      .object({
        email_enabled: z.boolean(),
        digest_enabled: z.boolean(),
        digest_day: z.number().int().min(1).max(7).default(1),
        digest_time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .default("09:00"),
        zone: z.string().default("UTC"),
        quiet_start: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .default("22:00"),
        quiet_end: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .default("08:00"),
      })
      .parse(body);
    try {
      digestWindow(Date.now(), b.zone);
    } catch {
      return c.json({ error: "Invalid time zone" }, 400);
    }
    stmt = q(
      db,
      "INSERT INTO notification_preferences(circle_id,user_id,email_enabled,digest_enabled,digest_day,digest_time,zone,quiet_start,quiet_end) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(circle_id,user_id) DO UPDATE SET email_enabled=excluded.email_enabled,digest_enabled=excluded.digest_enabled,digest_day=excluded.digest_day,digest_time=excluded.digest_time,zone=excluded.zone,quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end",
      k,
      u,
      Number(b.email_enabled),
      Number(b.digest_enabled),
      b.digest_day,
      b.digest_time,
      b.zone,
      b.quiet_start,
      b.quiet_end,
    );
  } else if (domain === "capacity") {
    const n = z.number().min(0).max(168).parse(body.hours);
    stmt = q(
      db,
      "UPDATE members SET capacity=? WHERE circle_id=? AND user_id=?",
      n,
      k,
      u,
    );
  } else if (domain === "availability") {
    const b = z
      .object({
        start: z.iso.datetime(),
        end: z.iso.datetime(),
        private: z.boolean().default(true),
      })
      .parse(body);
    if (b.end <= b.start)
      return c.json({ error: "End must follow start" }, 400);
    stmt = q(
      db,
      "INSERT INTO availability(id,circle_id,user_id,start,end,private) VALUES(?,?,?,?,?,?)",
      id(),
      k,
      u,
      b.start,
      b.end,
      Number(b.private),
    );
  } else if (domain === "plans" && admin) {
    const b = z
      .object({
        title: z.string().min(1),
        hours: z.number().positive(),
        rate: z.number().min(0),
      })
      .parse(body);
    stmt = q(
      db,
      "INSERT INTO plans VALUES(?,?,?,?,?,'planned')",
      id(),
      k,
      b.title,
      b.hours,
      b.rate,
    );
  } else if (domain === "read") {
    stmt = q(
      db,
      "UPDATE notifications SET read=1 WHERE circle_id=? AND user_id=?",
      k,
      u,
    );
  } else if (domain === "invite" && admin) {
    const b = z
      .object({
        email: z.email(),
        role: z.enum(["coordinator", "caregiver", "reader"]),
      })
      .parse(body);
    const token = id() + id();
    await q(
      db,
      "INSERT INTO tokens VALUES(?,?,?,?,?)",
      await hash(token),
      b.email.toLowerCase(),
      Date.now() + 86400000,
      k,
      b.role,
    ).run();
    const url = new URL("/", publicOrigin(c.req.raw, c.env));
    url.searchParams.set("token", token);
    return c.json({ link: url.toString() });
  } else return c.json({ error: "Forbidden or unknown action" }, 403);
  if (domain === "requests" && body.kind === "respite" && requestId) {
    await db.batch([
      stmt,
      q(
        db,
        "INSERT OR IGNORE INTO respite_coverage SELECT ?,id FROM shifts WHERE circle_id=? AND assignee=? AND status='assigned' AND julianday(starts)<julianday(?) AND julianday(starts)+minutes/1440.0>julianday(?)",
        requestId,
        k,
        u,
        body.end,
        body.start,
      ),
      event(),
    ]);
  } else await db.batch([stmt, event()]);
  if (domain === "requests") {
    const targets = await rows(
      db,
      "SELECT user_id FROM members WHERE circle_id=? AND user_id<>? AND role<>'reader'",
      k,
      u,
    );
    for (const t of targets as Record<string, any>[])
      await notify(
        db,
        k,
        t.user_id,
        body.kind === "respite" ? "Respite requested" : "Swap requested",
        body.shift_id || "",
      );
  }
  return c.json({ ok: true });
});
async function generate(db: D1Database, circle?: string) {
  const ts = await rows(
    db,
    "SELECT t.*,r.category,r.location FROM templates t LEFT JOIN recipients r ON r.id=t.recipient_id WHERE t.active=1" +
      (circle ? " AND t.circle_id=?" : ""),
    ...(circle ? [circle] : []),
  );
  for (const t of ts as Record<string, any>[]) {
    const first = new Date(t.start_local),
      end = Date.now() + 14 * 86400000;
    if (!Number.isFinite(first.getTime())) continue;
    for (let n = 0; n < 4000; n++) {
      const d = new Date(
        occurrence(
          t.start_local,
          t.zone,
          t.recurrence,
          n * (t.repeat_interval || 1),
        ),
      );
      if (d.getTime() > end) break;
      if (d.getTime() < Date.now() - 86400000) continue;
      await q(
        db,
        "INSERT OR IGNORE INTO shifts(id,circle_id,template_id,recipient_id,title,category,starts,minutes,location,required_count) SELECT ?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM recurrence_exceptions WHERE template_id=? AND original_start=?)",
        id(),
        t.circle_id,
        t.id,
        t.recipient_id,
        t.title,
        t.category || "Other",
        d.toISOString(),
        t.duration,
        t.location || "",
        t.required_count || 1,
        t.id,
        d.toISOString(),
      ).run();
    }
  }
}
export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env) {
    await generate(env.DB);
    await env.DB.prepare(
      "DELETE FROM notifications WHERE created<>'' AND julianday(created)<julianday('now')-(SELECT retention_days FROM circles WHERE id=notifications.circle_id)",
    ).run();
    await env.DB.prepare(
      "DELETE FROM weekly_digests WHERE julianday(created)<julianday('now')-(SELECT retention_days FROM circles WHERE id=weekly_digests.circle_id)",
    ).run();
    const at = Date.now();
    const prefs = await rows(
      env.DB,
      "SELECT p.* FROM notification_preferences p JOIN circles c ON c.id=p.circle_id WHERE p.digest_enabled=1 AND c.demo=0",
    );
    for (const p of prefs as Record<string, any>[]) {
      const w = digestWindow(at, p.zone);
      const time = w.local.toPlainTime().toString().slice(0, 5);
      if (w.local.dayOfWeek !== p.digest_day || time < p.digest_time) continue;
      const content = await digestContent(
        env.DB,
        p.circle_id,
        p.user_id,
        at,
        p.zone,
      );
      const dedupe = "digest:" + p.circle_id + ":" + p.user_id + ":" + w.week;
      const created = await q(
        env.DB,
        "INSERT OR IGNORE INTO weekly_digests VALUES(?,?,?,?,?,?)",
        id(),
        p.circle_id,
        p.user_id,
        w.week,
        JSON.stringify(content),
        now(),
      ).run();
      if (!created.meta.changes) continue;
      await env.DB.batch([
        q(
          env.DB,
          "INSERT OR IGNORE INTO delivery_attempts VALUES(?,?,?,?,?,?,0,?)",
          id(),
          p.circle_id,
          p.user_id,
          "digest",
          dedupe,
          "pending",
          now(),
        ),
        q(
          env.DB,
          "INSERT OR IGNORE INTO notifications(id,circle_id,user_id,message,dedupe) VALUES(?,?,?,?,?)",
          id(),
          p.circle_id,
          p.user_id,
          "Your weekly coordination summary is ready",
          dedupe,
        ),
      ]);
    }
    const notices = await rows(
      env.DB,
      "SELECT n.id,n.circle_id,n.user_id FROM notifications n JOIN notification_preferences p ON p.circle_id=n.circle_id AND p.user_id=n.user_id JOIN circles c ON c.id=n.circle_id WHERE p.email_enabled=1 AND c.demo=0 AND n.read=0",
    );
    for (const n of notices as Record<string, any>[])
      await q(
        env.DB,
        "INSERT OR IGNORE INTO delivery_attempts VALUES(?,?,?,?,?,?,0,?)",
        id(),
        n.circle_id,
        n.user_id,
        "notification",
        "notice:" + n.id,
        "pending",
        now(),
      ).run();
    const pending = await rows(
      env.DB,
      `SELECT d.*,u.email FROM delivery_attempts d JOIN users u ON u.id=d.user_id JOIN circles c ON c.id=d.circle_id WHERE d.status='pending' AND d.attempts<5 AND c.demo=0`,
    );
    for (const d of pending as Record<string, any>[]) {
      if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) continue;
      const pref = await q(
        env.DB,
        "SELECT * FROM notification_preferences WHERE circle_id=? AND user_id=?",
        d.circle_id,
        d.user_id,
      ).first<{
        email_enabled: number;
        digest_enabled: number;
        zone: string;
        quiet_start: string;
        quiet_end: string;
      }>();
      if (
        !pref ||
        (d.kind === "digest" ? !pref.digest_enabled : !pref.email_enabled)
      ) {
        await q(
          env.DB,
          "UPDATE delivery_attempts SET status='cancelled' WHERE id=?",
          d.id,
        ).run();
        continue;
      }
      if (inQuietHours(at, pref.zone, pref.quiet_start, pref.quiet_end))
        continue;
      let text: string;
      if (d.kind === "digest") {
        const digest = await q(
          env.DB,
          "SELECT content FROM weekly_digests WHERE circle_id=? AND user_id=? ORDER BY created DESC LIMIT 1",
          d.circle_id,
          d.user_id,
        ).first<{ content: string }>();
        if (!digest) continue;
        text = digestText(JSON.parse(digest.content));
      } else {
        const notice = await q(
          env.DB,
          "SELECT message,read FROM notifications WHERE id=? AND circle_id=? AND user_id=?",
          String(d.dedupe).replace("notice:", ""),
          d.circle_id,
          d.user_id,
        ).first<{ message: string; read: number }>();
        if (!notice || notice.read) {
          await q(
            env.DB,
            "UPDATE delivery_attempts SET status='cancelled' WHERE id=?",
            d.id,
          ).run();
          continue;
        }
        text = notice.message;
      }
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.EMAIL_API_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": d.dedupe,
          },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: d.email,
            subject:
              d.kind === "digest"
                ? "Your weekly coordination summary"
                : "A coordination update",
            text,
          }),
        });
        await q(
          env.DB,
          "UPDATE delivery_attempts SET attempts=attempts+1,status=? WHERE id=?",
          res.ok ? "sent" : "pending",
          d.id,
        ).run();
      } catch {
        await q(
          env.DB,
          "UPDATE delivery_attempts SET attempts=attempts+1 WHERE id=?",
          d.id,
        ).run();
      }
    }
    await runEscalations(env.DB);
  },
};
