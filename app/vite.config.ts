import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths, so the build works under the GitHub Pages project path.
  base: "./",
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
});
