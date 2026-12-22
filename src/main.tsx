import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Download,
  HeartHandshake,
  LayoutDashboard,
  MapPin,
  Menu,
  Moon,
  Palmtree,
  Plus,
  Repeat2,
  Settings,
  Shield,
  Sun,
  Timer,
  UserRound,
  Users,
  X,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "./components/ui/button";
import "./style.css";
type Row = Record<string, any>;
type Data = Record<string, any>;
const nav = [
  ["Dashboard", LayoutDashboard],
  ["Calendar", CalendarDays],
  ["Responsibilities", Repeat2],
  ["Care recipients", HeartHandshake],
  ["Family members", Users],
  ["Workload & capacity", ChartNoAxesCombined],
  ["Availability", Clock3],
  ["Swaps", ArrowLeftRight],
  ["Respite planner", Palmtree],
  ["Coverage gaps", CircleAlert],
  ["Outside help", BriefcaseBusiness],
  ["Notifications", Bell],
  ["Reports", Download],
  ["Settings", Settings],
] as const;
const api = async (path: string, body?: unknown) => {
  const r = await fetch("/api/v1/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j: any = await r.json();
  if (!r.ok) throw Error(j.error || "Request failed");
  return j;
};
const monday = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const add = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  d.toLocaleDateString("en-US", opts);
const time = (s: string) =>
  new Date(s).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const hours = (n: number) => (n / 60).toFixed(1).replace(/\.0$/, "") + " h";
const initials = (s: string) =>
  s
    .split(" ")
    .map((x) => x[0])
    .slice(0, 2)
    .join("");
const colors = ["#6daea1", "#819fbd", "#b399c0", "#d0a479", "#8aab8e"];
function App() {
  const [digest, Z] = useState<Row | null>(null);
  const [editing, T] = useState<Row | null>(null);
  const [swapTarget, ST] = useState("");
  const [reportType, RT] = useState("Weekly rota");
  const [reportStart, RS] = useState(
    new Date().toISOString().slice(0, 8) + "01",
  );
  const [reportEnd, RE] = useState(new Date().toISOString().slice(0, 10));
  const [signed, A] = useState(false),
    [demo, J] = useState(false);
  const [circles, C] = useState<Row[]>([]),
    [circle, K] = useState(""),
    [data, D] = useState<Data | null>(null),
    [page, P] = useState("Dashboard"),
    [week, W] = useState(monday(new Date())),
    [view, V] = useState("Week"),
    [selected, S] = useState<Row | null>(null),
    [modal, M] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [light, L] = useState(localStorage.theme === "light"),
    [menu, U] = useState(false),
    [filter, F] = useState("All"),
    [day, G] = useState(new Date()),
    [link, Q] = useState("");
  const load = async (k = circle) => {
    const cs = await api("circles");
    A(true);
    C(cs);
    const key = k || cs[0]?.id;
    if (key) {
      K(key);
      D(await api("c/" + key + "/workspace"));
    } else {
      K("");
      D(null);
    }
  };
  useEffect(() => {
    (async () => {
      const config = await api("auth/config").catch(() => ({ demo: false }));
      J(config.demo);
      try {
        const token = new URLSearchParams(location.search).get("token");
        if (token) {
          await api("auth/verify", { token });
          history.replaceState({}, "", location.pathname);
        }
        await load();
      } catch {
        D(null);
        if (config.demo && !sessionStorage.signedOut && !location.search) {
          try {
            sessionStorage.removeItem("signedOut");
            const r = await api("auth/demo", {});
            await load(r.circle);
          } catch (e) {
            E((e as Error).message);
          }
        }
      }
    })();
  }, []);
  useEffect(() => {
    if (!selected && !modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], textarea",
        ) || [],
      );
    focusable()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        S(null);
        M("");
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusable(),
        first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [selected, modal]);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  const run = async (fn: () => Promise<void>) => {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  };
  const act = (domain: string, body: unknown) =>
    run(async () => {
      await api("c/" + circle + "/" + domain, body);
      await load(circle);
      S(null);
      M("");
    });
  const go = (p: string) => {
    P(p);
    U(false);
    S(null);
    F("All");
    E("");
  };
  const startDemo = () =>
    run(async () => {
      const r = await api("auth/demo", {});
      await load(r.circle);
    });
  const isOwner = circles.find((c) => c.id === circle)?.role === "owner";
  const canCoordinate =
    isOwner || circles.find((c) => c.id === circle)?.role === "coordinator";
  const members: Row[] = data?.members || [],
    shifts: Row[] = data?.shifts || [],
    recipients: Row[] = data?.recipients || [];
  const name = (id: string) =>
    members.find((m) => m.id === id)?.name || "Unclaimed";
  const rec = (id: string) =>
    recipients.find((r) => r.id === id)?.name || "Family";
  const current = shifts.filter(
    (s) =>
      s.starts >= week.toISOString() &&
      s.starts < add(week, 7).toISOString() &&
      s.status !== "cancelled",
  );
  const open = current.filter((s) => s.status === "open"),
    assigned = current.filter(
      (s) => s.status === "assigned" || s.status === "completed",
    );
  const previous = shifts.filter(
    (s) =>
      s.starts >= add(week, -7).toISOString() &&
      s.starts < week.toISOString() &&
      ["assigned", "completed"].includes(s.status),
  );
  const total = assigned.reduce((a, s) => a + s.minutes, 0),
    covered = current.length
      ? Math.round((assigned.length / current.length) * 100)
      : 0;
  const pending = (data?.requests || []).filter(
    (r: Row) => r.status === "pending",
  );
  const head = (title: string, sub: string) => (
    <div className="pagehead">
      <div>
        <div className="eyebrow">FAMILY WORKSPACE</div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
    </div>
  );
  const shiftButton = (s: Row) => (
    <button className="shiftrow" key={s.id} onClick={() => S(s)}>
      <span className="datebox">
        <b>{new Date(s.starts).getDate()}</b>
        <small>{fmt(new Date(s.starts), { month: "short" })}</small>
      </span>
      <span className="rowtext">
        <b>{s.title}</b>
        <small>
          {rec(s.recipient_id)} · {time(s.starts)} · {hours(s.minutes)}
        </small>
      </span>
      <span className={"pill " + s.status}>
        {s.status === "open" ? "Unclaimed" : s.status}
      </span>
      <ChevronRight size={16} />
    </button>
  );
  if (signed && !data)
    return (
      <main className="login">
        <div className="brandmark">
          <HeartHandshake />
        </div>
        <h1>Create your circle</h1>
        <p>Give your private family workspace a name.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              const r = await api("circles", f);
              await load(r.id);
            });
          }}
        >
          <label>
            Circle name
            <input name="name" required maxLength={80} />
          </label>
          <Button>Create circle</Button>
        </form>
        {err && <p role="alert">{err}</p>}
      </main>
    );
  if (!data)
    return (
      <main className="login">
        <div className="brandmark">
          <HeartHandshake />
        </div>
        <h1>Default Person</h1>
        <p>Family care coordination, shared thoughtfully.</p>
        {demo && (
          <Button disabled={busy} onClick={startDemo}>
            Explore the demo <ArrowUpRight size={17} />
          </Button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              const r = await api("auth/sign-in", { email: f.get("email") });
              Q(r.link || "Check your email for your sign-in link.");
            });
          }}
        >
          <label>
            Email address
            <input type="email" name="email" required />
          </label>
          <button>Send sign-in link</button>
        </form>
        {link &&
          (link.startsWith("http") ? (
            <a href={link}>Open local sign-in link</a>
          ) : (
            <p>{link}</p>
          ))}
        {err && <p role="alert">{err}</p>}
      </main>
    );
  const distribution = (m: Row) =>
    assigned
      .filter((s) => s.assignee === m.id)
      .reduce((a, s) => a + s.minutes, 0);
  const matches = (s: Row) =>
    filter === "All" ||
    s.category === filter ||
    s.status === filter ||
    s.assignee === filter ||
    s.recipient_id === filter;
  const calendar = (
    <section className="panel calendar">
      <div className="panelhead">
        <div>
          <div className="eyebrow">SHARED SCHEDULE</div>
          <h2>Care calendar</h2>
        </div>
        <div className="seg">
          {["Day", "Week", "Month"].map((v) => (
            <button
              key={v}
              className={view === v ? "active" : ""}
              onClick={() => V(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="caltools">
        <div className="datecontrol">
          <button
            aria-label="Previous period"
            onClick={() =>
              W(add(week, view === "Month" ? -28 : view === "Day" ? -1 : -7))
            }
          >
            <ChevronLeft size={16} />
          </button>
          <b>
            {view === "Month"
              ? fmt(week, { month: "long", year: "numeric" })
              : fmt(week, { month: "short", day: "numeric" }) +
                " – " +
                fmt(add(week, 6), {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
          </b>
          <button
            aria-label="Next period"
            onClick={() =>
              W(add(week, view === "Month" ? 28 : view === "Day" ? 1 : 7))
            }
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="calfilter">
          <select
            aria-label="Filter calendar"
            value={filter}
            onChange={(e) => F(e.target.value)}
          >
            <option value="All">All shifts</option>
            {["Eldercare", "Childcare", "open", "assigned", "completed"].map(
              (x) => (
                <option key={x}>{x}</option>
              ),
            )}
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            {recipients.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button onClick={() => W(monday(new Date()))}>Today</button>
        </div>
      </div>
      {view === "Week" ? (
        <div className="weekgrid">
          {Array.from({ length: 7 }, (_, i) => {
            const d = add(week, i),
              ss = current
                .filter(
                  (s) =>
                    matches(s) &&
                    new Date(s.starts).toDateString() === d.toDateString(),
                )
                .sort((a, b) => a.starts.localeCompare(b.starts));
            return (
              <div
                className="daycol"
                key={i}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const s = shifts.find(
                    (x) => x.id === e.dataTransfer.getData("text/plain"),
                  );
                  if (s) {
                    const dt = new Date(s.starts);
                    dt.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                    act("move-shift", { id: s.id, starts: dt.toISOString() });
                  }
                }}
              >
                <div
                  className={
                    "daylabel " +
                    (d.toDateString() === new Date().toDateString()
                      ? "today"
                      : "")
                  }
                >
                  <small>{fmt(d, { weekday: "short" })}</small>
                  <b>{d.getDate()}</b>
                </div>
                <div className="daybody">
                  {ss.map((s) => (
                    <button
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", s.id)
                      }
                      key={s.id}
                      className={
                        "event " +
                        (s.status === "open"
                          ? "unclaimed"
                          : s.category === "Childcare"
                            ? "child"
                            : "elder")
                      }
                      onClick={() => S(s)}
                    >
                      <small>{time(s.starts)}</small>
                      <strong>{s.title}</strong>
                      <span>{rec(s.recipient_id)}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : view === "Day" ? (
        <div>
          <label>
            Choose day
            <input
              type="date"
              value={day.toISOString().slice(0, 10)}
              onChange={(e) => G(new Date(e.target.value + "T12:00:00"))}
            />
          </label>
          {shifts
            .filter(
              (s) =>
                matches(s) &&
                new Date(s.starts).toDateString() === day.toDateString(),
            )
            .map(shiftButton)}
        </div>
      ) : (
        <div className="monthgrid">
          {Array.from(
            {
              length: new Date(
                week.getFullYear(),
                week.getMonth() + 1,
                0,
              ).getDate(),
            },
            (_, i) => {
              const d = new Date(week.getFullYear(), week.getMonth(), i + 1);
              return (
                <button
                  key={i}
                  onClick={() => {
                    G(d);
                    V("Day");
                  }}
                >
                  {i + 1}
                  <small>
                    {
                      shifts.filter(
                        (s) =>
                          new Date(s.starts).toDateString() ===
                          d.toDateString(),
                      ).length
                    }{" "}
                    shifts
                  </small>
                </button>
              );
            },
          )}
        </div>
      )}
      <div className="legend">
        <span>
          <i className="dot teal" /> Eldercare
        </span>
        <span>
          <i className="dot blue" /> Childcare
        </span>
        <span>
          <i className="dot amber" /> Unclaimed
        </span>
      </div>
    </section>
  );
  return (
    <div className="shell">
      <aside className={menu ? "sidebar show" : "sidebar"}>
        <div className="brand">
          <div className="brandmark">
            <HeartHandshake size={23} />
          </div>
          <div>
            <b>Default Person</b>
            <small>Family care workspace</small>
          </div>
          <button className="mobileclose" onClick={() => U(false)}>
            <X />
          </button>
        </div>
        <div className="circlebox">
          <div className="circleicon">
            <Users size={19} />
          </div>
          <div>
            <small>Current circle</small>
            <select
              aria-label="Switch circle"
              value={circle}
              onChange={(e) => run(() => load(e.target.value))}
            >
              {circles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <ChevronDown size={15} />
        </div>
        <nav>
          {nav.map(([n, Icon], i) => (
            <React.Fragment key={n}>
              {[0, 3, 10, 13].includes(i) && (
                <div className="navlabel">
                  {
                    (
                      {
                        0: "WORKSPACE",
                        3: "FAMILY",
                        10: "TOOLS",
                        13: "PREFERENCES",
                      } as Record<number, string>
                    )[i]
                  }
                </div>
              )}
              <button
                className={page === n ? "navactive" : ""}
                onClick={() => go(n)}
              >
                <Icon size={18} />
                {n}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <button className="profile" onClick={() => go("Settings")}>
          <span className="avatar">{initials(name(data.user))}</span>
          <span>
            <b>{name(data.user)}</b>
            <small>Circle member</small>
          </span>
        </button>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="hamb"
            onClick={() => U(true)}
            aria-label="Open navigation"
          >
            <Menu />
          </button>
          <span className="crumb">
            Workspace <ChevronRight size={14} /> <b>{page}</b>
          </span>
          <div className="topactions">
            <span className="demotag">
              {circles.find((c) => c.id === circle)?.demo
                ? "Demo circle"
                : "Private circle"}
            </span>
            <button aria-label="Toggle color theme" onClick={() => L(!light)}>
              {light ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              aria-label="Notifications"
              onClick={() => go("Notifications")}
            >
              <Bell size={18} />
            </button>
          </div>
        </header>
        <main className="content">
          {err && (
            <div className="error" role="alert">
              {err}
              <button onClick={() => E("")}>Dismiss</button>
            </div>
          )}
          {page === "Dashboard" ? (
            <>
              <div className="pagehead">
                <div>
                  <div className="eyebrow">
                    <i className="dot teal" /> WEEKLY OVERVIEW
                  </div>
                  <h1>Family dashboard</h1>
                  <p>A shared view of care, coverage and time to rest.</p>
                </div>
                <button
                  className="primary"
                  onClick={() => M("New responsibility")}
                >
                  <Plus size={18} /> Add responsibility
                </button>
              </div>
              <div className="metrics">
                {[
                  [
                    "Scheduled care",
                    hours(total),
                    CalendarClock,
                    previous.length
                      ? hours(previous.reduce((a, s) => a + s.minutes, 0)) +
                        " last week"
                      : "Assigned this week",
                  ],
                  [
                    "Coverage",
                    covered + "%",
                    Shield,
                    assigned.length + " of " + current.length + " shifts",
                  ],
                  [
                    "Unclaimed",
                    String(open.length),
                    CircleAlert,
                    "Shifts need coverage",
                  ],
                  [
                    "Overdue",
                    String(
                      open.filter((s) => Date.parse(s.starts) < Date.now())
                        .length,
                    ),
                    Clock3,
                    "Unclaimed past start",
                  ],
                  [
                    "Coverage gaps",
                    hours(open.reduce((a, s) => a + s.minutes, 0)),
                    CalendarClock,
                    "Unclaimed time",
                  ],
                  [
                    "Pending swaps",
                    String(
                      pending.filter((r: Row) => r.kind === "swap").length,
                    ),
                    ArrowLeftRight,
                    "Awaiting response",
                  ],
                ].map(([label, val, Icon, sub], i) => {
                  const I = Icon as typeof Bell;
                  return (
                    <div className="metric" key={String(label)}>
                      <div className="metriclabel">
                        {String(label)}
                        <span className={"metricicon m" + i}>
                          <I size={18} />
                        </span>
                      </div>
                      <strong>{String(val)}</strong>
                      <small>{String(sub)}</small>
                    </div>
                  );
                })}
              </div>
              {calendar}
              <div className="lower">
                <section className="panel">
                  <div className="panelhead">
                    <div>
                      <div className="eyebrow">CAPACITY AWARE</div>
                      <h2>Care distribution</h2>
                    </div>
                    <button onClick={() => go("Workload & capacity")}>
                      View report <ArrowUpRight size={15} />
                    </button>
                  </div>
                  <div className="bars">
                    {members.map((m, i) => {
                      const n = distribution(m),
                        cap = m.capacity;
                      return (
                        <div className="barrow" key={m.id}>
                          <span
                            className="avatar"
                            style={{
                              background: colors[i % 5] + "30",
                              color: colors[i % 5],
                            }}
                          >
                            {initials(m.name)}
                          </span>
                          <div className="barinfo">
                            <div>
                              <b>{m.name}</b>
                              <small>
                                {hours(n)} /{" "}
                                {cap == null ? "No capacity" : cap + " h"}
                              </small>
                            </div>
                            <div className="track">
                              <i
                                style={{
                                  width:
                                    Math.min(
                                      100,
                                      cap ? (n / (cap * 60)) * 100 : 0,
                                    ) + "%",
                                  background: colors[i % 5],
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="hint">
                    Scheduled hours against declared capacity. Contributions can
                    take many forms.
                  </p>
                </section>
                <section className="panel">
                  <div className="panelhead">
                    <div>
                      <div className="eyebrow">COORDINATION</div>
                      <h2>Needs attention</h2>
                    </div>
                    <CircleAlert size={20} />
                  </div>
                  {open.length ? (
                    open.map(shiftButton)
                  ) : (
                    <p className="hint">All shifts this week have coverage.</p>
                  )}
                  {pending.length > 0 && (
                    <button onClick={() => go("Swaps")}>
                      Review pending requests <ChevronRight size={16} />
                    </button>
                  )}
                </section>
              </div>
              <section className="panel">
                <div className="panelhead">
                  <h2>Upcoming commitments</h2>
                  <button onClick={() => go("Calendar")}>Full calendar</button>
                </div>
                {shifts
                  .filter(
                    (s) =>
                      s.starts >= new Date().toISOString() &&
                      s.status !== "cancelled",
                  )
                  .sort((a, b) => a.starts.localeCompare(b.starts))
                  .slice(0, 5)
                  .map(shiftButton)}
              </section>
            </>
          ) : page === "Calendar" ? (
            <>
              {head(page, "Explore shared commitments by date.")}
              <section className="panel full-calendar">
                <FullCalendar
                  plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                  initialView="timeGridWeek"
                  firstDay={1}
                  height="auto"
                  headerToolbar={{
                    left: "prev,next today",
                    center: "title",
                    right: "timeGridDay,timeGridWeek,dayGridMonth",
                  }}
                  events={shifts
                    .filter((s) => s.status !== "cancelled" && matches(s))
                    .map((s) => ({
                      id: s.id,
                      title: s.title,
                      start: s.starts,
                      end: new Date(
                        Date.parse(s.starts) + s.minutes * 60000,
                      ).toISOString(),
                      color:
                        s.status === "open"
                          ? "#956d35"
                          : s.category === "Childcare"
                            ? "#415a70"
                            : "#36594c",
                    }))}
                  eventClick={(info) => {
                    const s = shifts.find((x) => x.id === info.event.id);
                    if (s) S(s);
                  }}
                />
              </section>
            </>
          ) : (
            <>
              {head(
                page,
                (
                  {
                    Responsibilities: "Manage recurring care commitments.",
                    "Care recipients": "People and places in your care circle.",
                    "Family members": "Manage circle membership and capacity.",
                    "Workload & capacity":
                      "Review scheduled care against declared availability.",
                    Availability: "Record protected unavailable periods.",
                    Swaps:
                      "Coordinate replacement coverage before releasing a shift.",
                    "Respite planner":
                      "Plan protected time with replacement coverage.",
                    "Coverage gaps":
                      "Review shifts that still need a caregiver.",
                    "Outside help":
                      "Estimate external assistance using your own assumptions.",
                    Notifications: "Review coordination updates.",
                    Reports: "Export your circle’s coordination records.",
                    Settings: "Manage your circle and personal preferences.",
                  } as Record<string, string>
                )[page],
              )}
              <section className="panel">
                {page === "Responsibilities" && (
                  <>
                    <button
                      className="primary"
                      onClick={() => M("New responsibility")}
                    >
                      <Plus size={16} /> Add responsibility
                    </button>
                    {(data.templates || []).map((t: Row) => (
                      <div className="listrow" key={t.id}>
                        <Repeat2 size={18} />
                        <b>{t.title}</b>
                        <span>
                          {t.recurrence} · {hours(t.duration)}
                        </span>
                        {canCoordinate && (
                          <button
                            onClick={() => {
                              T(t);
                              M("Edit responsibility");
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {canCoordinate && (
                          <button
                            onClick={() =>
                              act("template-state", {
                                id: t.id,
                                active: !t.active,
                              })
                            }
                          >
                            {t.active ? "Pause" : "Resume"}
                          </button>
                        )}
                      </div>
                    ))}
                  </>
                )}
                {page === "Care recipients" && (
                  <>
                    <button
                      className="primary"
                      onClick={() => M("Add recipient")}
                    >
                      <Plus size={16} /> Add recipient
                    </button>
                    {recipients.map((r) => (
                      <div className="listrow" key={r.id}>
                        <HeartHandshake />
                        <b>{r.name}</b>
                        <span>
                          {r.category} · {r.location}
                        </span>
                      </div>
                    ))}
                  </>
                )}
                {page === "Family members" && (
                  <>
                    <button
                      className="primary"
                      onClick={() => M("Invite member")}
                    >
                      <Plus size={16} /> Invite member
                    </button>
                    {members.map((m) => (
                      <div className="listrow" key={m.id}>
                        <span className="avatar">{initials(m.name)}</span>
                        <b>{m.name}</b>
                        <span>
                          {m.role} · {m.capacity ?? "Unset"} h
                        </span>
                        {isOwner && m.id !== data.user && (
                          <>
                            <button
                              onClick={() => {
                                if (
                                  confirm(
                                    "Transfer circle ownership to " +
                                      m.name +
                                      "?",
                                  )
                                )
                                  act("transfer-owner", { id: m.id });
                              }}
                            >
                              Transfer ownership
                            </button>
                            <button
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove " + m.name + " from the circle?",
                                  )
                                )
                                  act("remove-member", { id: m.id });
                              }}
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                    {(data.invitations || []).map((i: Row) => (
                      <div className="listrow" key={i.id}>
                        <span>{i.email} · Pending invitation</span>
                        <button
                          onClick={() => act("revoke-invite", { id: i.id })}
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </>
                )}
                {page === "Workload & capacity" && (
                  <>
                    <div
                      aria-label="Scheduled hours by caregiver"
                      role="img"
                      style={{ height: 220 }}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={members.map((m) => ({
                            name: m.name,
                            hours: distribution(m) / 60,
                          }))}
                          layout="vertical"
                        >
                          <XAxis type="number" unit=" h" />
                          <YAxis type="category" dataKey="name" width={110} />
                          <Tooltip />
                          <Bar dataKey="hours" fill="#79b5a3" radius={4} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <button onClick={() => M("Record assistance")}>
                      Record assistance
                    </button>
                    {(data.ledger || []).map((r: Row) => (
                      <div className="listrow" key={r.id}>
                        {name(r.user_id)} · {r.date} · {r.category} ·{" "}
                        {hours(r.minutes)}
                      </div>
                    ))}
                    <button onClick={() => M("Set capacity")}>
                      Set my weekly capacity
                    </button>
                    <table>
                      <thead>
                        <tr>
                          <th>Caregiver</th>
                          <th>Scheduled</th>
                          <th>Completed</th>
                          <th>Capacity</th>
                        </tr>
                      </thead>
                      <tbody>
                        {members.map((m) => (
                          <tr key={m.id}>
                            <td>{m.name}</td>
                            <td>{hours(distribution(m))}</td>
                            <td>
                              {hours(
                                assigned
                                  .filter(
                                    (s) =>
                                      s.assignee === m.id &&
                                      s.status === "completed",
                                  )
                                  .reduce(
                                    (a, s) => a + (s.actual || s.minutes),
                                    0,
                                  ),
                              )}
                            </td>
                            <td>
                              {m.capacity == null
                                ? "Not set"
                                : m.capacity + " h"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
                {page === "Availability" && (
                  <>
                    <button onClick={() => M("Unavailable period")}>
                      Add unavailable period
                    </button>
                    {(data.availability || []).map((r: Row) => (
                      <div className="listrow" key={r.id}>
                        {name(r.user_id)} · {new Date(r.start).toLocaleString()}{" "}
                        – {new Date(r.end).toLocaleString()}
                      </div>
                    ))}
                  </>
                )}
                {(page === "Swaps" || page === "Respite planner") && (
                  <>
                    <button
                      className="primary"
                      onClick={() =>
                        M(page === "Swaps" ? "Request swap" : "Request respite")
                      }
                    >
                      New request
                    </button>
                    {(data.requests || [])
                      .filter(
                        (r: Row) =>
                          r.kind === (page === "Swaps" ? "swap" : "respite"),
                      )
                      .map((r: Row) => (
                        <div className="listrow" key={r.id}>
                          <b>{name(r.owner)}</b>
                          <span>{r.status}</span>
                          {r.kind === "respite" && r.start && (
                            <span>
                              {new Date(r.start).toLocaleString()} –{" "}
                              {new Date(r.end).toLocaleString()} ·{" "}
                              {
                                shifts.filter(
                                  (s) =>
                                    s.assignee === r.owner &&
                                    s.status === "assigned" &&
                                    Date.parse(s.starts) < Date.parse(r.end) &&
                                    Date.parse(s.starts) + s.minutes * 60000 >
                                      Date.parse(r.start),
                                ).length
                              }{" "}
                              shifts need replacement
                            </span>
                          )}
                          {r.kind === "swap" && (
                            <span>
                              {shifts.find((s) => s.id === r.shift_id)?.title} ·{" "}
                              {r.target ? name(r.target) : "Open to circle"}
                            </span>
                          )}
                          {r.status === "pending" &&
                            ["accept", "decline", "withdraw"].map((a) => (
                              <button
                                key={a}
                                onClick={() =>
                                  act("request-action", { id: r.id, action: a })
                                }
                              >
                                {a}
                              </button>
                            ))}
                        </div>
                      ))}
                  </>
                )}
                {page === "Coverage gaps" && open.map(shiftButton)}
                {page === "Outside help" && (
                  <>
                    <button
                      className="primary"
                      onClick={() => M("Plan outside help")}
                    >
                      Add planning estimate
                    </button>
                    {(data.plans || []).map((r: Row) => (
                      <div className="listrow" key={r.id}>
                        <b>{r.title}</b>
                        <span>
                          {r.hours} h × ${r.rate} = $
                          {(r.hours * r.rate).toFixed(2)} weekly
                        </span>
                      </div>
                    ))}
                  </>
                )}
                {page === "Notifications" && (
                  <>
                    <button onClick={() => act("read", {})}>
                      Mark all read
                    </button>
                    {(data.notifications || []).map((r: Row) => (
                      <div className="listrow" key={r.id}>
                        <button
                          onClick={() => {
                            const shift = shifts.find(
                              (s) => s.id === r.subject,
                            );
                            if (shift) S(shift);
                            else go("Respite planner");
                          }}
                        >
                          {r.message} · {r.read ? "Read" : "Unread"}
                        </button>
                      </div>
                    ))}
                  </>
                )}
                {page === "Reports" &&
                  (() => {
                    const start = Date.parse(reportStart + "T00:00:00Z"),
                      end = Date.parse(reportEnd + "T00:00:00Z") + 86400000;
                    const inRange = (s: string) =>
                      Date.parse(s) >= start && Date.parse(s) < end;
                    const selectedShifts = shifts.filter((s) =>
                      inRange(s.starts),
                    );
                    let headings: string[] = [];
                    let records: (string | number)[][] = [];
                    if (reportType === "Workload") {
                      headings = [
                        "Caregiver",
                        "Scheduled hours",
                        "Completed hours",
                        "Capacity",
                      ];
                      records = members.map((m) => [
                        m.name,
                        selectedShifts
                          .filter(
                            (s) =>
                              s.assignee === m.id &&
                              ["assigned", "completed"].includes(s.status),
                          )
                          .reduce((a, s) => a + s.minutes, 0) / 60,
                        selectedShifts
                          .filter(
                            (s) =>
                              s.assignee === m.id && s.status === "completed",
                          )
                          .reduce((a, s) => a + (s.actual || s.minutes), 0) /
                          60,
                        m.capacity ?? "Not set",
                      ]);
                    } else if (reportType === "Respite history") {
                      headings = ["Caregiver", "Start", "End", "Status"];
                      records = (data.requests || [])
                        .filter(
                          (r: Row) => r.kind === "respite" && inRange(r.start),
                        )
                        .map((r: Row) => [
                          name(r.owner),
                          r.start,
                          r.end,
                          r.status,
                        ]);
                    } else if (reportType === "Outside help") {
                      headings = [
                        "Plan",
                        "Weekly hours",
                        "Hourly cost",
                        "Weekly estimate",
                        "Monthly estimate",
                      ];
                      records = (data.plans || []).map((r: Row) => [
                        r.title,
                        r.hours,
                        r.rate,
                        r.hours * r.rate,
                        (r.hours * r.rate * 52) / 12,
                      ]);
                    } else {
                      headings = [
                        "Title",
                        "Recipient",
                        "Caregiver",
                        "Start",
                        "Minutes",
                        "Status",
                      ];
                      records = selectedShifts
                        .filter((s) =>
                          reportType === "Outstanding coverage"
                            ? s.status === "open"
                            : reportType === "Completed responsibilities"
                              ? s.status === "completed"
                              : s.status !== "cancelled",
                        )
                        .map((s) => [
                          s.title,
                          rec(s.recipient_id),
                          name(s.assignee),
                          s.starts,
                          s.minutes,
                          s.status,
                        ]);
                    }
                    return (
                      <>
                        <label>
                          Report
                          <select
                            value={reportType}
                            onChange={(e) => RT(e.target.value)}
                          >
                            {[
                              "Weekly rota",
                              "Workload",
                              "Outstanding coverage",
                              "Completed responsibilities",
                              "Respite history",
                              "Outside help",
                            ].map((t) => (
                              <option key={t}>{t}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          From
                          <input
                            type="date"
                            value={reportStart}
                            onChange={(e) => RS(e.target.value)}
                          />
                        </label>
                        <label>
                          Through
                          <input
                            type="date"
                            value={reportEnd}
                            onChange={(e) => RE(e.target.value)}
                          />
                        </label>
                        <button
                          onClick={() =>
                            downloadCsv(headings, records, reportType)
                          }
                        >
                          Export CSV
                        </button>
                        <button
                          onClick={() =>
                            exportRota(selectedShifts, name, rec, true)
                          }
                        >
                          Export calendar ICS
                        </button>
                        <button onClick={() => window.print()}>
                          Print report
                        </button>
                        <table>
                          <thead>
                            <tr>
                              {headings.map((h) => (
                                <th key={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {records.map((r, i) => (
                              <tr key={i}>
                                {r.map((v, j) => (
                                  <td key={j}>{v}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </>
                    );
                  })()}
                {page === "Settings" && (
                  <>
                    <button onClick={() => L(!light)}>
                      Switch to {light ? "dark" : "light"} mode
                    </button>{" "}
                    <button onClick={() => M("Create circle")}>
                      Create circle
                    </button>
                    <p>Circle · {circles.find((c) => c.id === circle)?.name}</p>
                    {isOwner && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          act("circle-settings", {
                            name: f.get("name"),
                            retention_days: Number(f.get("days")),
                          });
                        }}
                      >
                        <label>
                          Circle name
                          <input
                            name="name"
                            defaultValue={
                              circles.find((c) => c.id === circle)?.name
                            }
                            required
                          />
                        </label>
                        <label>
                          Notification and digest retention in days
                          <input
                            name="days"
                            type="number"
                            min="30"
                            max="3650"
                            defaultValue={
                              circles.find((c) => c.id === circle)
                                ?.retention_days || 365
                            }
                            required
                          />
                        </label>
                        <button>Save circle settings</button>
                      </form>
                    )}
                    {canCoordinate && (
                      <>
                        <h2>Escalation policy</h2>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            act("escalation-policy", {
                              category: String(f.get("category")),
                              paused: f.has("paused"),
                              contact_chain: String(f.get("chain") || "")
                                .split(",")
                                .map((x) => x.trim())
                                .filter(Boolean),
                              stages: [
                                {
                                  hours: Number(f.get("early")),
                                  audience: "caregivers",
                                },
                                {
                                  hours: Number(f.get("reminder")),
                                  audience: "caregivers",
                                },
                                {
                                  hours: Number(f.get("coord")),
                                  audience: "coordinators",
                                },
                                { hours: 0, audience: "unresolved" },
                              ],
                            });
                          }}
                        >
                          <label>
                            Category
                            <select name="category">
                              <option value="*">All categories</option>
                              <option>Eldercare</option>
                              <option>Childcare</option>
                              <option>Other</option>
                            </select>
                          </label>
                          <label>
                            First notice, hours before
                            <input
                              name="early"
                              type="number"
                              min="1"
                              defaultValue="48"
                              required
                            />
                          </label>
                          <label>
                            Reminder, hours before
                            <input
                              name="reminder"
                              type="number"
                              min="1"
                              defaultValue="24"
                              required
                            />
                          </label>
                          <label>
                            Coordinator notice, hours before
                            <input
                              name="coord"
                              type="number"
                              min="1"
                              defaultValue="12"
                              required
                            />
                          </label>
                          <label className="check">
                            <input name="paused" type="checkbox" /> Pause policy
                          </label>
                          <button>Save escalation policy</button>
                        </form>
                        {(data.escalation_policies || []).map((p: Row) => (
                          <p key={p.id}>
                            {p.category} · {p.paused ? "Paused" : p.stages}
                          </p>
                        ))}
                        {(data.escalation_events || []).map((v: Row) => (
                          <div className="listrow" key={v.id}>
                            {shifts.find((s) => s.id === v.shift_id)?.title} ·
                            Stage {v.stage + 1}{" "}
                            {v.acknowledged ? (
                              "Acknowledged"
                            ) : (
                              <button
                                onClick={() =>
                                  act("ack-escalation", { id: v.id })
                                }
                              >
                                Acknowledge
                              </button>
                            )}
                          </div>
                        ))}
                      </>
                    )}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        act("preferences", {
                          email_enabled: f.has("email"),
                          digest_enabled: f.has("digest"),
                          digest_day: Number(f.get("digest_day")),
                          digest_time: f.get("digest_time"),
                          zone: f.get("zone"),
                          quiet_start: f.get("quiet_start"),
                          quiet_end: f.get("quiet_end"),
                        });
                      }}
                    >
                      <label className="check">
                        <input
                          type="checkbox"
                          name="email"
                          defaultChecked={!!data.preferences?.email_enabled}
                        />{" "}
                        Email notifications
                      </label>
                      <label className="check">
                        <input
                          type="checkbox"
                          name="digest"
                          defaultChecked={!!data.preferences?.digest_enabled}
                        />{" "}
                        Weekly email digest
                      </label>
                      <label>
                        Digest day
                        <select
                          name="digest_day"
                          defaultValue={data.preferences?.digest_day || 1}
                        >
                          {[
                            "Monday",
                            "Tuesday",
                            "Wednesday",
                            "Thursday",
                            "Friday",
                            "Saturday",
                            "Sunday",
                          ].map((d, i) => (
                            <option key={d} value={i + 1}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Digest time
                        <input
                          name="digest_time"
                          type="time"
                          defaultValue={
                            data.preferences?.digest_time || "09:00"
                          }
                          required
                        />
                      </label>
                      <label>
                        Time zone
                        <input
                          name="zone"
                          defaultValue={
                            data.preferences?.zone ||
                            Intl.DateTimeFormat().resolvedOptions().timeZone
                          }
                          required
                        />
                      </label>
                      <label>
                        Quiet hours start
                        <input
                          name="quiet_start"
                          type="time"
                          defaultValue={
                            data.preferences?.quiet_start || "22:00"
                          }
                          required
                        />
                      </label>
                      <label>
                        Quiet hours end
                        <input
                          name="quiet_end"
                          type="time"
                          defaultValue={data.preferences?.quiet_end || "08:00"}
                          required
                        />
                      </label>
                      <button>Save preferences</button>
                    </form>
                    <button
                      onClick={() =>
                        run(async () => {
                          Z(await api("c/" + circle + "/digest-preview"));
                        })
                      }
                    >
                      Preview weekly digest
                    </button>
                    {digest && (
                      <div className="listrow">
                        <b>Week of {digest.week}</b>
                        <p>
                          {digest.assigned.length} assigned · {digest.unclaimed}{" "}
                          unclaimed · {digest.pendingSwaps} swaps ·{" "}
                          {digest.respiteRequests} respite requests
                        </p>
                        <p>
                          Previous completed hours ·{" "}
                          {hours(digest.previousCompletedMinutes)}
                        </p>
                        {digest.assigned.map((s: Row, i: number) => (
                          <p key={i}>
                            {s.title} · {new Date(s.starts).toLocaleString()}
                          </p>
                        ))}
                      </div>
                    )}
                    {(data.deliveries || []).map((d: Row) => (
                      <p key={d.id}>
                        Digest delivery · {d.status} · {d.attempts} attempts
                      </p>
                    ))}
                    <a href="/api/v1/account/export" download>
                      Export my account data
                    </a>
                    {isOwner && (
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              "Permanently delete this circle and its records?",
                            )
                          )
                            run(async () => {
                              await api("c/" + circle + "/delete-circle", {});
                              K("");
                              D(null);
                              await load("");
                            });
                        }}
                      >
                        Delete circle
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (confirm("Permanently delete your account?"))
                          run(async () => {
                            await api("account/delete", {});
                            sessionStorage.signedOut = "1";
                            K("");
                            D(null);
                            A(false);
                            P("Dashboard");
                          });
                      }}
                    >
                      Delete account
                    </button>
                    <button
                      onClick={() =>
                        run(async () => {
                          await api("auth/logout", {});
                          sessionStorage.signedOut = "1";
                          K("");
                          D(null);
                          A(false);
                          Q("");
                          P("Dashboard");
                        })
                      }
                    >
                      Sign out
                    </button>
                  </>
                )}
              </section>
            </>
          )}
        </main>
      </div>
      {selected && (
        <div className="overlay" onMouseDown={() => S(null)}>
          <aside
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Shift details"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button className="close" onClick={() => S(null)}>
              <X />
            </button>
            <div className="eyebrow">SHIFT DETAILS</div>
            <h2>{selected.title}</h2>
            <p className={"pill " + selected.status}>{selected.status}</p>
            <p>
              <CalendarDays size={18} />{" "}
              {new Date(selected.starts).toLocaleString()}
            </p>
            <p>
              <Timer size={18} /> {hours(selected.minutes)}
            </p>
            <p>
              <MapPin size={18} /> {selected.location || "No location"}
            </p>
            <p>
              <UserRound size={18} /> {rec(selected.recipient_id)} ·{" "}
              {name(selected.assignee)}
            </p>
            {selected.required_count > 1 && (
              <p>
                {
                  (data.shift_assignments || []).filter(
                    (a: Row) => a.shift_id === selected.id,
                  ).length
                }{" "}
                of {selected.required_count} caregivers covered
              </p>
            )}
            {selected.status === "open" && canCoordinate && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  act("shift-action", {
                    id: selected.id,
                    action: "assign",
                    user: f.get("user"),
                  });
                }}
              >
                <label>
                  Assign caregiver
                  <select name="user">
                    {members
                      .filter((m) => m.role !== "reader")
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </label>
                <button>Assign shift</button>
              </form>
            )}
            {selected.status === "open" && (
              <button
                className="primary"
                onClick={() =>
                  act("shift-action", { id: selected.id, action: "claim" })
                }
              >
                Claim shift
              </button>
            )}
            {canCoordinate &&
              ["open", "assigned"].includes(selected.status) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    act("move-shift", {
                      id: selected.id,
                      starts: new Date(String(f.get("starts"))).toISOString(),
                    });
                  }}
                >
                  <label>
                    Move occurrence
                    <input
                      name="starts"
                      type="datetime-local"
                      required
                      defaultValue={new Date(
                        Date.parse(selected.starts) -
                          new Date(selected.starts).getTimezoneOffset() * 60000,
                      )
                        .toISOString()
                        .slice(0, 16)}
                    />
                  </label>
                  <button>Save new time</button>
                </form>
              )}
            {selected.status === "assigned" && (
              <>
                <button
                  onClick={() =>
                    act("shift-action", { id: selected.id, action: "complete" })
                  }
                >
                  Confirm completion
                </button>
                <button
                  onClick={() =>
                    act("shift-action", { id: selected.id, action: "release" })
                  }
                >
                  Release shift
                </button>
              </>
            )}
            {err && <p role="alert">{err}</p>}
          </aside>
        </div>
      )}
      {modal && (
        <div className="overlay" onMouseDown={() => M("")}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={modal}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button className="close" onClick={() => M("")}>
              <X />
            </button>
            <h2>{modal}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                const iso = (v: unknown) => new Date(String(v)).toISOString();
                const mapping: Record<string, [string, unknown]> = {
                  "New responsibility": [
                    "templates",
                    {
                      title: f.title,
                      recipient_id: f.recipient,
                      start: iso(f.start),
                      minutes: Number(f.minutes),
                      required_count: Number(f.required_count),
                      interval: Number(f.interval),
                      recurrence: f.recurrence,
                      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    },
                  ],
                  "Edit responsibility": [
                    "edit-template",
                    {
                      id: editing?.id,
                      title: f.title,
                      minutes: Number(f.minutes),
                      recurrence: f.recurrence,
                      interval: Number(f.interval),
                    },
                  ],
                  "Add recipient": ["recipients", f],
                  "Invite member": ["invite", f],
                  "Set capacity": ["capacity", { hours: Number(f.hours) }],
                  "Record assistance": [
                    "ledger",
                    {
                      minutes: Number(f.minutes),
                      date: f.date,
                      category: f.category,
                    },
                  ],

                  "Unavailable period": [
                    "availability",
                    { start: iso(f.start), end: iso(f.end) },
                  ],
                  "Request respite": [
                    "requests",
                    { kind: "respite", start: iso(f.start), end: iso(f.end) },
                  ],
                  "Request swap": [
                    "requests",
                    {
                      kind: "swap",
                      shift_id: f.shift,
                      target: f.target || undefined,
                      alternative_shift_id: f.alternative || undefined,
                    },
                  ],
                  "Plan outside help": [
                    "plans",
                    {
                      title: f.title,
                      hours: Number(f.hours),
                      rate: Number(f.rate),
                    },
                  ],
                };
                if (modal === "Create circle") {
                  run(async () => {
                    const r = await api("circles", f);
                    await load(r.id);
                    M("");
                  });
                  return;
                }
                const [domain, body] = mapping[modal];
                if (modal === "Invite member") {
                  run(async () => {
                    const r = await api("c/" + circle + "/invite", body);
                    Q(r.link);
                    M("Invitation link");
                  });
                  return;
                }
                act(domain, body);
              }}
            >
              {[
                "New responsibility",
                "Edit responsibility",
                "Plan outside help",
              ].includes(modal) && (
                <label>
                  Title
                  <input
                    name="title"
                    defaultValue={
                      modal === "Edit responsibility" ? editing?.title : ""
                    }
                    required
                  />
                </label>
              )}
              {modal === "New responsibility" && (
                <>
                  <label>
                    Recipient
                    <select name="recipient">
                      {recipients.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Duration in minutes
                    <input
                      name="minutes"
                      type="number"
                      min="1"
                      max="1440"
                      defaultValue="60"
                      required
                    />
                  </label>
                  <label>
                    Caregivers required
                    <input
                      name="required_count"
                      type="number"
                      min="1"
                      max="10"
                      defaultValue="1"
                      required
                    />
                  </label>
                  <label>
                    Repeat interval
                    <input
                      name="interval"
                      type="number"
                      min="1"
                      max="52"
                      defaultValue="1"
                      required
                    />
                  </label>
                  <label>
                    Repeat
                    <select name="recurrence">
                      {["daily", "weekly", "monthly"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {modal === "Edit responsibility" && (
                <>
                  <label>
                    Duration in minutes
                    <input
                      name="minutes"
                      type="number"
                      min="1"
                      max="1440"
                      defaultValue={editing?.duration}
                      required
                    />
                  </label>
                  <label>
                    Repeat
                    <select
                      name="recurrence"
                      defaultValue={editing?.recurrence}
                    >
                      {["daily", "weekly", "monthly"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Repeat interval
                    <input
                      name="interval"
                      type="number"
                      min="1"
                      max="52"
                      defaultValue={editing?.repeat_interval || 1}
                      required
                    />
                  </label>
                </>
              )}
              {[
                "New responsibility",
                "Unavailable period",
                "Request respite",
              ].includes(modal) && (
                <label>
                  Start
                  <input name="start" type="datetime-local" required />
                </label>
              )}
              {["Unavailable period", "Request respite"].includes(modal) && (
                <label>
                  End
                  <input name="end" type="datetime-local" required />
                </label>
              )}
              {modal === "Record assistance" && (
                <>
                  <label>
                    Date
                    <input name="date" type="date" required />
                  </label>
                  <label>
                    Minutes
                    <input
                      name="minutes"
                      type="number"
                      min="1"
                      max="10080"
                      required
                    />
                  </label>
                  <label>
                    Category
                    <input
                      name="category"
                      defaultValue="Unscheduled assistance"
                      required
                    />
                  </label>
                </>
              )}
              {modal === "Unavailable period" && (
                <label className="check">
                  <input type="checkbox" name="shared" /> Share this unavailable
                  period with the circle
                </label>
              )}
              {modal === "Add recipient" && (
                <>
                  <label>
                    Display name
                    <input name="name" required />
                  </label>
                  <label>
                    Category
                    <select name="category">
                      <option>Eldercare</option>
                      <option>Childcare</option>
                    </select>
                  </label>
                  <label>
                    Location
                    <input name="location" />
                  </label>
                  <label>
                    Coordination notes
                    <input name="notes" />
                  </label>
                </>
              )}
              {modal === "Invite member" && (
                <>
                  <label>
                    Email
                    <input name="email" type="email" required />
                  </label>
                  <label>
                    Role
                    <select name="role">
                      <option>caregiver</option>
                      <option>coordinator</option>
                      <option>reader</option>
                    </select>
                  </label>
                </>
              )}
              {["Set capacity", "Plan outside help"].includes(modal) && (
                <label>
                  Weekly hours
                  <input
                    name="hours"
                    type="number"
                    min="0"
                    max="168"
                    step=".5"
                    required
                  />
                </label>
              )}
              {modal === "Plan outside help" && (
                <label>
                  Hourly cost
                  <input
                    name="rate"
                    type="number"
                    min="0"
                    step=".01"
                    required
                  />
                </label>
              )}
              {modal === "Request swap" && (
                <label>
                  Offer to
                  <select name="target">
                    <option value="">Entire circle</option>
                    {members
                      .filter((m) => m.id !== data.user && m.role !== "reader")
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {modal === "Request swap" && swapTarget && (
                <label>
                  Alternative shift
                  <select name="alternative">
                    <option value="">No alternative</option>
                    {shifts
                      .filter(
                        (s) =>
                          s.assignee === swapTarget &&
                          s.status === "assigned" &&
                          s.required_count === 1,
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} · {new Date(s.starts).toLocaleDateString()}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {modal === "Request swap" && (
                <label>
                  My shift
                  <select name="shift">
                    {shifts
                      .filter(
                        (s) =>
                          s.assignee === data.user && s.status === "assigned",
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} · {new Date(s.starts).toLocaleDateString()}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {modal === "Create circle" && (
                <label>
                  Circle name
                  <input name="name" required />
                </label>
              )}
              {modal === "Invitation link" ? (
                <>
                  <p>
                    Share this private, expiring link with the invited member.
                  </p>
                  <input readOnly value={link} />
                  <button type="button" onClick={() => M("")}>
                    Done
                  </button>
                </>
              ) : (
                <Button disabled={busy}>Save</Button>
              )}
              {err && <p role="alert">{err}</p>}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
function exportRota(
  shifts: Row[],
  name: (s: string) => string,
  rec: (s: string) => string,
  ics: boolean,
) {
  const escape = (v: string) => '"' + v.replaceAll('"', '""') + '"';
  const stamp = (s: string) =>
    new Date(s)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const text = ics
    ? "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Default Person//EN\r\n" +
      shifts
        .map(
          (s) =>
            "BEGIN:VEVENT\r\nUID:" +
            s.id +
            "\r\nDTSTAMP:" +
            stamp(s.starts) +
            "\r\nDTSTART:" +
            stamp(s.starts) +
            "\r\nDTEND:" +
            stamp(
              new Date(Date.parse(s.starts) + s.minutes * 60000).toISOString(),
            ) +
            "\r\nSUMMARY:" +
            String(s.title).replace(/[\r\n,;\\]/g, " ") +
            "\r\nEND:VEVENT",
        )
        .join("\r\n") +
      "\r\nEND:VCALENDAR"
    : [
        "Title,Recipient,Caregiver,Start,Minutes,Status",
        ...shifts.map((s) =>
          [
            s.title,
            rec(s.recipient_id),
            name(s.assignee),
            s.starts,
            String(s.minutes),
            s.status,
          ]
            .map((v) => escape(/^[=+@-]/.test(v) ? "'" + v : v))
            .join(","),
        ),
      ].join("\n");
  const a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob([text], { type: ics ? "text/calendar" : "text/csv" }),
    );
  a.href = url;
  a.download = "family-rota." + (ics ? "ics" : "csv");
  a.click();
  URL.revokeObjectURL(url);
}
createRoot(document.getElementById("root")!).render(<App />);

function downloadCsv(
  headings: string[],
  records: (string | number)[][],
  title: string,
) {
  const cell = (value: string | number) => {
    const s = String(value);
    return '"' + (/^[=+@-]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"';
  };
  const url = URL.createObjectURL(
    new Blob(
      [[headings, ...records].map((r) => r.map(cell).join(",")).join("\n")],
      { type: "text/csv" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = title.toLowerCase().replaceAll(" ", "-") + ".csv";
  a.click();
  URL.revokeObjectURL(url);
}
