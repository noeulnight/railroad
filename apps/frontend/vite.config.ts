import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "precompress-static-assets",
      apply: "build",
      writeBundle: {
        order: "post",
        handler(options, bundle) {
          if (!options.dir) return;
          for (const fileName of Object.keys(bundle)) {
            if (!/\.(js|css)$/.test(fileName)) continue;
            const filePath = path.resolve(options.dir, fileName);
            // Vite removes CSS markers after generateBundle hooks.
            const source = readFileSync(filePath);
            writeFileSync(`${filePath}.br`, brotliCompressSync(source, {
              params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
            }));
            writeFileSync(`${filePath}.gz`, gzipSync(source, { level: 6 }));
          }
        },
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    allowedHosts: true,
    proxy: {
      "/api/": {
        target: process.env.VITE_PROXY_API_TARGET ?? "http://localhost:3000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\//, ""),
      },
    },
  },
});
