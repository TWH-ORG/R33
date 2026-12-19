import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CareTask, VoiceAssistantResult, VoiceLanguage } from '../types.ts';
import { formatTo12Hour, speakAloud, stopSpeaking } from '../utils/format.ts';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

interface VoiceAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCaregiver: string;
  onTaskCreated: (task: CareTask) => void;
}

const SAMPLE_PROMPTS: Record<VoiceLanguage, string[]> = {
  'en-IN': [
    'Remind me to take Calcium tablet at 9 PM after dinner',
    'When and how should I take Vitamin D3?',
    'Set reminder for evening walk at 5:30 PM',
  ],
  'hi-IN': [
    'Subah BP ki dawai Amlodipine 5mg leni hai khane ke baad',
    'Dopahar ko 2 baje Vitamin D3 ki goli leni hai doodh ke saath',
    'Raat 9 baje dinner ke baad Calcium tablet ka reminder laga do',
  ],
};

export function VoiceAssistantModal({
  isOpen,
  onClose,
  activeCaregiver,
  onTaskCreated,
}: VoiceAssistantModalProps) {
  const [language, setLanguage] = useState<VoiceLanguage>('en-IN');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [transcript, setTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<VoiceAssistantResult | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (!isOpen) {
      stopListening();
      stopSpeaking();
      setIsSpeaking(false);
    }
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  function stopListening() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already stopped recognition
    }
    recognitionRef.current = null;
    setIsListening(false);
  }

  async function submitTranscript(spokenText: string) {
    const cleaned = spokenText.trim();
    if (!cleaned) return;

    setTranscript(cleaned);
    setErrorMsg('');
    setIsProcessing(true);
    stopSpeaking();

    try {
      const response = await fetch('/api/ai/voice-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: cleaned,
          language,
          caregiver: activeCaregiver,
          auto_create: true,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || 'Could not process your medicine request.');
        return;
      }

      const typedResult = data as VoiceAssistantResult;
      setResult(typedResult);
      setTextInput('');

      if (typedResult.created_task) {
        onTaskCreated(typedResult.created_task);
      }

      // Speak AI guidance aloud for the older adult
      speakAloud(
        typedResult.guidance_reply,
        language,
        () => setIsSpeaking(true),
        () => setIsSpeaking(false)
      );
    } catch {
      setErrorMsg('Network issue while reaching CareBridge assistant. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  }

  function handleStartListening() {
    if (isListening) {
      stopListening();
      return;
    }

    setErrorMsg('');
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setErrorMsg(
        'Microphone speech recognition is not supported in this browser. Please type your medicine question below or tap a quick phrase.'
      );
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = language;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        setIsListening(false);
        if (spoken) {
          void submitTranscript(spoken);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setErrorMsg(
            'Microphone permission was denied. No problem — please type below or use a quick sample phrase.'
          );
        } else if (event.error === 'no-speech') {
          setErrorMsg('No speech detected. Tap the microphone and speak clearly, or type below.');
        } else {
          setErrorMsg(
            'Could not capture microphone audio right now. You can type your medicine request below.'
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setErrorMsg(
        'Unable to open microphone. Please type your medicine question in the text box below.'
      );
    }
  }

  function handleToggleSpeak() {
    if (!result) return;
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
    } else {
      speakAloud(
        result.guidance_reply,
        result.language,
        () => setIsSpeaking(true),
        () => setIsSpeaking(false)
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-assistant-title"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h2
              id="voice-assistant-title"
              className="text-xl font-bold tracking-tight text-slate-900"
            >
              AI Voice Medicine Assistant
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Speak in English or Hindi to ask about a medicine and automatically add a reminder.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice assistant"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Language toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-700">Voice & Reply Language</span>
            <div
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
              role="group"
              aria-label="Select voice language"
            >
              <button
                type="button"
                onClick={() => setLanguage('en-IN')}
                className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                  language === 'en-IN'
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                English (en-IN)
              </button>
              <button
                type="button"
                onClick={() => setLanguage('hi-IN')}
                className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                  language === 'hi-IN'
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                हिन्दी (hi-IN)
              </button>
            </div>
          </div>

          {/* Big Accessible Mic Button */}
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-[#F8FAFB] px-6 py-7 text-center">
            <div className="relative flex items-center justify-center">
              {isListening && (
                <span
                  aria-hidden="true"
                  className="animate-mic-ring absolute h-24 w-24 rounded-full bg-teal-500/40"
                />
              )}
              <button
                type="button"
                onClick={handleStartListening}
                disabled={isProcessing}
                className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition-transform duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-700 disabled:opacity-60 ${
                  isListening
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-teal-700 text-white hover:bg-teal-800'
                }`}
                aria-label={isListening ? 'Stop listening' : 'Tap to speak about a medicine'}
              >
                {isListening ? <MicOff className="h-10 w-10" /> : <Mic className="h-10 w-10" />}
              </button>
            </div>

            <p className="mt-4 text-base font-semibold text-slate-900">
              {isListening
                ? language === 'hi-IN'
                  ? 'Sun raha hoon... boliye'
                  : 'Listening now... please speak clearly'
                : isProcessing
                  ? 'Analyzing medicine instructions...'
                  : language === 'hi-IN'
                    ? 'Bolne ke liye mic dabayein'
                    : 'Tap the microphone to speak'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Example:{' '}
              {language === 'hi-IN'
                ? '“Subah BP ki dawai Amlodipine 5mg leni hai khane ke baad”'
                : '“Remind me to take Vitamin D3 at 2 PM after lunch”'}
            </p>

            {/* Quick sample buttons for easy testing */}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SAMPLE_PROMPTS[language].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void submitTranscript(sample)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-60"
                >
                  “{sample}”
                </button>
              ))}
            </div>
          </div>

          {/* Fallback Text Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitTranscript(textInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                language === 'hi-IN'
                  ? 'Ya yahan likhein (e.g., Raat 9 baje Calcium leni hai)...'
                  : 'Or type here (e.g., When and how should I take Vitamin D?)...'
              }
              aria-label="Type your medicine question"
              className="min-h-[48px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <button
              type="submit"
              disabled={isProcessing || !textInput.trim()}
              className="inline-flex min-h-[48px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Ask
            </button>
          </form>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
            >
              {errorMsg}
            </div>
          )}

          {/* Live Transcript & Structured Guidance Panel */}
          {(transcript || result) && (
            <div className="space-y-4 border-t border-slate-200 pt-5">
              {/* What you said */}
              <div>
                <p className="text-xs font-semibold text-slate-500">What you said</p>
                <p className="mt-1 text-base font-medium text-slate-900">“{transcript}”</p>
              </div>

              {isProcessing && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                  Understanding medicine timing, dosage instructions, and setting reminder...
                </div>
              )}

              {result && !isProcessing && (
                <>
                  {/* Extracted fields */}
                  <div className="grid gap-3 rounded-xl border border-slate-200 bg-[#F8FAFB] p-4 sm:grid-cols-3">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Medicine / Task</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {result.medicine_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">When to Take</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                        <Clock className="h-4 w-4 shrink-0 text-teal-700" />
                        <span className="tabular-nums">{formatTo12Hour(result.scheduled_time)}</span>
                      </p>
                      <p className="text-xs text-slate-600">{result.when_to_take}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">How to Take</p>
                      <p className="mt-1 text-sm text-slate-800">{result.how_to_take}</p>
                    </div>
                  </div>

                  {/* Spoken AI Guidance */}
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-semibold text-teal-900">
                        AI Guidance {result.ai_source === 'local-fallback' ? '(Local Fallback)' : ''}
                      </p>
                      <button
                        type="button"
                        onClick={handleToggleSpeak}
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100"
                      >
                        {isSpeaking ? (
                          <>
                            <VolumeX className="h-3.5 w-3.5" />
                            Stop Voice
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            Speak Aloud
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-2 text-base leading-relaxed text-slate-900">
                      {result.guidance_reply}
                    </p>
                    {result.ai_notice && (
                      <p className="mt-2 text-xs text-teal-800">{result.ai_notice}</p>
                    )}
                  </div>

                  {/* Confirmation badge when reminder added */}
                  {result.created_task && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                      <span>
                        Reminder set for{' '}
                        <strong className="tabular-nums">
                          {formatTo12Hour(result.created_task.scheduled_time)}
                        </strong>{' '}
                        — added to Daily Routine and Family Handover Log as{' '}
                        <strong>{activeCaregiver}</strong>.
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer note */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
            Always verify doses with your doctor&apos;s written prescription.
          </span>
          <span className="whitespace-nowrap">Saved locally in SQLite</span>
        </div>
      </div>
    </div>
  );
}
