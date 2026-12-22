export type Stage = {
  hours: number;
  audience: "caregivers" | "coordinators" | "unresolved";
};
export const defaultStages: Stage[] = [
  { hours: 48, audience: "caregivers" },
  { hours: 24, audience: "caregivers" },
  { hours: 12, audience: "coordinators" },
  { hours: 0, audience: "unresolved" },
];
export function dueStages(
  stages: Stage[],
  starts: string,
  at: number,
): number[] {
  const remaining = (Date.parse(starts) - at) / 3600000;
  if (!Number.isFinite(remaining)) return [];
  return stages.flatMap((s, i) => (remaining <= s.hours ? [i] : []));
}
export async function runEscalations(db: D1Database, at = Date.now()) {
  const open = (
    await db
      .prepare(
        "SELECT * FROM shifts WHERE status='open' AND julianday(starts)>=julianday(?)-7",
      )
      .bind(new Date(at).toISOString())
      .all()
  ).results as Record<string, any>[];
  for (const shift of open) {
    const policy = await db
      .prepare(
        "SELECT * FROM escalation_policies WHERE circle_id=? AND category IN (?, '*') ORDER BY CASE WHEN category=? THEN 0 ELSE 1 END LIMIT 1",
      )
      .bind(shift.circle_id, shift.category, shift.category)
      .first<{ stages: string; paused: number; contact_chain: string }>();
    if (policy?.paused) continue;
    const stages: Stage[] = policy ? JSON.parse(policy.stages) : defaultStages;
    for (const stage of dueStages(stages, shift.starts, at)) {
      const spec = stages[stage],
        eid = crypto.randomUUID();
      const inserted = await db
        .prepare(
          "INSERT OR IGNORE INTO escalation_events(id,circle_id,shift_id,stage,created) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM shifts WHERE id=? AND status='open')",
        )
        .bind(
          eid,
          shift.circle_id,
          shift.id,
          stage,
          new Date(at).toISOString(),
          shift.id,
        )
        .run();
      if (!inserted.meta.changes) continue;
      const members = (
        await db
          .prepare(
            "SELECT user_id,role FROM members WHERE circle_id=? AND role<>'reader'",
          )
          .bind(shift.circle_id)
          .all()
      ).results as Record<string, any>[];
      const end = new Date(
        Date.parse(shift.starts) + shift.minutes * 60000,
      ).toISOString();
      const chain: string[] = policy?.contact_chain
        ? JSON.parse(policy.contact_chain)
        : [];
      const ordered = chain.length
        ? (chain
            .map((id) => members.find((m) => m.user_id === id))
            .filter(Boolean) as Record<string, any>[])
        : members;
      let contacted = 0;
      for (const m of ordered) {
        if (
          spec.audience !== "caregivers" &&
          !["owner", "coordinator"].includes(m.role)
        )
          continue;
        const unavailable = await db
          .prepare(
            "SELECT id FROM availability WHERE circle_id=? AND user_id=? AND julianday(start)<julianday(?) AND julianday(end)>julianday(?) UNION ALL SELECT id FROM shifts WHERE circle_id=? AND assignee=? AND status='assigned' AND julianday(starts)<julianday(?) AND julianday(starts)+minutes/1440.0>julianday(?) LIMIT 1",
          )
          .bind(
            shift.circle_id,
            m.user_id,
            end,
            shift.starts,
            shift.circle_id,
            m.user_id,
            end,
            shift.starts,
          )
          .first();
        if (spec.audience === "caregivers" && unavailable) continue;
        if (chain.length && spec.audience === "caregivers") {
          const position = contacted++;
          if (position !== Math.min(stage, chain.length - 1)) continue;
        }
        await db
          .prepare(
            "INSERT OR IGNORE INTO notifications(id,circle_id,user_id,message,subject,dedupe) VALUES(?,?,?,?,?,?)",
          )
          .bind(
            crypto.randomUUID(),
            shift.circle_id,
            m.user_id,
            (spec.audience === "unresolved"
              ? "Unresolved coverage: "
              : "Coverage needed: ") + shift.title,
            shift.id,
            eid + ":" + m.user_id,
          )
          .run();
      }
    }
  }
}
