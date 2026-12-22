import { spawn } from "node:child_process";
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exit(code);
}
function watch(child) {
  children.push(child);
  child.on("exit", (code) => stop(code || 0));
  child.on("error", () => stop(1));
  return child;
}
const api = watch(
  spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "server/dev.ts"], {
    stdio: ["inherit", "inherit", "inherit", "ipc"],
  }),
);
api.on("message", (message) => {
  if (message === "ready")
    watch(
      spawn(
        process.execPath,
        [
          "node_modules/vite/bin/vite.js",
          "--host",
          "localhost",
          "--port",
          "3000",
        ],
        { stdio: "inherit" },
      ),
    );
});
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
