import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Puts the stylesheet inside the page, so the first paint needs one file only.
const inlineStyles: Plugin = {
  name: "inline-styles",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (html, { bundle }) =>
      html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+\.css)"[^>]*>/g, (link, file: string) => {
        const css = bundle?.[file];
        if (css?.type !== "asset") return link;
        return `<style>${String(css.source).replace(/url\((["']?)\.\//g, "url($1./assets/")}</style>`;
      }),
  },
};

export default defineConfig({
  base: "./", // so the page works in a GitHub Pages subfolder
  plugins: [inlineStyles],
  build: {
    target: "es2022", chunkSizeWarningLimit: 700,
    rolldownOptions: { input: ["index.html", "new-york.html"] }, // any building on Earth, and New York's own records
  },
  test: { include: ["tests/**/*.test.ts"] },
});
