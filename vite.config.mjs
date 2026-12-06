import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

function resolveNativeBinaries() {
  const fromRoot = (rel) => fileURLToPath(new URL(rel, import.meta.url));
  const androidCandidates = [
    fromRoot("./public/downloads/TYMVERA-Android.apk"),
    fromRoot("./android-twa/app/build/outputs/apk/release/app-release.apk"),
  ];
  const windowsCandidates = [
    fromRoot("./windows-app/dist/TYMVERA-Windows-3.4.2-x64.exe"),
    fromRoot("./windows-app/dist/TYMVERA-Windows-3.4.1-x64.exe"),
    fromRoot("./windows-app/dist/TYMVERA-Windows-3.3.0-x64.exe"),
    fromRoot("./public/downloads/TYMVERA-Windows.exe"),
  ];
  return {
    "downloads/TYMVERA-Android.bin": androidCandidates.find((p) => existsSync(p)) || null,
    "downloads/TYMVERA-Windows.bin": windowsCandidates.find((p) => existsSync(p)) || null,
  };
}

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [
    react(),
    {
      name: "planner-public-assets",
      generateBundle() {
        const root = fileURLToPath(new URL("./public/", import.meta.url));
        const emit = (directory, prefix = "") => {
          for (const entry of readdirSync(directory, { withFileTypes: true })) {
            if (["downloads", "vendor", "index.html"].includes(entry.name))
              continue;
            const fileName = `${prefix}${entry.name}`;
            const filePath = path.join(directory, entry.name);
            if (entry.isDirectory()) emit(filePath, `${fileName}/`);
            else
              this.emitFile({
                type: "asset",
                fileName,
                source: readFileSync(filePath),
              });
          }
        };
        emit(root);
        for (const [fileName, sourcePath] of Object.entries(resolveNativeBinaries())) {
          if (sourcePath) {
            this.emitFile({
              type: "asset",
              fileName,
              source: readFileSync(sourcePath),
            });
          }
        }
      },
      configureServer(server) {
        // Static PWA files stay available in development; production emits only
        // current assets, excluding obsolete installers and runtime CSS tools.
        server.middlewares.use((req, res, next) => {
          const pathname = (req.url || "").split("?")[0];
          const binaries = resolveNativeBinaries();
          const binaryKey = pathname.replace(/^\//, "");
          if (binaries[binaryKey]) {
            res.setHeader("Content-Type", "application/octet-stream");
            res.end(readFileSync(binaries[binaryKey]));
            return;
          }
          if (
            !/^\/(?:[\w.-]+\.(?:png|ico|json|txt|xml)|sw\.js)$/.test(pathname)
          )
            return next();
          try {
            const contents = readFileSync(
              fileURLToPath(new URL(`./public${pathname}`, import.meta.url)),
            );
            res.setHeader(
              "Content-Type",
              pathname.endsWith(".js")
                ? "application/javascript"
                : pathname.endsWith(".json")
                  ? "application/json"
                  : pathname.endsWith(".png")
                    ? "image/png"
                    : "text/plain",
            );
            res.end(contents);
          } catch {
            next();
          }
        });
      },
    },
  ],
  server: {
    port: 3000,
    open: false,
  },
  build: {
    outDir: "dist",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/"))
            return "vendor-react";
        },
      },
    },
  },
});
