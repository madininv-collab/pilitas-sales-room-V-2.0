import type { NarrationSink } from "../contracts";
import { waitForVisualUpdate } from "../director/run-presentation";

export function createBrowserNarrator(options: {
  append: (text: string) => void;
  enabled: () => boolean;
  language: () => "es" | "en";
}): NarrationSink {
  let cancelActive: (() => void) | undefined;
  const stop = () => {
    cancelActive?.();
    cancelActive = undefined;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };
  return {
    stop,
    async speak(text, signal) {
      if (signal?.aborted) return { completed: false, aborted: true };
      stop();
      options.append(text);
      if (!options.enabled() || typeof window === "undefined" || !("speechSynthesis" in window)) {
        await waitForVisualUpdate(signal, Math.min(7000, Math.max(2000, text.split(/\s+/).length * 220)));
        return { completed: !signal?.aborted, aborted: !!signal?.aborted };
      }
      return new Promise(resolve => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = options.language() === "es" ? "es-MX" : "en-US";
        let done = false;
        const finish = (completed: boolean, aborted: boolean) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
          utterance.onend = null;
          utterance.onerror = null;
          cancelActive = undefined;
          resolve({ completed, aborted });
        };
        const abort = () => { finish(false, true); window.speechSynthesis.cancel(); };
        cancelActive = abort;
        signal?.addEventListener("abort", abort, { once: true });
        utterance.onend = () => finish(true, false);
        utterance.onerror = () => finish(false, false);
        const timer = setTimeout(() => { finish(false, false); window.speechSynthesis.cancel(); }, Math.max(8000, text.split(/\s+/).length * 700 + 5000));
        if (signal?.aborted) { abort(); return; }
        try { window.speechSynthesis.speak(utterance); }
        catch { finish(false, false); }
      });
    },
  };
}
