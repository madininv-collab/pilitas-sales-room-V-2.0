import type { ConciergeEngine, NarrationSink } from "../contracts";
import type { PresentationDecision } from "../providers/decision-schema";

export function waitForVisualUpdate(signal?: AbortSignal, ms = 40): Promise<void> {
  return new Promise(resolve => {
    const finish = () => { clearTimeout(timer); signal?.removeEventListener("abort", finish); resolve(); };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener("abort", finish, { once: true });
    if (signal?.aborted) finish();
  });
}

export async function runPresentation(decision: PresentationDecision, engine: ConciergeEngine, narration: NarrationSink, signal: AbortSignal) {
  for (const step of decision.steps) {
    if (signal.aborted) return;
    for (const action of step.actions) {
      if (signal.aborted) return;
      const result = await engine.executeAction(action);
      if (signal.aborted) return;
      if (!result.ok) {
        const es = engine.getContext().project.language === "es";
        await narration.speak(es ? "No pude mostrar esa vista. Puedes elegir otra residencia o usar los controles de la sala." : "I could not show that view. Please choose another residence or use the room controls.", signal);
        return; // Never narrate a visual change that failed.
      }
      // React must commit each action before a dependent action reads the context.
      await waitForVisualUpdate(signal);
    }
    if (signal.aborted) return;
    const result = await narration.speak(step.narration, signal);
    if (result.aborted || !result.completed) return;
  }
}
