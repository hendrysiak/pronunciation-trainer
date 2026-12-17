import { render } from "preact";
import { App } from "./App";
import "./styles.css";

render(<App apiUrl={import.meta.env.VITE_API_URL} />, document.getElementById("app")!);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    // The app still works without the service worker; it is only not installable.
  });
}
