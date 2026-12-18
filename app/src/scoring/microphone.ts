export type MicPermission = "granted" | "denied" | "prompt";

const ASKED_KEY = "micGranted";

/**
 * Whether the browser will need to ask. Where the Permissions API cannot tell,
 * a past grant in this app counts as granted, so the explanation shows once.
 */
export async function micPermission(): Promise<MicPermission> {
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    if (status.state === "granted" || status.state === "denied") return status.state;
    return "prompt";
  } catch {
    return remembered() ? "granted" : "prompt";
  }
}

export type MicResult = { ok: true; stream: MediaStream } | { ok: false; reason: "mic-denied" | "mic-unavailable" };

/** Opens the microphone (the browser asks the first time). Stop the stream's tracks when done. */
export async function openMicrophone(): Promise<MicResult> {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: "mic-unavailable" };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    // NotAllowedError: the user or a policy said no. SecurityError: not allowed on this page.
    if (name === "NotAllowedError" || name === "SecurityError") {
      remember(false);
      return { ok: false, reason: "mic-denied" };
    }
    return { ok: false, reason: "mic-unavailable" };
  }
  remember(true);
  return { ok: true, stream };
}

// Storage can be blocked; the explanation then shows again, nothing else breaks.
function remembered(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) === "yes";
  } catch {
    return false;
  }
}

function remember(granted: boolean): void {
  try {
    if (granted) localStorage.setItem(ASKED_KEY, "yes");
    else localStorage.removeItem(ASKED_KEY);
  } catch {
    // Not remembered.
  }
}

export function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}
