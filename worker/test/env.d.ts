// Types `exports` from "cloudflare:workers" with this Worker's entry point.
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("../src/index");
  }
}
