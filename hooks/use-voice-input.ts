import { useEffect, useRef, useState } from "react";
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; abort(): void;
};
export function useVoiceInput(options: { language: "es" | "en"; onText: (text: string) => void; beforeListen: () => void }) {
  const recognition = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => () => {
    if (recognition.current) {
      recognition.current.onend = null;
      recognition.current.onerror = null;
      recognition.current.onresult = null;
      recognition.current.abort();
    }
  }, []);
  function toggle() {
    if (recognition.current) { recognition.current.abort(); recognition.current = null; setListening(false); return; }
    const browser = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    const es = options.language === "es";
    if (!Constructor) { setStatus(es ? "Este navegador no admite dictado. Puedes escribir tu pregunta." : "This browser does not support dictation. Please type your question."); return; }
    options.beforeListen();
    const instance = new Constructor();
    recognition.current = instance;
    instance.lang = es ? "es-MX" : "en-US";
    instance.continuous = false;
    instance.interimResults = false;
    instance.onresult = event => {
      const text = event.results[0]?.[0]?.transcript?.trim();
      if (text) options.onText(text);
    };
    instance.onerror = event => {
      setStatus(event.error === "not-allowed"
        ? (es ? "Permite el micrófono o escribe tu pregunta." : "Allow microphone access or type your question.")
        : (es ? "No pude escucharte. Intenta de nuevo o escribe." : "I could not hear you. Try again or type."));
      setListening(false);
    };
    instance.onend = () => {
      if (recognition.current === instance) recognition.current = null;
      setListening(false);
      setStatus(value => value === "Escuchando…" || value === "Listening…" ? "" : value);
    };
    try { instance.start(); setListening(true); setStatus(es ? "Escuchando…" : "Listening…"); }
    catch { recognition.current = null; setListening(false); setStatus(es ? "Micrófono no disponible." : "Microphone unavailable."); }
  }
  return { toggle, listening, status };
}
