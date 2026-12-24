import { Mic, Square } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

type RecognitionWindow = {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function useDictation(append: (text: string) => void, live: boolean) {
  const recognition = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [notice, setNotice] = useState("");
  const browser = window as unknown as RecognitionWindow;
  const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;

  function cancel() {
    const current = recognition.current;
    recognition.current = null;
    current?.abort();
    setListening(false);
    setInterim("");
  }

  useEffect(() => {
    if (!live) cancel();
    return () => {
      const current = recognition.current;
      recognition.current = null;
      current?.abort();
    };
  }, [live]);

  function toggle() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    if (!SpeechRecognition) return;
    const session = new SpeechRecognition();
    recognition.current = session;
    session.lang = navigator.language || "en-US";
    session.continuous = true;
    session.interimResults = true;
    session.onresult = ({ resultIndex, results }) => {
      if (recognition.current !== session) return;
      const final: string[] = [];
      const partial: string[] = [];
      for (let i = resultIndex; i < results.length; i++) {
        const result = results[i];
        (result.isFinal ? final : partial).push(result[0].transcript.trim());
      }
      if (final.length) append(final.join(" "));
      setInterim(partial.join(" "));
    };
    session.onerror = ({ error }) => {
      if (recognition.current !== session) return;
      setNotice(
        error === "not-allowed" || error === "service-not-allowed"
          ? "Allow microphone access to dictate."
          : error === "no-speech"
            ? "No speech detected. Try again."
            : "The browser’s speech service is unavailable.",
      );
    };
    session.onend = () => {
      if (recognition.current !== session) return;
      recognition.current = null;
      setListening(false);
      setInterim("");
    };
    setNotice("");
    try {
      session.start();
      setListening(true);
    } catch {
      cancel();
      setNotice("Could not start dictation.");
    }
  }

  const label = listening ? "Stop dictation" : "Start dictation";
  return {
    cancel,
    status: notice || (listening ? interim || "Listening…" : ""),
    button: (
      <button
        type="button"
        className="dictate"
        aria-label={label}
        aria-pressed={listening}
        disabled={!live || !SpeechRecognition}
        title={SpeechRecognition ? label + " · uses browser speech recognition" : "Dictation is unavailable in this browser"}
        onClick={toggle}
      >
        {listening ? <Square /> : <Mic />}
      </button>
    ),
  };
}
