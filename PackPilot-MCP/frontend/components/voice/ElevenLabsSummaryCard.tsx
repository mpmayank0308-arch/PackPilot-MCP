"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square, Volume2 } from "lucide-react";
import { getErrorMessage } from "../../lib/utils";

export interface VoiceSummaryPayload {
  script: string;
  provider: string;
  configured?: boolean;
  audio_base64?: string | null;
  content_type?: string | null;
  fallback_reason?: string | null;
}

export default function ElevenLabsSummaryCard({
  eyebrow = "ELEVENLABS VOICE",
  title,
  subtitle,
  buttonLabel = "Summarize & speak",
  disabled = false,
  onGenerate,
}: {
  eyebrow?: string;
  title: string;
  subtitle: string;
  buttonLabel?: string;
  disabled?: boolean;
  onGenerate: () => Promise<VoiceSummaryPayload>;
}) {
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [script, setScript] = useState("");
  const [providerLabel, setProviderLabel] = useState("ElevenLabs TTS");
  const [statusNote, setStatusNote] = useState("");
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  useEffect(() => () => stopPlayback(), []);

  async function handleSpeak() {
    if (speaking) {
      stopPlayback();
      return;
    }
    setLoading(true);
    setError("");
    setStatusNote("");
    try {
      const payload = await onGenerate();
      setScript(payload.script);

      if (payload.audio_base64) {
        const mime = payload.content_type || "audio/mpeg";
        const audio = new Audio(`data:${mime};base64,${payload.audio_base64}`);
        audioRef.current = audio;
        setProviderLabel("ElevenLabs");
        audio.onended = () => {
          setSpeaking(false);
          audioRef.current = null;
        };
        audio.onerror = () => {
          setSpeaking(false);
          audioRef.current = null;
          setError("Audio playback failed.");
        };
        setSpeaking(true);
        await audio.play();
      } else {
        setProviderLabel("Browser fallback");
        if (payload.fallback_reason) {
          setStatusNote(payload.fallback_reason);
        }
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          const utterance = new SpeechSynthesisUtterance(payload.script);
          utterance.onend = () => setSpeaking(false);
          utterance.onerror = () => setSpeaking(false);
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utterance);
          setSpeaking(true);
        }
      }
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "Could not generate voice summary."));
      setSpeaking(false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel voice-summary-card">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="panel-title">{title}</h2>
          <p className="panel-subtitle">{subtitle}</p>
        </div>
        <div className="header-actions">
          <span className="status-pill status-neutral nowrap-pill">
            <Volume2 size={12} /> {providerLabel}
          </span>
          <button
            type="button"
            className="primary-button button-small nowrap-btn"
            disabled={disabled || loading}
            onClick={() => void handleSpeak()}
          >
            {loading ? (
              <>
                <Loader2 size={13} className="spin" /> Generating…
              </>
            ) : speaking ? (
              <>
                <Square size={13} /> Stop voice
              </>
            ) : (
              <>
                <Mic size={13} /> {buttonLabel}
              </>
            )}
          </button>
        </div>
      </div>

      {error && <p className="error-text spacer-top">{error}</p>}
      {statusNote && <p className="muted spacer-top">{statusNote}</p>}

      {script && (
        <div className="voice-summary-script spacer-top">
          <p>{script}</p>
        </div>
      )}
    </section>
  );
}
