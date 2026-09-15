import { useState } from "react";

export function ConciergeOverlayControls(props: {
  language: "es" | "en"; text: string; busy: boolean;
  onStop: () => void; onAsk: (text: string) => Promise<void>;
  voiceEnabled: boolean; onToggleVoice: () => void; onMicrophone: () => void;
  listening: boolean; microphoneStatus: string;
}) {
  const [question, setQuestion] = useState("");
  const es = props.language === "es";
  return <aside className="concierge-overlay-controls" aria-label={es ? "Concierge de la vista" : "View concierge"}>
    <details>
      <summary>{es ? "Concierge · preguntar y escuchar" : "Concierge · ask and listen"}{props.busy ? " …" : ""}</summary>
      <p aria-live="polite">{props.text}</p>
      <div className="concierge-prompts">
        <button type="button" aria-pressed={props.voiceEnabled} onClick={props.onToggleVoice}>{props.voiceEnabled ? (es ? "Silenciar" : "Mute") : (es ? "Activar voz" : "Enable voice")}</button>
        <button type="button" onClick={props.onMicrophone}>{props.listening ? (es ? "Dejar de escuchar" : "Stop listening") : (es ? "Hablar" : "Speak")}</button>
      </div>
      <small role="status">{props.microphoneStatus}</small>
      <form onSubmit={event => { event.preventDefault(); if (question.trim()) { void props.onAsk(question); setQuestion(""); } }}>
        <input value={question} maxLength={1000} onChange={event => setQuestion(event.target.value)} placeholder={es ? "Pregunta sobre esta vista" : "Ask about this view"} aria-label={es ? "Pregunta sobre esta vista" : "Ask about this view"} />
        <button type="submit">{es ? "Enviar" : "Send"}</button>
      </form>
    </details>
    <button type="button" onClick={props.onStop}>{es ? "Detener concierge" : "Stop concierge"}</button>
  </aside>;
}
