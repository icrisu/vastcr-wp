import { defineConfig, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

/**
 * Two builds into assets/build (selected with VX_TARGET):
 *  - studio: classic IIFE script using WordPress's own React (handles react, react-dom,
 *    react-jsx-runtime) — React is never bundled (WordPress.org requirement).
 *  - player: ES module (script module) with lazily loaded feature chunks. No React.
 */
export default defineConfig(({ mode }): UserConfig => {
  const target = process.env.VX_TARGET === "player" ? "player" : "studio";
  const alias = [{ find: /^@vastcr\/engine\/(.*)$/, replacement: path.resolve(__dirname, "packages/engine/src/$1/index.ts") }];
  const common = {
    resolve: { alias },
    define: { "process.env.NODE_ENV": JSON.stringify(mode === "development" ? "development" : "production") },
    base: "./",
  };
  if (target === "player") {
    return {
      ...common,
      build: {
        outDir: "assets/build",
        emptyOutDir: false,
        target: "es2020",
        minify: mode !== "development",
        modulePreload: false,
        rollupOptions: {
          input: { player: path.resolve(__dirname, "src/player/index.ts") },
          output: { format: "es", entryFileNames: "[name].js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "[name][extname]" },
        },
      },
    };
  }
  return {
    ...common,
    plugins: [react({ jsxRuntime: "automatic" })],
    build: {
      outDir: "assets/build",
      emptyOutDir: true,
      // One stylesheet for the Studio (emitted as studio.css, enqueued by PHP).
      cssCodeSplit: false,
      target: "es2020",
      minify: mode !== "development",
      rollupOptions: {
        input: { studio: path.resolve(__dirname, "src/studio/main.tsx") },
        external: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"],
        output: {
          format: "iife",
          entryFileNames: "[name].js",
          assetFileNames: (info) => (info.names?.[0]?.endsWith(".css") ? "studio.css" : "media/[name]-[hash][extname]"),
          globals: { react: "React", "react-dom": "ReactDOM", "react-dom/client": "ReactDOM", "react/jsx-runtime": "ReactJSXRuntime" },
        },
      },
    },
  };
});
