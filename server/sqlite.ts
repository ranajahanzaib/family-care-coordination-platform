import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
class Statement {
  constructor(
    public query: string,
    public args: any[] = [],
  ) {}
  bind(...args: any[]) {
    return Object.assign(new Statement(this.query, args), { sql: this.sql });
  }
  async all() {
    return { results: this.sql.prepare(this.query).all(...this.args) };
  }
  async raw() {
    const statement = this.sql.prepare(this.query);
    return statement.all(...this.args).map((row) => Object.values(row));
  }
  async first() {
    return this.sql.prepare(this.query).get(...this.args) ?? null;
  }
  async run() {
    const result = this.sql.prepare(this.query).run(...this.args);
    return { meta: { changes: Number(result.changes) } };
  }
  sql!: DatabaseSync;
}
export function database(path: string) {
  const sql = new DatabaseSync(path);
  sql.exec("PRAGMA foreign_keys=ON");
  sql.exec(
    "CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)",
  );
  if (sql.prepare("SELECT name FROM sqlite_master WHERE name='users'").get())
    sql.exec("INSERT OR IGNORE INTO local_migrations VALUES('0001.sql')");
  for (const file of readdirSync("migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    if (sql.prepare("SELECT name FROM local_migrations WHERE name=?").get(file))
      continue;
    sql.exec("BEGIN");
    try {
      sql.exec(readFileSync("migrations/" + file, "utf8"));
      sql.prepare("INSERT INTO local_migrations VALUES(?)").run(file);
      sql.exec("COMMIT");
    } catch (e) {
      sql.exec("ROLLBACK");
      throw e;
    }
  }
  return {
    sql,
    prepare: (s: string) => Object.assign(new Statement(s), { sql }),
    async batch(stmts: Statement[]) {
      sql.exec("BEGIN IMMEDIATE");
      try {
        const r = [];
        for (const s of stmts) r.push(await s.run());
        sql.exec("COMMIT");
        return r;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
