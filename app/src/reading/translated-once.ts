import type { ApiResult } from "../api";

/** Asks for each request once while the app is open; one that failed is asked again. */
export function translatedOnce<Request, Answer>(ask: (apiUrl: string, request: Request) => Promise<ApiResult<Answer>>) {
  const answers = new Map<string, Promise<ApiResult<Answer>>>();
  return (apiUrl: string, request: Request): Promise<ApiResult<Answer>> => {
    const key = JSON.stringify(request);
    let answer = answers.get(key);
    if (!answer) {
      answer = ask(apiUrl, request);
      answers.set(key, answer);
      void answer.then((r) => r.kind !== "ok" && answers.delete(key));
    }
    return answer;
  };
}
