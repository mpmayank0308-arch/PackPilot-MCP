"use client";

import { useEffect, useMemo, useState } from "react";
import { Mic, RefreshCw, Square, Volume2 } from "lucide-react";
import { apiPost } from "../../lib/api";
import { getErrorMessage } from "../../lib/utils";

interface VoiceBriefingResponse {
  script?: string;
  status?: string;
}

export default function VoiceBriefing({
  destination,
  departureDate,
  readinessScore,
  reminders,
  fallbackText,
}: {
  destination?: string;
  departureDate?: string | null;
  readinessScore?: number | null;
  reminders: string[];
  fallbackText: string;
}) {
  const [supported, setSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState("");
  const [rate, setRate] = useState("1");
  const [script, setScript] = useState(fallbackText);
  const [scriptSource, setScriptSource] = useState("Current API data");
  const [speaking, setSpeaking] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  const canGenerateApiScript = Boolean(destination) && typeof readinessScore === "number";
  const waveformBars = useMemo(
    () => Array.from({ length: 22 }, (_, index) => 7 + ((index * 13 + 5) % 17)),
    [],
  );

  useEffect(() => {
    setScript(fallbackText);
    setScriptSource("Current API data");
  }, [fallbackText]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setSupported(true);
    const updateVoices = () => setVoices(window.speechSynthesis.getVoices());
    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  async function generateScript() {
    if (!destination || typeof readinessScore !== "number") return;
    setGenerating(true);
    setError("");
    try {
      const response = await apiPost<VoiceBriefingResponse>("/voice/briefing", {
        destination,
        departure_date: departureDate || "Not returned",
        readiness_score: readinessScore,
        reminders,
      });
      if (typeof response.script !== "string" || response.script.trim().length === 0) {
        throw new Error("The voice endpoint returned no briefing script.");
      }
      setScript(response.script);
      setScriptSource("PackPilot voice script endpoint");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason, "The voice script could not be generated."));
    } finally {
      setGenerating(false);
    }
  }

  function togglePlayback() {
    if (!supported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(script);
    utterance.rate = Number(rate);
    const selectedVoice = voices.find((voice) => voice.voiceURI === voiceURI);
    if (selectedVoice) utterance.voice = selectedVoice;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <section className="panel voice-briefing-panel">
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">STEP 04 · TRAVEL BRIEFING</p>
          <h2 className="panel-title">Voice briefing</h2>
          <p className="panel-subtitle">A data-backed script with browser speech playback.</p>
        </div>
        <span className="status-pill status-neutral">ElevenLabs not connected</span>
      </div>
      <div className="voice-briefing-grid spacer-top">
        <div className="voice-controls">
          <label className="field">
            <span className="field-label">System voice</span>
            <select value={voiceURI} onChange={(event) => setVoiceURI(event.target.value)} disabled={!supported || voices.length === 0}>
              <option value="">Browser default voice</option>
              {voices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name}{voice.lang ? ` · ${voice.lang}` : ""}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Playback speed</span>
            <select value={rate} onChange={(event) => setRate(event.target.value)}>
              <option value="1">1.0x</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
            </select>
          </label>
          <div className={`voice-waveform ${speaking ? "is-speaking" : ""}`} aria-label={speaking ? "Briefing playing" : "Briefing paused"}>
            {waveformBars.map((height, index) => (
              <span key={index} style={{ height: `${height}px`, animationDelay: `${index * 35}ms` }} />
            ))}
          </div>
          <div className="voice-actions">
            <button className="primary-button" onClick={togglePlayback} disabled={!supported || !script}>
              {speaking ? <Square size={14} /> : <Mic size={14} />}
              {speaking ? "Stop briefing" : "Play briefing"}
            </button>
            <button className="secondary-button button-small" onClick={() => void generateScript()} disabled={!canGenerateApiScript || generating}>
              <RefreshCw size={13} className={generating ? "spin" : ""} />
              {generating ? "Generating…" : "Refresh script"}
            </button>
          </div>
          {!supported && <p className="error-text">Browser speech synthesis is unavailable in this browser.</p>}
          {!canGenerateApiScript && <p className="muted">Script generation needs a destination and readiness score from the API.</p>}
          {error && <p className="error-text" role="alert">{error}</p>}
        </div>
        <div className="voice-script-panel">
          <div className="voice-script-heading">
            <span><Volume2 size={14} /> Dynamic briefing script</span>
            <span className="status-pill status-neutral">{scriptSource}</span>
          </div>
          <p>{script || "No briefing text is available from the current API data."}</p>
          <p className="source-reference">Playback uses the selected voice available on this device. No audio file is created or sent to ElevenLabs.</p>
        </div>
      </div>
    </section>
  );
}
