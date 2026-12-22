import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig(({ command }) => ({
  plugins: [
    tailwindcss(),
    react(),
    ...(command === "build" ? [cloudflare()] : []),
  ],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:43179",
        configure(proxy) {
          proxy.on("proxyReq", (request, incoming) => {
            request.setHeader("x-dp-origin", "http://" + incoming.headers.host);
          });
        },
      },
    },
  },
}));
