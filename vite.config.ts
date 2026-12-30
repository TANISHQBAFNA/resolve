/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import { createServer as createViteServer } from "vite";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

function sendGovernance(res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (body: string) => void }, view: unknown): void {
  const rejected =
    view !== null &&
    typeof view === "object" &&
    "status" in view &&
    (view as { status?: unknown }).status === 400;
  res.statusCode = rejected ? 400 : 200;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(view));
}

function sendGovernanceError(res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (body: string) => void }, error: unknown): void {
  res.statusCode = 500;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
}

type ReadOnlyApi = {
  governanceView?: () => unknown;
};

function isGovernanceApiPath(url?: string): boolean {
  return url?.split("?")[0] === "/api/governance";
}

function governanceApiPlugin(): Plugin {
  let previewLoader: Promise<ViteDevServer> | undefined;
  return {
    name: "resolve-governance-api",
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        if (!isGovernanceApiPath(req.url)) {
          next();
          return;
        }
        void (async () => {
          try {
            const governance = (await server.ssrLoadModule("/src/server/governance.ts")) as ReadOnlyApi;
            sendGovernance(res, governance.governanceView?.());
          } catch (error) {
            sendGovernanceError(res, error);
          }
        })();
      });
    },
    configurePreviewServer(server: PreviewServer) {
      const loadModule = async (specifier: string): Promise<ReadOnlyApi> => {
        previewLoader ??= createViteServer({
          configFile: false,
          root: fileURLToPath(new URL(".", import.meta.url)),
          appType: "custom",
          server: { middlewareMode: true, hmr: false, ws: false },
          resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
        });
        const vite = await previewLoader;
        return vite.ssrLoadModule(specifier) as Promise<ReadOnlyApi>;
      };
      server.middlewares.use((req, res, next) => {
        if (!isGovernanceApiPath(req.url)) {
          next();
          return;
        }
        void loadModule("/src/server/governance.ts")
          .then((mod) => sendGovernance(res, mod.governanceView?.()))
          .catch((error) => sendGovernanceError(res, error));
      });
    },
    closePreviewServer() {
      const pending = previewLoader;
      previewLoader = undefined;
      return pending?.then((vite) => vite.close());
    },
  };
}

export default defineConfig({
  plugins: [react(), governanceApiPlugin()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    proxy: {
      "/api/figma": {
        target: "https://api.figma.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/figma/, ""),
      },
    },
  },
  preview: {
    proxy: {
      "/api/figma": {
        target: "https://api.figma.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/figma/, ""),
      },
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "addons/**/*.test.ts"],
    setupFiles: ["tests/noAmbientStore.ts"],
  },
});
