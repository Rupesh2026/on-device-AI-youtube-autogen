'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import {
  Mic, MicOff, Play, Square, RotateCcw, Check,
  CheckCircle2, Loader2, X, Volume2,
} from 'lucide-react';

// ─── Constants ────────────────────────────────────────────────────────────────

const LANGUAGES = [
  { code: 'en', name: 'English',    flag: '🇺🇸', hint: 'American English' },
  { code: 'es', name: 'Spanish',    flag: '🇪🇸', hint: 'Español'          },
  { code: 'fr', name: 'French',     flag: '🇫🇷', hint: 'Français'         },
  { code: 'de', name: 'German',     flag: '🇩🇪', hint: 'Deutsch'          },
  { code: 'it', name: 'Italian',    flag: '🇮🇹', hint: 'Italiano'         },
  { code: 'pt', name: 'Portuguese', flag: '🇧🇷', hint: 'Português'        },
  { code: 'hi', name: 'Hindi',      flag: '🇮🇳', hint: 'हिंदी'            },
] as const;

type LangCode = typeof LANGUAGES[number]['code'];

const SCRIPTS: Record<LangCode, string> = {
  en: "The morning light filters through ancient oak trees, casting golden shadows across the meadow below. Scientists recently discovered that deep ocean creatures communicate using frequencies we've never heard before. Three young entrepreneurs built a sustainable energy company from a simple garage workshop. The universe contains more stars than grains of sand on every beach combined. Learning a new language opens doors to cultures, friendships, and opportunities that would otherwise remain hidden forever. Every great achievement begins with a single deliberate step forward into the unknown.",
  es: "La luz del amanecer atraviesa los árboles centenarios, pintando de dorado los campos tranquilos. Los científicos descubrieron que las criaturas del océano profundo se comunican con frecuencias que nunca habíamos escuchado. Tres jóvenes emprendedores construyeron una empresa de energía sostenible desde un pequeño taller. El universo contiene más estrellas que granos de arena en todas las playas del mundo. Aprender un nuevo idioma abre puertas a culturas y amistades increíbles. Cada gran logro comienza con un solo paso deliberado hacia lo desconocido.",
  fr: "La lumière matinale filtre à travers les vieux chênes, projetant des ombres dorées sur les prairies. Des scientifiques ont découvert que les créatures des grands fonds communiquent avec des fréquences jamais entendues. Trois jeunes entrepreneurs ont créé une entreprise d'énergie durable depuis un simple atelier. L'univers contient plus d'étoiles que de grains de sable sur toutes les plages réunies. Apprendre une nouvelle langue ouvre des portes vers des cultures extraordinaires. Chaque grande réalisation commence par un seul pas délibéré vers l'inconnu.",
  de: "Das Morgenlicht filtert durch uralte Eichen und wirft goldene Schatten auf die Wiesen darunter. Wissenschaftler entdeckten, dass Tiefseekreaturen über Frequenzen kommunizieren, die wir noch nie gehört haben. Drei junge Unternehmer bauten ein nachhaltiges Energieunternehmen aus einer kleinen Garage auf. Das Universum enthält mehr Sterne als Sandkörner an allen Stränden zusammen. Eine neue Sprache zu lernen öffnet Türen zu Kulturen und Freundschaften. Jede große Leistung beginnt mit einem einzigen bewussten Schritt ins Unbekannte.",
  it: "La luce del mattino filtra attraverso antiche querce, proiettando ombre dorate sui prati sottostanti. Gli scienziati hanno scoperto che le creature degli abissi comunicano con frequenze mai sentite prima. Tre giovani imprenditori hanno costruito un'azienda energetica sostenibile partendo da un piccolo garage. L'universo contiene più stelle che granelli di sabbia su tutte le spiagge del mondo. Imparare una nuova lingua apre porte a culture e amicizie straordinarie. Ogni grande risultato inizia con un solo passo deliberato verso l'ignoto.",
  pt: "A luz da manhã filtra pelas antigas árvores de carvalho, lançando sombras douradas sobre os prados abaixo. Cientistas descobriram que criaturas do fundo do oceano se comunicam com frequências que nunca ouvimos. Três jovens empreendedores construíram uma empresa de energia sustentável a partir de uma garagem simples. O universo contém mais estrelas do que grãos de areia em todas as praias combinadas. Aprender um novo idioma abre portas para culturas e amizades extraordinárias. Cada grande conquista começa com um único passo deliberado em direção ao desconhecido.",
  hi: "सुबह की रोशनी पुराने पेड़ों से छनकर नीचे घास के मैदानों पर सुनहरी छाया बनाती है। वैज्ञानिकों ने पता लगाया कि गहरे समुद्र के जीव ऐसी आवृत्तियों पर संचार करते हैं जो हमने पहले कभी नहीं सुनी। तीन युवा उद्यमियों ने एक छोटी गैरेज से टिकाऊ ऊर्जा कंपनी बनाई। ब्रह्मांड में सभी समुद्र तटों की रेत के कणों से भी अधिक तारे हैं। एक नई भाषा सीखना संस्कृतियों और दोस्तियों के दरवाजे खोलता है। हर महान उपलब्धि अज्ञात की ओर एक जानबूझकर कदम से शुरू होती है।",
};

const MIN_SECONDS = 45;

// ─── Waveform canvas ──────────────────────────────────────────────────────────

function WaveformCanvas({ analyser }: { analyser: AnalyserNode | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d')!;
    const buf = new Uint8Array(analyser.frequencyBinCount);

    function draw() {
      rafRef.current = requestAnimationFrame(draw);
      analyser!.getByteFrequencyData(buf);
      const { width: w, height: h } = canvas!;
      ctx.clearRect(0, 0, w, h);
      const barW = (w / buf.length) * 2.5;
      let x = 0;
      for (let i = 0; i < buf.length; i++) {
        const barH = (buf[i] / 255) * h;
        const alpha = 0.4 + (buf[i] / 255) * 0.6;
        ctx.fillStyle = `rgba(217, 119, 87, ${alpha})`;
        ctx.fillRect(x, h - barH, barW - 1, barH);
        x += barW;
      }
    }
    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [analyser]);

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={64}
      className="w-full h-16 rounded-lg bg-[#F5F4EF]"
    />
  );
}

// ─── Recording modal ──────────────────────────────────────────────────────────

interface ModalProps {
  lang: typeof LANGUAGES[number];
  onClose: () => void;
  onSaved: (code: LangCode) => void;
}

function RecordingModal({ lang, onClose, onSaved }: ModalProps) {
  const [phase, setPhase]           = useState<'idle' | 'recording' | 'preview' | 'saving'>('idle');
  const [seconds, setSeconds]       = useState(0);
  const [audioBlobUrl, setAudioBlobUrl] = useState<string | null>(null);
  const [analyser, setAnalyser]     = useState<AnalyserNode | null>(null);
  const [error, setError]           = useState<string | null>(null);

  const mediaRecRef    = useRef<MediaRecorder | null>(null);
  const chunksRef      = useRef<Blob[]>([]);
  const timerRef       = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef    = useRef<AudioContext | null>(null);
  const audioBlobRef   = useRef<Blob | null>(null);

  // Cleanup on unmount
  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (audioCtxRef.current) audioCtxRef.current.close();
    if (audioBlobUrl) URL.revokeObjectURL(audioBlobUrl);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startRecording = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const src = audioCtx.createMediaStreamSource(stream);
      const an  = audioCtx.createAnalyser();
      an.fftSize = 128;
      src.connect(an);
      setAnalyser(an);

      const mr = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.start(100);
      setPhase('recording');
      setSeconds(0);

      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (e: any) {
      setError(e.message ?? 'Microphone access denied');
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (audioCtxRef.current) { audioCtxRef.current.close(); audioCtxRef.current = null; }
    setAnalyser(null);

    const mr = mediaRecRef.current;
    if (!mr) return;
    mr.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      audioBlobRef.current = blob;
      const url = URL.createObjectURL(blob);
      setAudioBlobUrl(url);
      setPhase('preview');
      mr.stream.getTracks().forEach((t) => t.stop());
    };
    mr.stop();
  }, []);

  const reRecord = useCallback(() => {
    if (audioBlobUrl) { URL.revokeObjectURL(audioBlobUrl); setAudioBlobUrl(null); }
    audioBlobRef.current = null;
    setPhase('idle');
    setSeconds(0);
    setError(null);
  }, [audioBlobUrl]);

  const saveVoice = useCallback(async () => {
    if (!audioBlobRef.current) return;
    setPhase('saving');
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Not authenticated');

      const form = new FormData();
      form.append('wav', audioBlobRef.current, `${lang.code}.webm`);
      form.append('language', lang.code);

      const res = await fetch('/api/voice-clone', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `Upload failed (${res.status})`);
      }
      onSaved(lang.code);
    } catch (e: any) {
      setError(e.message ?? 'Upload failed');
      setPhase('preview');
    }
  }, [lang.code, onSaved]);

  const fmt = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const canStop = seconds >= MIN_SECONDS;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl w-full max-w-lg shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#DEDBCF]">
          <div className="flex items-center gap-3">
            <span className="text-2xl">{lang.flag}</span>
            <div>
              <h2 className="font-display font-bold text-[#2D2A26] text-base">{lang.name}</h2>
              <p className="text-xs text-[#8A8778]">{lang.hint} · {MIN_SECONDS}s minimum</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center text-[#8A8778] hover:text-[#8A8778] transition-colors rounded-lg hover:bg-[#FFFFFF]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-6 py-6 space-y-5">
          {/* Reading script */}
          <div className="bg-[#F5F4EF] border border-[#FFFFFF] rounded-xl p-4">
            <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">
              Read this aloud
            </p>
            <p className="text-sm text-[#4A473E] leading-relaxed" lang={lang.code}>
              {SCRIPTS[lang.code]}
            </p>
          </div>

          {/* Waveform (visible while recording) */}
          {phase === 'recording' && <WaveformCanvas analyser={analyser} />}

          {/* Preview player */}
          {phase === 'preview' && audioBlobUrl && (
            <div className="flex items-center gap-3 bg-[#F5F4EF] border border-[#FFFFFF] rounded-xl px-4 py-3">
              <Volume2 size={14} className="text-[#8A8778] flex-shrink-0" />
              <audio src={audioBlobUrl} controls className="flex-1 h-8" />
            </div>
          )}

          {/* Timer */}
          {phase === 'recording' && (
            <div className="flex items-center justify-center gap-3">
              <span className={`font-mono text-2xl font-bold tabular-nums transition-colors ${
                canStop ? 'text-emerald-400' : 'text-[#BD5B39]'
              }`}>
                {fmt(seconds)}
              </span>
              {!canStop && (
                <span className="text-xs text-[#8A8778]">
                  {MIN_SECONDS - seconds}s until you can stop
                </span>
              )}
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3">
              {error}
            </p>
          )}

          {/* Action buttons */}
          <div className="flex gap-3">
            {phase === 'idle' && (
              <button
                onClick={startRecording}
                className="flex-1 flex items-center justify-center gap-2 bg-[#BD5B39] text-[#F5F4EF] py-3 rounded-xl text-sm font-semibold hover:bg-[#D97757] transition-colors"
              >
                <Mic size={15} /> Start Recording
              </button>
            )}

            {phase === 'recording' && (
              <button
                onClick={stopRecording}
                disabled={!canStop}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold transition-colors ${
                  canStop
                    ? 'bg-red-500/15 border border-red-500/30 text-red-400 hover:bg-red-500/25'
                    : 'bg-[#FFFFFF] border border-[#DEDBCF] text-[#A6A395] cursor-not-allowed'
                }`}
              >
                <Square size={14} /> Stop & Preview
              </button>
            )}

            {phase === 'preview' && (
              <>
                <button
                  onClick={reRecord}
                  className="flex items-center gap-2 bg-[#FFFFFF] border border-[#DEDBCF] text-[#8A8778] px-5 py-3 rounded-xl text-sm font-medium hover:text-[#2D2A26] hover:border-[#C9C6B8] transition-colors"
                >
                  <RotateCcw size={14} /> Re-record
                </button>
                <button
                  onClick={saveVoice}
                  className="flex-1 flex items-center justify-center gap-2 bg-[#BD5B39] text-[#F5F4EF] py-3 rounded-xl text-sm font-semibold hover:bg-[#D97757] transition-colors"
                >
                  <Check size={14} /> Save this voice
                </button>
              </>
            )}

            {phase === 'saving' && (
              <div className="flex-1 flex items-center justify-center gap-2 bg-[#FFFFFF] border border-[#DEDBCF] py-3 rounded-xl text-sm text-[#8A8778]">
                <Loader2 size={14} className="animate-spin" /> Saving…
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function VoiceClonePage() {
  const [clonedCodes, setClonedCodes]   = useState<LangCode[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(true);
  const [activeModal, setActiveModal]   = useState<LangCode | null>(null);
  const [toast, setToast]               = useState<string | null>(null);

  // Load existing clones
  useEffect(() => {
    (async () => {
      setLoadingCodes(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('voice_clones')
        .select('language_code')
        .eq('user_id', user.id);
      if (data) setClonedCodes(data.map((r: any) => r.language_code as LangCode));
      setLoadingCodes(false);
    })();
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const handleSaved = useCallback((code: LangCode) => {
    setClonedCodes((prev) => prev.includes(code) ? prev : [...prev, code]);
    setActiveModal(null);
    showToast(`${LANGUAGES.find(l => l.code === code)?.name} voice saved successfully`);
  }, [showToast]);

  const activeModalLang = LANGUAGES.find(l => l.code === activeModal);

  return (
    <div className="flex min-h-screen bg-[#F5F4EF] font-sans">
      <Sidebar />

      <main className="ml-56 flex-1 min-h-screen flex flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-[#F5F4EF]/90 backdrop-blur-md border-b border-[#DEDBCF] px-8 py-4">
          <h1 className="font-display font-bold text-[#2D2A26] text-base">Voice Clone</h1>
          <p className="text-xs text-[#8A8778] mt-0.5">
            Record your voice once per language. ReelForge uses it for every video you generate.
          </p>
        </header>

        <div className="flex-1 px-8 py-8 max-w-4xl w-full space-y-8">
          {/* Info banner */}
          <div className="bg-[#FBEEE6] border border-[#BD5B39]/20 rounded-xl px-5 py-4 flex items-start gap-4">
            <Mic size={16} className="text-[#BD5B39] mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-[#2D2A26]">How voice cloning works</p>
              <p className="text-xs text-[#8A8778] mt-1 leading-relaxed">
                Read the script aloud for at least 45 seconds. Chatterbox uses that recording as a
                reference to clone your voice for all future videos in that language — 100% local,
                zero API cost. A green dot means a clone is ready.
              </p>
            </div>
          </div>

          {/* Language cards grid */}
          {loadingCodes ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {LANGUAGES.map((l) => (
                <div key={l.code} className="h-36 bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {LANGUAGES.map((lang) => {
                const hasClone = clonedCodes.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    onClick={() => setActiveModal(lang.code)}
                    className="relative bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-5 text-left hover:border-[#DEDBCF] hover:bg-[#F5F4EF] transition-all group"
                  >
                    {/* Status indicator */}
                    <div className={`absolute top-3 right-3 flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                      hasClone
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-[#FFFFFF] border-[#DEDBCF] text-[#8A8778]'
                    }`}>
                      {hasClone ? <CheckCircle2 size={9} /> : <MicOff size={9} />}
                      {hasClone ? 'Active' : 'Not set'}
                    </div>

                    <div className="text-3xl mb-3">{lang.flag}</div>
                    <p className="font-display font-semibold text-[#2D2A26] text-sm">{lang.name}</p>
                    <p className="text-[11px] text-[#8A8778] mt-0.5">{lang.hint}</p>

                    <div className={`mt-4 text-[11px] font-medium transition-colors ${
                      hasClone
                        ? 'text-[#8A8778] group-hover:text-[#8A8778]'
                        : 'text-[#BD5B39]/70 group-hover:text-[#BD5B39]'
                    }`}>
                      {hasClone ? 'Re-record →' : 'Record voice →'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Summary */}
          {!loadingCodes && (
            <p className="text-xs text-[#A6A395]">
              {clonedCodes.length} of {LANGUAGES.length} languages recorded
              {clonedCodes.length > 0 && ` · Cloned: ${clonedCodes.map(c => c.toUpperCase()).join(', ')}`}
            </p>
          )}
        </div>
      </main>

      {/* Recording Modal */}
      {activeModal && activeModalLang && (
        <RecordingModal
          lang={activeModalLang}
          onClose={() => setActiveModal(null)}
          onSaved={handleSaved}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-4 py-3 shadow-xl text-sm text-[#2D2A26]">
          <CheckCircle2 size={14} className="text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
