import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Blank the secrets even if a local .dev.vars exists, so tests never see real values.
      miniflare: { bindings: { ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", OWNER_EMAIL: "", AZURE_SPEECH_KEY: "", GITHUB_TOKEN: "" } },
    }),
  ],
});
