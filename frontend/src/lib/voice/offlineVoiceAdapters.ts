import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from '@capacitor/core';
import {
  WebSpeechDictationAdapter,
  WebSpeechSynthesisAdapter,
  type DictationAdapter,
  type SpeechSynthesisAdapter,
} from '@assistant-ui/react';

type TtsStateEvent = {
  utteranceId?: string;
  status?: 'running' | 'ended';
  reason?: 'finished' | 'cancelled' | 'error';
  error?: string;
};

type SttEvent =
  | { sessionId?: string; type: 'start' }
  | { sessionId?: string; type: 'speechStart' }
  | { sessionId?: string; type: 'partial'; transcript?: string }
  | { sessionId?: string; type: 'result'; transcript?: string }
  | {
      sessionId?: string;
      type: 'ended';
      reason?: 'stopped' | 'cancelled' | 'error';
      transcript?: string;
      error?: string;
    };

export interface OfflineVoiceCapabilities {
  ttsSupported: boolean;
  sttSupported: boolean;
  onDeviceSttSupported: boolean;
  micPermission: string;
}

interface OfflineVoicePluginInterface {
  getCapabilities(): Promise<OfflineVoiceCapabilities>;
  speak(options: { text: string; language?: string }): Promise<{ utteranceId: string; chunks: number }>;
  stopSpeaking(): Promise<{ ok: boolean }>;
  startDictation(options?: { language?: string }): Promise<{ sessionId: string; onDevice: boolean }>;
  stopDictation(options?: { sessionId?: string }): Promise<{ ok: boolean }>;
  cancelDictation(options?: { sessionId?: string }): Promise<{ ok: boolean }>;
  addListener(eventName: 'ttsState', cb: (event: TtsStateEvent) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'sttEvent', cb: (event: SttEvent) => void): Promise<PluginListenerHandle>;
}

const OfflineVoicePlugin = registerPlugin<OfflineVoicePluginInterface>('OfflineVoice');

const STOP_TIMEOUT_MS = 5000;

/** Removes Markdown punctuation and code syntax so spoken TTS output sounds natural. */
export function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]{1,3}/g, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function getDefaultLanguageTag(): string {
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string' && navigator.language) {
    return navigator.language;
  }
  return 'en-US';
}

function createUnavailableUtterance(message: string): SpeechSynthesisAdapter.Utterance {
  return {
    status: { type: 'ended', reason: 'error', error: message },
    cancel: () => undefined,
    subscribe: (callback) => {
      let disposed = false;
      queueMicrotask(() => {
        if (!disposed) callback();
      });
      return () => {
        disposed = true;
      };
    },
  };
}

class AndroidOfflineSpeechAdapter implements SpeechSynthesisAdapter {
  speak(text: string): SpeechSynthesisAdapter.Utterance {
    const cleanText = stripMarkdownForSpeech(text) || text.trim();
    if (!cleanText) {
      return createUnavailableUtterance('Nothing to read aloud.');
    }

    const subscribers = new Set<() => void>();
    let targetUtteranceId: string | null = null;
    let listenerHandle: PluginListenerHandle | null = null;
    let cancelledEarly = false;

    const notify = () => {
      for (const cb of subscribers) {
        try {
          cb();
        } catch {
          // Ignore subscriber errors
        }
      }
    };

    const cleanupListener = () => {
      if (listenerHandle) {
        const handle = listenerHandle;
        listenerHandle = null;
        void handle.remove().catch(() => undefined);
      }
    };

    const finalize = (reason: 'finished' | 'cancelled' | 'error', error?: unknown) => {
      if (utterance.status.type === 'ended') return;
      utterance.status = { type: 'ended', reason, ...(error !== undefined ? { error } : {}) };
      cleanupListener();
      notify();
    };

    const utterance: SpeechSynthesisAdapter.Utterance = {
      status: { type: 'starting' },
      cancel: () => {
        cancelledEarly = true;
        if (utterance.status.type === 'ended') return;
        void OfflineVoicePlugin.stopSpeaking().catch(() => undefined);
        finalize('cancelled');
      },
      subscribe: (callback) => {
        if (utterance.status.type === 'ended') {
          let active = true;
          queueMicrotask(() => {
            if (active) callback();
          });
          return () => {
            active = false;
          };
        }
        subscribers.add(callback);
        return () => {
          subscribers.delete(callback);
        };
      },
    };

    void (async () => {
      try {
        listenerHandle = await OfflineVoicePlugin.addListener('ttsState', (ev) => {
          if (targetUtteranceId && ev.utteranceId && ev.utteranceId !== targetUtteranceId) return;
          if (utterance.status.type === 'ended') return;
          if (ev.status === 'running') {
            utterance.status = { type: 'running' };
            notify();
          } else if (ev.status === 'ended') {
            finalize(ev.reason ?? 'finished', ev.error);
          }
        });

        const started = await OfflineVoicePlugin.speak({
          text: cleanText,
          language: getDefaultLanguageTag(),
        });
        targetUtteranceId = started.utteranceId;
        if (cancelledEarly) {
          void OfflineVoicePlugin.stopSpeaking().catch(() => undefined);
          finalize('cancelled');
          return;
        }
        if (utterance.status.type === 'starting') {
          utterance.status = { type: 'running' };
          notify();
        }
      } catch (err) {
        finalize('error', err instanceof Error ? err.message : String(err));
      }
    })();

    return utterance;
  }
}

class AndroidOfflineDictationAdapter implements DictationAdapter {
  private readonly language: string;

  constructor(language = getDefaultLanguageTag()) {
    this.language = language;
  }

  listen(): DictationAdapter.Session {
    const speechStartCallbacks = new Set<() => void>();
    const speechEndCallbacks = new Set<(result: DictationAdapter.Result) => void>();
    const speechCallbacks = new Set<(result: DictationAdapter.Result) => void>();

    let activeSessionId: string | null = null;
    let listenerHandle: PluginListenerHandle | null = null;
    let finalTranscript = '';
    let settled = false;
    let cancelledBeforeStart = false;

    const cleanupListener = () => {
      if (listenerHandle) {
        const handle = listenerHandle;
        listenerHandle = null;
        void handle.remove().catch(() => undefined);
      }
    };

    const endSession = (
      reason: 'stopped' | 'cancelled' | 'error',
      transcript?: string,
      error?: unknown,
    ) => {
      if (settled) return;
      settled = true;
      session.status = { type: 'ended', reason, ...(error !== undefined ? { error } : {}) };
      cleanupListener();
      const text = (transcript ?? finalTranscript).trim();
      if (reason === 'stopped' && text) {
        for (const cb of speechEndCallbacks) {
          try {
            cb({ transcript: text, isFinal: true });
          } catch {
            // Ignore listener errors
          }
        }
      }
    };

    const session: DictationAdapter.Session = {
      status: { type: 'starting' },
      stop: async () => {
        if (session.status.type === 'ended') return;
        try {
          await OfflineVoicePlugin.stopDictation(
            activeSessionId ? { sessionId: activeSessionId } : undefined,
          );
        } catch {
          // Wait/fallback timeout below handles cleanup
        }
        await new Promise<void>((resolve) => {
          const deadline = Date.now() + STOP_TIMEOUT_MS;
          const poll = () => {
            if (session.status.type === 'ended') {
              resolve();
              return;
            }
            if (Date.now() >= deadline) {
              void OfflineVoicePlugin.cancelDictation(
                activeSessionId ? { sessionId: activeSessionId } : undefined,
              ).catch(() => undefined);
              endSession(finalTranscript ? 'stopped' : 'cancelled', finalTranscript);
              resolve();
              return;
            }
            setTimeout(poll, 50);
          };
          poll();
        });
      },
      cancel: () => {
        cancelledBeforeStart = true;
        if (session.status.type === 'ended') return;
        void OfflineVoicePlugin.cancelDictation(
          activeSessionId ? { sessionId: activeSessionId } : undefined,
        ).catch(() => undefined);
        endSession('cancelled');
      },
      onSpeechStart: (cb) => {
        speechStartCallbacks.add(cb);
        return () => speechStartCallbacks.delete(cb);
      },
      onSpeechEnd: (cb) => {
        speechEndCallbacks.add(cb);
        return () => speechEndCallbacks.delete(cb);
      },
      onSpeech: (cb) => {
        speechCallbacks.add(cb);
        return () => speechCallbacks.delete(cb);
      },
    };

    void (async () => {
      try {
        listenerHandle = await OfflineVoicePlugin.addListener('sttEvent', (ev) => {
          if (activeSessionId && ev.sessionId && ev.sessionId !== activeSessionId) return;
          if (settled) return;

          if (ev.type === 'start') {
            session.status = { type: 'running' };
            return;
          }
          if (ev.type === 'speechStart') {
            for (const cb of speechStartCallbacks) {
              try {
                cb();
              } catch {
                // Ignore listener error
              }
            }
            return;
          }
          if (ev.type === 'partial' && ev.transcript) {
            for (const cb of speechCallbacks) {
              try {
                cb({ transcript: ev.transcript, isFinal: false });
              } catch {
                // Ignore listener error
              }
            }
            return;
          }
          if (ev.type === 'result') {
            const text = (ev.transcript ?? '').trim();
            if (text) {
              finalTranscript = text;
              for (const cb of speechCallbacks) {
                try {
                  cb({ transcript: text, isFinal: true });
                } catch {
                  // Ignore listener error
                }
              }
            }
            return;
          }
          if (ev.type === 'ended') {
            endSession(ev.reason ?? 'stopped', ev.transcript, ev.error);
          }
        });

        const started = await OfflineVoicePlugin.startDictation({ language: this.language });
        activeSessionId = started.sessionId;
        if (cancelledBeforeStart) {
          void OfflineVoicePlugin.cancelDictation({ sessionId: started.sessionId }).catch(
            () => undefined,
          );
          endSession('cancelled');
          return;
        }
        if (session.status.type === 'starting') {
          session.status = { type: 'running' };
        }
      } catch (err) {
        endSession('error', undefined, err instanceof Error ? err.message : String(err));
      }
    })();

    return session;
  }
}

/** Creates a SpeechSynthesisAdapter using Android native offline Google TTS or Web Speech API on desktop. */
export function createPlatformSpeechAdapter(): SpeechSynthesisAdapter {
  if (Capacitor.isNativePlatform()) {
    return new AndroidOfflineSpeechAdapter();
  }
  const webAdapter = new WebSpeechSynthesisAdapter();
  return {
    speak: (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return createUnavailableUtterance('Speech synthesis is unavailable in this browser.');
      }
      const clean = stripMarkdownForSpeech(text) || text.trim();
      return webAdapter.speak(clean);
    },
  };
}

/** Creates a DictationAdapter using Android on-device Google SpeechRecognizer or Web Speech API on desktop. */
export function createPlatformDictationAdapter(): DictationAdapter {
  if (Capacitor.isNativePlatform()) {
    return new AndroidOfflineDictationAdapter();
  }
  return new WebSpeechDictationAdapter();
}
