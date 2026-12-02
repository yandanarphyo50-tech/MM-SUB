import 'dotenv/config';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express from 'express';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import multer from 'multer';

const execFileAsync = promisify(execFile);

function resolveServerPort(): number {
  const envPort = Number(process.env.PORT);
  if (Number.isFinite(envPort) && envPort > 0) return envPort;
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const cliPort = Number(process.argv[idx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return 3000;
}

const APP_ROOT =
  typeof import.meta.dirname === 'string'
    ? import.meta.dirname
    : process.cwd();
const PORT = resolveServerPort();
const BUNDLED_FONTS_DIR = path.resolve(APP_ROOT, 'fonts');
const TEMP_UPLOAD_DIR = path.join(os.tmpdir(), 'myanmar-mv-studio-uploads');

fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true });

const ALLOWED_MEDIA_EXTS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.m4v',
  '.avi',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true });
      cb(null, TEMP_UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 8);
      cb(null, `${crypto.randomUUID()}${ext || '.media'}`);
    },
  }),
  limits: {
    fileSize: 150 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (
      mime.startsWith('video/') ||
      mime.startsWith('audio/') ||
      ALLOWED_MEDIA_EXTS.has(ext)
    ) {
      cb(null, true);
      return;
    }
    cb(new Error('Video သို့မဟုတ် Audio ဖိုင်အမျိုးအစားသာ တင်ပေးပါ (MP4, MOV, WebM, MKV, MP3, M4A, WAV)။'));
  },
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Server တွင် GEMINI_API_KEY မသတ်မှတ်ရသေးပါ။ Settings > Secrets တွင် API Key ထည့်ပေးပါ။'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getHttpStatusFromError(err: unknown): number {
  if (!err || typeof err !== 'object') return 500;
  const anyErr = err as { status?: number; code?: number; message?: string };
  if (typeof anyErr.status === 'number' && anyErr.status >= 400 && anyErr.status < 600) {
    return anyErr.status;
  }
  const msg = String(anyErr.message || '');
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) return 403;
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) return 429;
  if (/NOT_FOUND|404/i.test(msg)) return 404;
  return 500;
}

function formatGeminiErrorBurmese(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || 'Unknown error');
  if (/GEMINI_API_KEY/i.test(msg)) return msg;
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
    return 'Gemini API Key ခွင့်ပြုချက် မမှန်ကန်ပါ — Settings > Secrets တွင် GEMINI_API_KEY ကို စစ်ဆေးပေးပါ။';
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return 'လက်ရှိ အသုံးပြုမှု များပြားနေပါသည်။ ခဏစောင့်ပြီး ထပ်မံကြိုးစားပေးပါ။';
  }
  if (/NOT_FOUND|404/i.test(msg)) {
    return 'Gemini Model ချိတ်ဆက်မှု မတွေ့ရှိပါ (404)။ ထပ်မံကြိုးစားပေးပါ။';
  }
  return msg || 'ဘာသာပြန်ရာတွင် အမှားဖြစ်ပွားပါသည်။';
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = getHttpStatusFromError(err);
      const isTransient = status === 429 || status >= 500;
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = attempt === 1 ? 800 : 1800;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

interface LyricInputLine {
  index: number;
  text: string;
}

interface TranslatedLyricLine {
  index: number;
  english: string;
  burmese: string;
}

async function translateEnglishLinesToBurmese(
  ai: GoogleGenAI,
  lines: LyricInputLine[],
  styleNote?: string
): Promise<TranslatedLyricLine[]> {
  if (lines.length === 0) return [];

  const systemInstruction = [
    'You are an expert English-to-Burmese (Myanmar Unicode) song lyric translator for Music Videos.',
    'Rules:',
    '1. Translate every English lyric line into accurate, natural, emotionally faithful Myanmar (Burmese Unicode).',
    '2. Understand English song idioms, metaphors, slang, contractions, and poetic imagery so the Burmese translation conveys the true meaning rather than awkward literal word-for-word translation.',
    '3. Keep each translated line concise, lyrical, and easy to read as an MV subtitle while never omitting or merging lines.',
    '4. Maintain strict 1-to-1 alignment: every input item index MUST appear once in the JSON array with its exact Burmese translation.',
    '5. If a line is purely vocal sound (e.g. "Ooh", "Yeah", "La la la") or already Burmese, keep it natural without inventing unrelated words.',
    styleNote ? `6. User style preference: ${styleNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const chunkSize = 55;
  const resultMap = new Map<number, string>();

  for (let i = 0; i < lines.length; i += chunkSize) {
    const chunk = lines.slice(i, i + chunkSize);
    const payloadJson = JSON.stringify(
      chunk.map((item) => ({ index: item.index, english: item.text }))
    );

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following English song lyric lines accurately into Burmese (Myanmar Unicode). Return JSON matching the schema.\n\n${payloadJson}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: {
                  type: Type.INTEGER,
                  description: 'Exact line index from the input array.',
                },
                burmese: {
                  type: Type.STRING,
                  description: 'Accurate, natural Burmese song translation.',
                },
              },
              required: ['index', 'burmese'],
            },
          },
        },
      })
    );

    const rawJson = (response.text ?? '[]').trim();
    let parsed: Array<{ index?: number; burmese?: string }> = [];
    try {
      const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JSON.parse(cleaned) as Array<{ index?: number; burmese?: string }>;
    } catch {
      throw new Error('ဘာသာပြန်ရလဒ် ဖတ်ယူရာတွင် အမှားဖြစ်ပွားပါသည်။ ထပ်မံကြိုးစားပေးပါ။');
    }

    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (typeof entry.index === 'number' && typeof entry.burmese === 'string') {
          resultMap.set(entry.index, entry.burmese.trim());
        }
      }
    }
  }

  return lines.map((line) => ({
    index: line.index,
    english: line.text,
    burmese: resultMap.get(line.index) || line.text,
  }));
}

function parseFlexTimestampSec(raw: string): number | null {
  const cleaned = raw.trim().replace(/^[\[(]|[\])]$/g, '').trim();
  let match = cleaned.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = Number(match[3]);
    const ms = Number((match[4] ?? '0').padEnd(3, '0').slice(0, 3));
    return h * 3600 + m * 60 + s + ms / 1000;
  }
  match = cleaned.match(/^(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (match) {
    const m = Number(match[1]);
    const s = Number(match[2]);
    const ms = Number((match[3] ?? '0').padEnd(3, '0').slice(0, 3));
    return m * 60 + s + ms / 1000;
  }
  return null;
}

function formatSecToSrt(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const millis = Math.round((clamped - Math.floor(clamped)) * 1000);
  const adjSec = millis === 1000 ? seconds + 1 : seconds;
  const adjMs = millis === 1000 ? 0 : millis;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(adjSec).padStart(2, '0')},${String(adjMs).padStart(3, '0')}`;
}

type SongLanguageMode = 'auto' | 'myanmar' | 'english';
type SongOutputMode = 'burmese_only' | 'english_only' | 'dual';

interface TimedLyricCue {
  startSec: number;
  endSec: number;
  lyric: string;
}

function isPredominantlyMyanmar(text: string): boolean {
  const myCount = (text.match(/[\u1000-\u109F]/g) || []).length;
  const enCount = (text.match(/[A-Za-z]/g) || []).length;
  return myCount > 0 && myCount >= enCount;
}

function hasTranslatableEnglish(text: string): boolean {
  const enWords = text.match(/[A-Za-z]{2,}/g) || [];
  return enWords.length > 0 && !isPredominantlyMyanmar(text);
}

function parseTimestampedTranscript(rawText: string): TimedLyricCue[] {
  const cues: TimedLyricCue[] = [];
  const lines = rawText.split(/\r?\n/);
  const inlineRangeRe =
    /^[\[(]?\s*(\d{1,2}:\d{1,2}(?::\d{1,2})?(?:[.,]\d{1,3})?)\s*(?:-->|->|[-–—])\s*(\d{1,2}:\d{1,2}(?::\d{1,2})?(?:[.,]\d{1,3})?)\s*[\])]?\s*:?\s*(.*)$/;
  const singleTsRe =
    /^[\[(]?\s*(\d{1,2}:\d{1,2}(?::\d{1,2})?(?:[.,]\d{1,3})?)\s*[\])]?\s*[-:|]?\s*(.+)$/;

  let pendingStart: number | null = null;
  let pendingEnd: number | null = null;
  let pendingLines: string[] = [];

  const flushPending = () => {
    if (pendingStart !== null && pendingEnd !== null && pendingLines.length > 0) {
      const lyric = pendingLines.join(' ').trim();
      if (lyric) {
        cues.push({
          startSec: Math.max(0, pendingStart),
          endSec: Math.max(pendingStart + 0.4, pendingEnd),
          lyric,
        });
      }
    }
    pendingStart = null;
    pendingEnd = null;
    pendingLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushPending();
      continue;
    }

    const rangeMatch = trimmed.match(inlineRangeRe);
    if (rangeMatch) {
      flushPending();
      const startSec = parseFlexTimestampSec(rangeMatch[1]);
      const endSec = parseFlexTimestampSec(rangeMatch[2]);
      const inlineText = (rangeMatch[3] || '').trim();
      if (startSec !== null && endSec !== null) {
        if (inlineText) {
          cues.push({
            startSec: Math.max(0, startSec),
            endSec: Math.max(startSec + 0.4, endSec),
            lyric: inlineText,
          });
        } else {
          pendingStart = startSec;
          pendingEnd = endSec;
        }
      }
      continue;
    }

    if (pendingStart !== null && pendingEnd !== null) {
      if (/^\d+$/.test(trimmed)) continue;
      pendingLines.push(trimmed);
    }
  }
  flushPending();

  if (cues.length > 0) {
    return cues;
  }

  // Fallback: single-timestamp lines such as "[00:12.5] Lyric line"
  const singleEntries: Array<{ startSec: number; lyric: string }> = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const singleMatch = trimmed.match(singleTsRe);
    if (!singleMatch) continue;
    const startSec = parseFlexTimestampSec(singleMatch[1]);
    const lyric = singleMatch[2].trim();
    if (startSec !== null && lyric) {
      singleEntries.push({ startSec: Math.max(0, startSec), lyric });
    }
  }

  for (let i = 0; i < singleEntries.length; i++) {
    const cur = singleEntries[i];
    const nextStart = singleEntries[i + 1]?.startSec;
    const endSec =
      typeof nextStart === 'number' && nextStart > cur.startSec + 0.35
        ? Math.min(cur.startSec + 6.5, nextStart - 0.05)
        : cur.startSec + 3.5;
    cues.push({
      startSec: cur.startSec,
      endSec: Math.max(cur.startSec + 0.4, endSec),
      lyric: cur.lyric,
    });
  }

  return cues;
}

async function extractCompactMp3(inputPath: string, outputPath: string): Promise<void> {
  if (!ffmpegPath) {
    throw new Error('FFmpeg binary is not available on the server.');
  }
  await execFileAsync(
    ffmpegPath,
    [
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-b:a',
      '48k',
      '-f',
      'mp3',
      outputPath,
    ],
    { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 }
  );
}

async function probeAudioDurationSec(audioPath: string): Promise<number | null> {
  const probeBin = ffprobeStatic?.path;
  if (!probeBin) return null;
  try {
    const { stdout } = await execFileAsync(
      probeBin,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        audioPath,
      ],
      { timeout: 15_000, maxBuffer: 1024 * 1024 }
    );
    const val = Number(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

async function detectAudioMaxVolumeDb(audioPath: string): Promise<number | null> {
  if (!ffmpegPath) return null;
  try {
    const { stderr } = await execFileAsync(
      ffmpegPath,
      ['-i', audioPath, '-af', 'volumedetect', '-vn', '-f', 'null', '-'],
      { timeout: 25_000, maxBuffer: 2 * 1024 * 1024 }
    );
    const m = stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    if (!m) return null;
    const db = Number(m[1]);
    return Number.isFinite(db) ? db : null;
  } catch {
    return null;
  }
}

function getServerBuildVersion(): string {
  if (process.env.NODE_ENV !== 'production') {
    return 'dev';
  }
  const distDir = path.resolve(APP_ROOT, 'dist');
  const versionJsonPath = path.join(distDir, 'version.json');
  try {
    if (fs.existsSync(versionJsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8')) as {
        version?: string;
      };
      if (typeof parsed.version === 'string' && parsed.version.trim()) {
        return parsed.version.trim();
      }
    }
  } catch {
    // Fallback to index.html mtime
  }
  try {
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      return `prod-${Math.round(fs.statSync(indexPath).mtimeMs).toString(36)}`;
    }
  } catch {
    // Ignore stat errors
  }
  return 'prod';
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && /^https?:\/\//i.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  if (fs.existsSync(BUNDLED_FONTS_DIR)) {
    app.use('/studio-fonts', express.static(BUNDLED_FONTS_DIR, { maxAge: '7d' }));
  }

  app.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ version: getServerBuildVersion() });
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      version: getServerBuildVersion(),
    });
  });

  app.post('/api/translate-lyrics', async (req, res) => {
    try {
      const body = req.body as {
        lines?: Array<{ index?: unknown; text?: unknown }>;
        rawText?: unknown;
        outputMode?: unknown;
        styleNote?: unknown;
      };

      const outputMode: SongOutputMode =
        body?.outputMode === 'dual'
          ? 'dual'
          : body?.outputMode === 'english_only'
          ? 'english_only'
          : 'burmese_only';
      const styleNote =
        typeof body?.styleNote === 'string' ? body.styleNote.trim().slice(0, 300) : undefined;

      let inputLines: LyricInputLine[] = [];
      if (Array.isArray(body?.lines)) {
        inputLines = body.lines
          .slice(0, 400)
          .map((item, idx) => ({
            index: typeof item?.index === 'number' && Number.isInteger(item.index) ? item.index : idx + 1,
            text: typeof item?.text === 'string' ? item.text.trim().slice(0, 500) : '',
          }))
          .filter((item) => item.text.length > 0);
      } else if (typeof body?.rawText === 'string') {
        const raw = body.rawText.slice(0, 30_000);
        inputLines = raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0)
          .slice(0, 400)
          .map((text, idx) => ({ index: idx + 1, text }));
      }

      if (inputLines.length === 0) {
        res.status(400).json({ error: 'ဘာသာပြန်ရန် English သီချင်းစာသား အရင်ထည့်ပေးပါ။' });
        return;
      }

      if (outputMode === 'english_only') {
        res.json({
          translations: inputLines.map((item) => ({
            index: item.index,
            english: item.text,
            burmese: item.text,
            formatted: item.text,
          })),
        });
        return;
      }

      const ai = getGeminiClient();
      const translated = await translateEnglishLinesToBurmese(ai, inputLines, styleNote);
      const formatted = translated.map((item) => ({
        ...item,
        formatted:
          outputMode === 'dual' &&
          hasTranslatableEnglish(item.english) &&
          item.english.trim() !== item.burmese.trim()
            ? `${item.english}\n${item.burmese}`
            : item.burmese,
      }));

      res.json({ translations: formatted });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      res.status(status).json({ error: formatGeminiErrorBurmese(err) });
    }
  });

  app.post('/api/transcribe-translate-song', upload.single('media'), async (req, res) => {
    const uploadedPath = req.file?.path;
    let extractedMp3Path: string | null = null;

    try {
      if (!uploadedPath || !fs.existsSync(uploadedPath)) {
        res.status(400).json({ error: 'ဗီဒီယို သို့မဟုတ် အသံဖိုင် အရင်ရွေးချယ်ပေးပါ။' });
        return;
      }

      const songLanguage: SongLanguageMode =
        req.body?.songLanguage === 'myanmar'
          ? 'myanmar'
          : req.body?.songLanguage === 'english'
          ? 'english'
          : 'auto';
      const outputMode: SongOutputMode =
        req.body?.outputMode === 'dual'
          ? 'dual'
          : req.body?.outputMode === 'english_only'
          ? 'english_only'
          : 'burmese_only';
      const styleNote =
        typeof req.body?.styleNote === 'string'
          ? req.body.styleNote.trim().slice(0, 300)
          : undefined;

      const ai = getGeminiClient();

      // Extract compact 16kHz mono MP3 so even large 4K videos upload cleanly to Gemini
      extractedMp3Path = path.join(TEMP_UPLOAD_DIR, `${crypto.randomUUID()}.mp3`);
      let audioPath = extractedMp3Path;
      let audioMime = 'audio/mp3';
      try {
        await extractCompactMp3(uploadedPath, extractedMp3Path);
      } catch {
        // Fallback directly if input is already a compact audio file
        const stat = fs.statSync(uploadedPath);
        if ((req.file?.mimetype || '').startsWith('audio/') && stat.size <= 15 * 1024 * 1024) {
          audioPath = uploadedPath;
          audioMime = req.file?.mimetype || 'audio/mp3';
        } else {
          throw new Error(
            'ဗီဒီယိုထဲမှ အသံဖိုင် ထုတ်ယူ၍မရပါ။ အသံပါသော MP4 / MP3 ဖိုင်ဖြင့် စမ်းကြည့်ပေးပါ။'
          );
        }
      }

      req.setTimeout(300_000);
      res.setTimeout(300_000);

      const audioBuffer = fs.readFileSync(audioPath);
      if (audioBuffer.length === 0) {
        throw new Error('ဗီဒီယိုထဲတွင် အသံလမ်းကြောင်း (Audio) မပါဝင်ပါ။');
      }
      if (audioBuffer.length > 18 * 1024 * 1024) {
        throw new Error('သီချင်းဖိုင် အလွန်ရှည်နေပါသည် (18 MB ထက် ကျော်လွန်နေပါသည်)။');
      }

      const [audioDurationSec, maxVolumeDb] = await Promise.all([
        probeAudioDurationSec(audioPath),
        detectAudioMaxVolumeDb(audioPath),
      ]);

      if (maxVolumeDb !== null && maxVolumeDb < -60) {
        throw new Error('ဗီဒီယို/အသံဖိုင်ထဲတွင် အသံ (Audio) မပါဝင်ပါ (Silent Audio)။');
      }

      const audioPart = {
        inlineData: {
          mimeType: audioMime,
          data: audioBuffer.toString('base64'),
        },
      };

      const durationHint =
        audioDurationSec !== null
          ? `The actual audio duration is ${audioDurationSec.toFixed(1)} seconds. Every startSec and endSec MUST be within 0.0 to ${audioDurationSec.toFixed(1)} seconds.`
          : '';

      const transcribeSystemInstruction =
        songLanguage === 'myanmar'
          ? [
              'You are an expert Myanmar (Burmese) music lyric transcriber and vocal timestamp aligner.',
              'Listen carefully to the Myanmar singing vocals actually present in the audio and transcribe every sung lyric line accurately in standard Myanmar Unicode UTF-8 (never Zawgyi).',
              'Provide exact startSec and endSec (numbers in seconds) within the actual audio duration.',
              durationHint,
              'Include repeated choruses and intro/outro vocals. Skip purely instrumental gaps. Do not translate Burmese lyrics into English.',
              'NEVER invent or recall lyrics from memory if the audio is silent or instrumental; if no singing vocals are heard, return [].',
              styleNote ? `Helpful song context: ${styleNote}` : '',
            ]
              .filter(Boolean)
              .join(' ')
          : songLanguage === 'english'
          ? [
              'You are an expert English song lyric transcriber and vocal timestamp aligner.',
              'Listen carefully to the English singing vocals actually present in the audio and transcribe every sung lyric line accurately in English.',
              'Provide exact startSec and endSec (numbers in seconds) within the actual audio duration.',
              durationHint,
              'Include repeated choruses and intro/outro vocals. Skip purely instrumental gaps. Do not translate yet.',
              'NEVER invent or recall lyrics from memory if the audio is silent or instrumental; if no singing vocals are heard, return [].',
              styleNote ? `Helpful song context: ${styleNote}` : '',
            ]
              .filter(Boolean)
              .join(' ')
          : [
              'You are an expert bilingual (Myanmar/Burmese and English) song lyric transcriber and vocal timestamp aligner.',
              'Detect the sung language(s) actually heard in the audio and transcribe every sung lyric line in its original sung language: standard Myanmar Unicode UTF-8 (never Zawgyi) for Burmese vocals, and English for English vocals.',
              'Provide exact startSec and endSec (numbers in seconds) within the actual audio duration.',
              durationHint,
              'Include repeated choruses and intro/outro vocals. Skip purely instrumental gaps.',
              'NEVER invent or recall lyrics from memory if the audio is silent or instrumental; if no singing vocals are heard, return [].',
              styleNote ? `Helpful song context: ${styleNote}` : '',
            ]
              .filter(Boolean)
              .join(' ');

      const transcribeUserPrompt =
        songLanguage === 'myanmar'
          ? 'Listen to this Myanmar song audio and return a JSON array of every sung Myanmar lyric line with accurate startSec, endSec, and lyric (Myanmar Unicode UTF-8).'
          : songLanguage === 'english'
          ? 'Listen to this English song audio and return a JSON array of every sung English lyric line with accurate startSec, endSec, and lyric.'
          : 'Listen to this song audio and return a JSON array of every sung lyric line in its original sung language (Myanmar Unicode UTF-8 or English) with accurate startSec, endSec, and lyric.';

      // Step 1: Transcribe vocals with exact timestamps directly using gemini-4-hydrogen
      const transcribeResp = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              audioPart,
              {
                text: transcribeUserPrompt,
              },
            ],
          },
          config: {
            systemInstruction: transcribeSystemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  startSec: {
                    type: Type.NUMBER,
                    description: 'Start timestamp of the sung lyric line in seconds.',
                  },
                  endSec: {
                    type: Type.NUMBER,
                    description: 'End timestamp of the sung lyric line in seconds.',
                  },
                  lyric: {
                    type: Type.STRING,
                    description: 'Exact sung lyric line in Myanmar Unicode UTF-8 or English.',
                  },
                },
                required: ['startSec', 'endSec', 'lyric'],
              },
            },
          },
        })
      );

      const transcriptText = (transcribeResp.text ?? '').trim();
      if (!transcriptText) {
        throw new Error('သီချင်းထဲမှ စာသားများကို ဖတ်ယူ၍မရပါ။');
      }

      let timedCues: TimedLyricCue[] = [];
      try {
        const cleanedJson = transcriptText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const parsedJson = JSON.parse(cleanedJson) as Array<{
          startSec?: number;
          endSec?: number;
          lyric?: string;
        }>;
        if (Array.isArray(parsedJson)) {
          timedCues = parsedJson
            .filter(
              (c) =>
                typeof c.startSec === 'number' &&
                Number.isFinite(c.startSec) &&
                typeof c.endSec === 'number' &&
                Number.isFinite(c.endSec) &&
                typeof c.lyric === 'string' &&
                c.lyric.trim().length > 0
            )
            .map((c) => ({
              startSec: Math.max(0, c.startSec as number),
              endSec: Math.max((c.startSec as number) + 0.4, c.endSec as number),
              lyric: (c.lyric as string).trim(),
            }));
        }
      } catch {
        timedCues = parseTimestampedTranscript(transcriptText);
      }

      if (audioDurationSec !== null) {
        timedCues = timedCues
          .filter((c) => c.startSec < audioDurationSec + 0.5)
          .map((c) => ({
            ...c,
            endSec: Math.min(audioDurationSec + 0.5, Math.max(c.startSec + 0.3, c.endSec)),
          }));
      }

      if (timedCues.length === 0) {
        throw new Error('သီချင်းထဲတွင် သီဆိုထားသော စာသား (Vocals) မတွေ့ရှိပါ။');
      }

      timedCues.sort((a, b) => a.startSec - b.startSec);

      // Step 2: Determine which lines need EN -> MY translation (skip for Myanmar lyrics or english_only mode)
      const shouldTranslateIndices: number[] = [];
      for (let i = 0; i < timedCues.length; i++) {
        const lineText = timedCues[i].lyric;
        if (
          outputMode !== 'english_only' &&
          songLanguage !== 'myanmar' &&
          hasTranslatableEnglish(lineText)
        ) {
          shouldTranslateIndices.push(i);
        }
      }

      const translatedMap = new Map<number, string>();
      if (shouldTranslateIndices.length > 0) {
        const linesToTranslate = shouldTranslateIndices.map((cueIdx) => ({
          index: cueIdx + 1,
          text: timedCues[cueIdx].lyric,
        }));
        const translated = await translateEnglishLinesToBurmese(
          ai,
          linesToTranslate,
          styleNote
        );
        for (const item of translated) {
          translatedMap.set(item.index - 1, item.burmese);
        }
      }

      const myCount = timedCues.filter((c) => isPredominantlyMyanmar(c.lyric)).length;
      const enCount = timedCues.filter((c) => hasTranslatableEnglish(c.lyric)).length;
      const detectedLanguage: 'myanmar' | 'english' | 'mixed' =
        songLanguage === 'myanmar'
          ? 'myanmar'
          : songLanguage === 'english'
          ? 'english'
          : myCount > 0 && enCount > 0
          ? 'mixed'
          : myCount >= enCount
          ? 'myanmar'
          : 'english';

      const finalCues = timedCues.map((cue, idx) => {
        const translatedBurmese = translatedMap.get(idx);
        const isMyanmarLine = isPredominantlyMyanmar(cue.lyric);
        let text = cue.lyric;
        let burmese = cue.lyric;

        if (!isMyanmarLine && outputMode !== 'english_only' && translatedBurmese) {
          burmese = translatedBurmese;
          text =
            outputMode === 'dual' && cue.lyric.trim() !== burmese.trim()
              ? `${cue.lyric}\n${burmese}`
              : burmese;
        }

        return {
          index: idx + 1,
          startSec: cue.startSec,
          endSec: cue.endSec,
          startTimestamp: formatSecToSrt(cue.startSec),
          endTimestamp: formatSecToSrt(cue.endSec),
          english: cue.lyric,
          burmese,
          text,
        };
      });

      const srt = finalCues
        .map(
          (c) => `${c.index}\n${c.startTimestamp} --> ${c.endTimestamp}\n${c.text}`
        )
        .join('\n\n');

      res.json({ srt, cues: finalCues, detectedLanguage });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      res.status(status).json({ error: formatGeminiErrorBurmese(err) });
    } finally {
      if (uploadedPath && fs.existsSync(uploadedPath)) {
        fs.unlink(uploadedPath, () => {});
      }
      if (extractedMp3Path && fs.existsSync(extractedMp3Path)) {
        fs.unlink(extractedMp3Path, () => {});
      }
    }
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: 'ဖိုင်အရွယ်အစား 150 MB ထက် ကျော်လွန်နေပါသည်။ ပိုသေးသော Video/Audio ဖိုင်ဖြင့် စမ်းကြည့်ပေးပါ။',
          });
          return;
        }
        res.status(400).json({ error: 'ဖိုင်တင်သွင်းမှု ပုံစံ မမှန်ကန်ပါ။' });
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Server တောင်းဆိုမှု မအောင်မြင်ပါ။';
      res.status(400).json({ error: message });
    }
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API route မတွေ့ရှိပါ (404)။ App ကို Refresh လုပ်ပြီး ထပ်မံစမ်းကြည့်ပေးပါ။',
    });
  });

  app.get('/dev-sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.send(`
      self.addEventListener('install', () => { self.skipWaiting(); });
      self.addEventListener('activate', (event) => {
        event.waitUntil((async () => {
          try {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          } catch {}
          try {
            await self.registration.unregister();
          } catch {}
          try {
            const clients = await self.clients.matchAll({ type: 'window' });
            for (const c of clients) { c.navigate(c.url); }
          } catch {}
        })());
      });
    `);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(APP_ROOT, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('version.json') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (
            filePath.endsWith('apple-touch-icon.png') ||
            filePath.endsWith('pwa-192x192.png') ||
            filePath.endsWith('pwa-512x512.png') ||
            filePath.endsWith('pwa-maskable-512x512.png')
          ) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Myanmar MV Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
