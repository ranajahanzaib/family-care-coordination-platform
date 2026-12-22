import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "default-person",
    compatibilityDate: "2026-12-17",
    entrypoint: "server/index.ts",
    assets: {
      notFoundHandling: "single-page-application",
    },
    triggers: [
      triggers.scheduled({
        schedule: "*/15 * * * *",
      }),
    ],
    env: {
      MODE: bindings.text("production"),
      DB: bindings.d1({
        name: "default-person",
        id: "00000000-0000-0000-0000-000000000001",
      }),
    },
  },
});
