// Types `exports` from "cloudflare:workers" with this Worker's entry point.
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("../src/index");
  }
  interface Env {
    LIMITS: DurableObjectNamespace<import("../src/limits").DailyLimits>;
    CLAUDE_SPEND: DurableObjectNamespace<import("../src/claude-spend").ClaudeSpendCounter>;
  }
}
