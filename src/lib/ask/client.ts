import type { AskEvent, AskRequest } from "./types";

/** Sends a question to the server and passes on what comes back, line by line. Always ends with an answer or a failure, unless the visitor has stopped it. */
export async function askMap(request: AskRequest, { signal, onEvent }: { signal: AbortSignal; onEvent: (event: AskEvent) => void }): Promise<void> {
  let ended = false, turnedAway = false;
  try {
    const { ok, body } = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), signal });
    turnedAway = !ok;
    const reader = body!.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (rest + value).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line) as AskEvent;
        ended ||= event.type === "answer" || event.type === "failed";
        onEvent(event);
      }
    }
  } catch {
    // The connection is gone, or this was not our server. Told below.
  }
  if (!ended && !signal.aborted) onEvent({ type: "failed", why: turnedAway ? "broken" : "cut" });
}
