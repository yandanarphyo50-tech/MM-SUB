import { apiUrl } from './api';

export type SongLanguageMode = 'auto' | 'myanmar' | 'english';
export type SongTranslationOutputMode = 'burmese_only' | 'english_only' | 'dual';

export interface TranslatedLyricItem {
  index: number;
  english: string;
  burmese: string;
  formatted: string;
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * For large video files (>16 MB), extracts a compact mono WAV in the browser
 * so uploads stay well below Cloud Run ingress limits and finish fast on mobile.
 */
async function prepareCompactUploadMedia(file: File): Promise<File> {
  if (file.size <= 16 * 1024 * 1024) {
    return file;
  }
  if (typeof window === 'undefined') {
    return file;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx || typeof OfflineAudioContext === 'undefined') {
    return file;
  }

  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuffer);

    // Choose 16 kHz if <= 8.5 min (fits under ~16 MB WAV), else 11.025 kHz
    const targetRate = decoded.duration > 500 ? 11025 : 16000;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    const wavBlob = encodeMonoWav(rendered.getChannelData(0), targetRate);
    if (wavBlob.size > 0 && wavBlob.size < 28 * 1024 * 1024) {
      return new File([wavBlob], 'song_audio.wav', { type: 'audio/wav' });
    }
    return file;
  } catch {
    return file;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

async function parseApiResponse<T>(
  res: Response,
  fallbackError: string
): Promise<T & { error?: string }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status === 404 || res.status === 405 || res.ok) {
      throw new Error(
        `Backend API Server (/api) နှင့် ချိတ်ဆက်၍မရပါ (HTTP ${res.status})။ Static Hosting (ဥပမာ Netlify) တွင် Node Server မပါသောကြောင့် မရနိုင်ပါ — AI Studio ၏ "Share App" မှ ထုတ်ပေးသော App Link ဖြင့် ဖွင့်သုံးပေးပါ။`
      );
    }
    throw new Error(`${fallbackError} (HTTP ${res.status})`);
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 413) {
      throw new Error(
        data.error ||
          'ဗီဒီယိုဖိုင်အရွယ်အစား ကြီးမားနေပါသည်။ ပိုသေးသော Video သို့မဟုတ် MP3/M4A အသံဖိုင်ဖြင့် စမ်းကြည့်ပေးပါ။'
      );
    }
    throw new Error(data.error || `${fallbackError} (HTTP ${res.status})`);
  }
  return data;
}

export async function translateSongLyricsApi(params: {
  lines?: Array<{ index: number; text: string }>;
  rawText?: string;
  outputMode: SongTranslationOutputMode;
  styleNote?: string;
}): Promise<TranslatedLyricItem[]> {
  const res = await fetch(apiUrl('/api/translate-lyrics'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });

  const data = await parseApiResponse<{ translations?: TranslatedLyricItem[] }>(
    res,
    'ဘာသာပြန်ရာတွင် အမှားဖြစ်ပွားပါသည်'
  );

  return data.translations ?? [];
}

export interface TranscribedTranslatedCue {
  index: number;
  startSec: number;
  endSec: number;
  startTimestamp: string;
  endTimestamp: string;
  english: string;
  burmese: string;
  text: string;
}

export async function transcribeAndTranslateSongApi(params: {
  file: File;
  songLanguage?: SongLanguageMode;
  outputMode: SongTranslationOutputMode;
  styleNote?: string;
}): Promise<{
  srt: string;
  cues: TranscribedTranslatedCue[];
  detectedLanguage?: 'myanmar' | 'english' | 'mixed';
}> {
  const uploadFile = await prepareCompactUploadMedia(params.file);

  const formData = new FormData();
  formData.append('media', uploadFile);
  formData.append('songLanguage', params.songLanguage ?? 'auto');
  formData.append('outputMode', params.outputMode);
  if (params.styleNote?.trim()) {
    formData.append('styleNote', params.styleNote.trim());
  }

  const res = await fetch(apiUrl('/api/transcribe-translate-song'), {
    method: 'POST',
    credentials: 'same-origin',
    body: formData,
  });

  const data = await parseApiResponse<{
    srt?: string;
    cues?: TranscribedTranslatedCue[];
    detectedLanguage?: 'myanmar' | 'english' | 'mixed';
  }>(res, 'သီချင်းစာတန်းထုတ်ရာတွင် အမှားဖြစ်ပွားပါသည်');

  if (!data.srt) {
    throw new Error('သီချင်းစာတန်း မရရှိပါ။');
  }

  return {
    srt: data.srt,
    cues: data.cues ?? [],
    detectedLanguage: data.detectedLanguage,
  };
}
