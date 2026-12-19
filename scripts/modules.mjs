// Loads the page's own TypeScript, so the scripts and the page always ask for the same columns.
import { createServer } from "vite";

export async function withModules(run) {
  const vite = await createServer({
    configFile: false, logLevel: "error", appType: "custom",
    server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true },
  });
  try {
    return await run((path) => vite.ssrLoadModule(path));
  } finally {
    await vite.close();
  }
}
