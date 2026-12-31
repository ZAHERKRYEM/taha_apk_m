// تحويل الصوت إلى نص عربياً محلياً باستخدام مودل TinyASR (whisper-tiny ONNX) عند طلب المستخدم فقط.
// يتم التحميل ديناميكياً حتى لا يؤثر على حجم أو سرعة تشغيل التطبيق الأساسي.

export type TinyAsrStatus = 'idle' | 'downloading' | 'ready' | 'transcribing' | 'error';

export const TINY_ASR_MODEL_ID = 'onnx-community/whisper-tiny';
const READY_STORAGE_KEY = 'taha_tiny_asr_downloaded_v1';

type AsrTranscriber = (
  audio: Float32Array,
  options?: { language?: string; task?: string },
) => Promise<{ text?: string } | Array<{ text?: string }>>;

let cachedPipeline: AsrTranscriber | null = null;
let loadingPromise: Promise<AsrTranscriber> | null = null;

export function isTinyAsrPreviouslyDownloaded(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(READY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isTinyAsrLoaded(): boolean {
  return cachedPipeline !== null;
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });
}

export function describeMicrophoneError(e: unknown): string {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name?: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'تم رفض صلاحية الميكروفون — فعّلها من إعدادات التطبيق في الهاتف ثم أعد المحاولة.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'لم يُعثر على ميكروفون متاح على هذا الجهاز.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'الميكروفون مستخدم من تطبيق آخر — أغلقه وحاول مجدداً.';
  }
  if (name === 'NotSupportedError' || name === 'SecurityError') {
    return 'جهازك لا يدعم تسجيل الصوت داخل التطبيق حالياً.';
  }
  const msg = e instanceof Error ? e.message.trim() : '';
  return msg
    ? `تعذّر الوصول إلى الميكروفون: ${msg}`
    : 'تعذّر الوصول إلى الميكروفون — تأكد من منح الصلاحية.';
}

export interface TinyAsrProgress {
  progress: number; // 0..100
  file?: string;
}

export async function loadTinyAsr(
  onProgress?: (p: TinyAsrProgress) => void,
): Promise<AsrTranscriber> {
  if (cachedPipeline) return cachedPipeline;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const mod = await import('@huggingface/transformers');
    if (mod.env) {
      mod.env.allowLocalModels = false;
    }
    const pipe = await mod.pipeline('automatic-speech-recognition', TINY_ASR_MODEL_ID, {
      dtype: 'q8',
      progress_callback: (ev: { status?: string; progress?: number; file?: string }) => {
        if (typeof ev?.progress === 'number' && Number.isFinite(ev.progress)) {
          onProgress?.({
            progress: Math.max(0, Math.min(100, Math.round(ev.progress))),
            file: ev.file,
          });
        }
      },
    });
    const fn = pipe as unknown as AsrTranscriber;
    cachedPipeline = fn;
    try {
      window.localStorage.setItem(READY_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    return fn;
  })();

  try {
    return await loadingPromise;
  } catch (e) {
    loadingPromise = null;
    throw e;
  }
}

async function decodeBlobTo16kMono(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('المتصفح لا يدعم معالجة الصوت.');
  }
  const ctx = new AudioCtx({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (decoded.sampleRate === 16000 && decoded.numberOfChannels === 1) {
      return decoded.getChannelData(0).slice();
    }
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } finally {
    void ctx.close().catch(() => {});
  }
}

export async function transcribeArabicBlob(blob: Blob): Promise<string> {
  const pipe = await loadTinyAsr();
  const pcm = await decodeBlobTo16kMono(blob);
  const result = await pipe(pcm, { language: 'arabic', task: 'transcribe' });
  const text = Array.isArray(result) ? result.map((r) => r.text ?? '').join(' ') : (result?.text ?? '');
  return text.trim();
}
