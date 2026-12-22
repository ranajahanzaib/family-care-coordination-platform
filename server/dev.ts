import { getRequestListener } from "@hono/node-server";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import worker from "./index";
import { database } from "./sqlite";
mkdirSync(".local", { recursive: true });
const DB = database(".local/dev.sqlite");
const listener = getRequestListener((req) =>
  worker.fetch(req, { DB, MODE: "demo" } as any, {} as any),
);
createServer(listener).listen(43179, "127.0.0.1", () => {
  console.log("Local API on 43179");
  process.send?.("ready");
});
const tick = () =>
  worker
    .scheduled({} as ScheduledController, { DB, MODE: "demo" } as any)
    .catch(() => console.error("Scheduled processing failed"));
void tick();
setInterval(tick, 15 * 60 * 1000).unref();
