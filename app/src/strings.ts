// Every interface string lives here (English). Claude's own output is Polish and is not here.
export const strings = {
  appName: "Pronunciation Trainer",
  appShortName: "Trainer",
  loading: "Checking your session…",
  signedInAs: (email: string) => `Signed in as ${email}`,
  learnerId: (id: string) => `Learner: ${id}`,
  signedOutTitle: "You are not signed in",
  signedOutBody: "Sign in with Cloudflare Access to use the trainer.",
  signIn: "Sign in",
  unreachableTitle: "Cannot reach the server",
  unreachableBody:
    "The trainer's server did not answer. You may be offline, or your sign-in may have expired.",
  offlineTitle: "You are offline",
  offlineBody: "Recording and scoring need a network connection.",
  errorTitle: "Something went wrong",
  errorBody: (status: number) => `The server answered with an error (${status}).`,
  retry: "Try again",
  notConfigured: "The app was built without VITE_API_URL, so it does not know its server.",
} as const;
