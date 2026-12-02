import React, { useEffect, useState } from 'react';
import {
  Check,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  ImagePlus,
  Languages,
  Maximize2,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  isEmbeddedIframe,
  isInAppBrowser,
  triggerBlobDownload,
} from '../lib/api';
import {
  translateSongLyricsApi,
  type SongLanguageMode,
  type SongTranslationOutputMode,
} from '../lib/songTranslateApi';
import {
  formatSecondsToSrt,
  formatTimecodeDisplay,
  offsetSrtCues,
  parseFlexInputTime,
  parseSrt,
  serializeSrt,
  type SrtCue,
} from '../lib/srt';
import {
  COLOR_PRESETS,
  CREATOR_FACEBOOK_URL,
  LOGO_POSITIONS,
  MYANMAR_FONTS,
  SUBTITLE_ANIMATIONS,
  SUBTITLE_COLORS,
  SUBTITLE_POSITIONS,
  TEXT_LOGO_ANIMATIONS,
  VIDEO_ASPECT_PRESETS,
  VIDEO_FIT_MODES,
  type LogoOverlayConfig,
  type RenderResult,
  type StudioToolId,
  type SubtitleAnimationId,
  type SubtitleColorId,
  type SubtitlePositionId,
  type TextLogoConfig,
  type UploadedLogoMeta,
  type VideoAspectId,
  type VideoFitModeId,
} from '../lib/studioTypes';
import { LogoStudioPanel } from './LogoStudioPanel';

interface TimecodeSlotInputProps {
  seconds: number;
  ariaLabel: string;
  onCommit: (nextSeconds: number) => void;
}

const TimecodeSlotInput: React.FC<TimecodeSlotInputProps> = ({
  seconds,
  ariaLabel,
  onCommit,
}) => {
  const [text, setText] = useState(() => formatTimecodeDisplay(seconds));

  useEffect(() => {
    setText(formatTimecodeDisplay(seconds));
  }, [seconds]);

  const commit = () => {
    const parsed = parseFlexInputTime(text);
    if (parsed !== null && parsed >= 0) {
      onCommit(parsed);
      setText(formatTimecodeDisplay(parsed));
    } else {
      setText(formatTimecodeDisplay(seconds));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
          e.currentTarget.blur();
        }
      }}
      className="w-full min-w-0 h-8 px-2 rounded-md bg-zinc-900 border border-zinc-800 font-mono text-[11px] tabular-nums text-zinc-100 focus:outline-none focus:border-amber-500/70"
    />
  );
};

interface CueTextSlotInputProps {
  value: string;
  onChangeText: (nextText: string) => void;
}

const CueTextSlotInput: React.FC<CueTextSlotInputProps> = ({
  value,
  onChangeText,
}) => {
  const [localText, setLocalText] = useState(value);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setLocalText(value);
    }
  }, [value, isFocused]);

  return (
    <textarea
      rows={localText.includes('\n') ? 2 : 1}
      value={localText}
      onFocus={() => setIsFocused(true)}
      onBlur={() => {
        setIsFocused(false);
        const trimmed = localText.trim();
        if (trimmed && trimmed !== value) {
          onChangeText(trimmed);
        } else {
          setLocalText(value);
        }
      }}
      onChange={(e) => {
        const nextVal = e.target.value;
        setLocalText(nextVal);
        if (nextVal.trim()) {
          onChangeText(nextVal);
        }
      }}
      className="w-full rounded-md bg-zinc-900/70 border border-zinc-800/80 px-2.5 py-1.5 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-amber-500/70 resize-none leading-snug"
    />
  );
};

interface StudioToolDeckProps {
  hasVideo: boolean;
  hasLocalVideo?: boolean;
  openToolId: StudioToolId | null;
  onToggleTool: (toolId: StudioToolId) => void;
  onOpenTool: (toolId: StudioToolId) => void;

  // Tool 1: Song Lyrics In/Out, SRT Editor & EN->MY Translation
  srtText: string;
  onChangeSrtText: (text: string) => void;
  cues: SrtCue[];
  currentTime: number;
  onSeekTo: (seconds: number) => void;
  isTranslatingSong: boolean;
  translateError: string | null;
  onClearTranslateError: () => void;
  onTranslateVideoToBurmese: (
    songLanguage: SongLanguageMode,
    outputMode: SongTranslationOutputMode,
    styleNote?: string
  ) => Promise<boolean>;
  onTranslateExistingCuesToBurmese: (
    outputMode: SongTranslationOutputMode,
    styleNote?: string
  ) => Promise<boolean>;

  // Tool 2: Color Grading
  colorPresetId: string;
  onChangeColorPreset: (id: string) => void;
  brightness: number;
  onChangeBrightness: (val: number) => void;
  contrast: number;
  onChangeContrast: (val: number) => void;
  saturation: number;
  onChangeSaturation: (val: number) => void;
  onResetAdjustments: () => void;

  // Tool 3: 10 Myanmar Fonts & Subtitle Style
  fontName: string;
  onChangeFontName: (name: string) => void;
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  textColorId: SubtitleColorId;
  onChangeTextColor: (colorId: SubtitleColorId) => void;
  positionId: SubtitlePositionId;
  onChangePosition: (posId: SubtitlePositionId) => void;
  subtitleX: number;
  subtitleY: number;
  onChangeSubtitlePosition: (xPct: number, yPct: number) => void;
  onShowPositionGuide: () => void;
  subtitleAnimation: SubtitleAnimationId;
  onChangeSubtitleAnimation: (anim: SubtitleAnimationId) => void;

  // Tool 4: Custom Logo / Animated Text Logo
  logoMeta: UploadedLogoMeta | null;
  logoConfig: LogoOverlayConfig;
  textLogoConfig: TextLogoConfig;
  isUploadingLogo: boolean;
  logoError: string | null;
  onUploadLogoFile: (file: File) => void;
  onChangeLogoConfig: (next: LogoOverlayConfig) => void;
  onChangeTextLogoConfig: (next: TextLogoConfig) => void;
  onRemoveLogo: () => void;

  // Tool 5: Video Size / Aspect Ratio (TikTok / YouTube)
  videoAspectId: VideoAspectId;
  onChangeVideoAspect: (id: VideoAspectId) => void;
  videoFitMode: VideoFitModeId;
  onChangeVideoFitMode: (mode: VideoFitModeId) => void;

  // Export & Download
  isRendering: boolean;
  renderProgress?: number | null;
  isDownloadingMp4: boolean;
  downloadProgress?: number | null;
  renderError: string | null;
  renderResult: RenderResult | null;
  onRenderVideo: () => void;
  onDownloadMp4: () => void;
  onShareMp4?: () => void;
  canShareMp4?: boolean;
  onDownloadSrt: () => void;
  onPreviewRendered: () => void;
}

export const StudioToolDeck: React.FC<StudioToolDeckProps> = ({
  hasVideo,
  hasLocalVideo = false,
  openToolId,
  onToggleTool,
  onOpenTool,
  srtText,
  onChangeSrtText,
  cues,
  currentTime,
  onSeekTo,
  isTranslatingSong,
  translateError,
  onClearTranslateError,
  onTranslateVideoToBurmese,
  onTranslateExistingCuesToBurmese,
  colorPresetId,
  onChangeColorPreset,
  brightness,
  onChangeBrightness,
  contrast,
  onChangeContrast,
  saturation,
  onChangeSaturation,
  onResetAdjustments,
  fontName,
  onChangeFontName,
  fontSize,
  onChangeFontSize,
  textColorId,
  onChangeTextColor,
  positionId,
  onChangePosition,
  subtitleX,
  subtitleY,
  onChangeSubtitlePosition,
  onShowPositionGuide,
  subtitleAnimation,
  onChangeSubtitleAnimation,
  logoMeta,
  logoConfig,
  textLogoConfig,
  isUploadingLogo,
  logoError,
  onUploadLogoFile,
  onChangeLogoConfig,
  onChangeTextLogoConfig,
  onRemoveLogo,
  videoAspectId,
  onChangeVideoAspect,
  videoFitMode,
  onChangeVideoFitMode,
  isRendering,
  renderProgress = null,
  isDownloadingMp4,
  downloadProgress,
  renderError,
  renderResult,
  onRenderVideo,
  onDownloadMp4,
  onShareMp4,
  canShareMp4,
  onDownloadSrt,
  onPreviewRendered,
}) => {
  const [editorTab, setEditorTab] = useState<'cues' | 'translate' | 'raw'>('cues');
  const [draftStartInput, setDraftStartInput] = useState('00:00.0');
  const [draftEndInput, setDraftEndInput] = useState('');
  const [draftText, setDraftText] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);

  const [songLanguage, setSongLanguage] = useState<SongLanguageMode>('auto');
  const [translateOutputMode, setTranslateOutputMode] =
    useState<SongTranslationOutputMode>('burmese_only');
  const [translateStyleNote, setTranslateStyleNote] = useState('');
  const [englishLyricsInput, setEnglishLyricsInput] = useState('');
  const [translatedLyricsOutput, setTranslatedLyricsOutput] = useState('');
  const [translatedSrtCandidate, setTranslatedSrtCandidate] = useState<string | null>(null);
  const [isTranslatingLyricsText, setIsTranslatingLyricsText] = useState(false);
  const [lyricsTextError, setLyricsTextError] = useState<string | null>(null);
  const [copiedLyrics, setCopiedLyrics] = useState(false);

  const activePresetLabel =
    COLOR_PRESETS.find((p) => p.id === colorPresetId)?.label ?? 'Original';
  const activeFontSpec =
    MYANMAR_FONTS.find((f) => f.fontFamily === fontName) ?? MYANMAR_FONTS[0];
  const activeColorSpec = SUBTITLE_COLORS[textColorId] ?? SUBTITLE_COLORS.rainbow;
  const activePosLabel =
    positionId === 'custom'
      ? `စိတ်ကြိုက် (${subtitleY}%)`
      : SUBTITLE_POSITIONS[positionId].shortMy;
  const activeAnimLabel =
    SUBTITLE_ANIMATIONS.find((a) => a.id === subtitleAnimation)?.shortMy ?? 'တစ်လုံးချင်း ခုန်ဖောက်';
  const activeLogoPosLabel =
    logoConfig.position === 'custom'
      ? `${logoConfig.xPct}%,${logoConfig.yPct}%`
      : LOGO_POSITIONS.find((p) => p.id === logoConfig.position)?.labelMy ?? 'ညာအပေါ်';
  const activeTextLogoAnimShort =
    TEXT_LOGO_ANIMATIONS.find((a) => a.id === textLogoConfig.animationId)?.shortMy ?? 'လှိုင်းတွန့်';
  const hasActiveTextLogo =
    textLogoConfig.enabled && textLogoConfig.text.trim().length > 0;
  const activeAspectSpec =
    VIDEO_ASPECT_PRESETS.find((a) => a.id === videoAspectId) ?? VIDEO_ASPECT_PRESETS[0];
  const isColorModified = brightness !== 0 || contrast !== 1 || saturation !== 1;

  const commitCueList = (nextCues: SrtCue[]) => {
    const sorted = [...nextCues]
      .sort((a, b) => a.startSec - b.startSec)
      .map((cue, idx) => {
        const startSec = Math.max(0, cue.startSec);
        const endSec = Math.max(startSec + 0.2, cue.endSec);
        return {
          ...cue,
          index: idx + 1,
          startSec,
          endSec,
          startTimestamp: formatSecondsToSrt(startSec),
          endTimestamp: formatSecondsToSrt(endSec),
        };
      });
    onChangeSrtText(serializeSrt(sorted));
  };

  const handleAddLyricCue = () => {
    const cleanText = draftText.trim();
    if (!cleanText) {
      setDraftError('သီချင်းစာသား အရင်ရိုက်ထည့်ပေးပါ။');
      return;
    }

    const parsedStart = parseFlexInputTime(draftStartInput);
    if (parsedStart === null) {
      setDraftError('အဝင်အချိန် (In) ပုံစံ မမှန်ပါ (ဥပမာ 00:12.5)။');
      return;
    }

    const startSec = Math.max(0, parsedStart);
    let endSec = startSec + 3.0;
    const endTrimmed = draftEndInput.trim();
    if (endTrimmed) {
      const parsedEnd = parseFlexInputTime(endTrimmed);
      if (parsedEnd === null) {
        setDraftError('အထွက်အချိန် (Out) ပုံစံ မမှန်ပါ (ဥပမာ 00:16.0)။');
        return;
      }
      endSec = Math.max(startSec + 0.3, parsedEnd);
    }

    const nextCue: SrtCue = {
      index: cues.length + 1,
      startSec,
      endSec,
      startTimestamp: formatSecondsToSrt(startSec),
      endTimestamp: formatSecondsToSrt(endSec),
      text: cleanText,
    };

    commitCueList([...cues, nextCue]);
    setDraftText('');
    setDraftError(null);
    setDraftStartInput(formatTimecodeDisplay(endSec));
    setDraftEndInput('');
  };

  const handleCueTextChange = (idx: number, nextText: string) => {
    const nextCues = cues.map((cue, i) =>
      i === idx ? { ...cue, text: nextText } : cue
    );
    onChangeSrtText(serializeSrt(nextCues));
  };

  const handleCueTimeChange = (
    idx: number,
    edge: 'start' | 'end',
    sec: number
  ) => {
    if (!Number.isFinite(sec)) return;
    const nextCues = cues.map((cue, i) => {
      if (i !== idx) return cue;
      if (edge === 'start') {
        const startSec = Math.max(0, sec);
        const endSec = Math.max(startSec + 0.25, cue.endSec);
        return { ...cue, startSec, endSec };
      }
      const endSec = Math.max(cue.startSec + 0.25, sec);
      return { ...cue, endSec };
    });
    commitCueList(nextCues);
  };

  const handleDeleteCue = (idx: number) => {
    commitCueList(cues.filter((_, i) => i !== idx));
  };

  const handleShiftTiming = (deltaSec: number) => {
    if (cues.length === 0) return;
    onChangeSrtText(serializeSrt(offsetSrtCues(cues, deltaSec)));
  };

  const handleDownloadDraftSrt = () => {
    if (!srtText.trim()) return;
    const blob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, 'myanmar-mv-lyrics.srt');
  };

  const handleTranslatePastedLyrics = async () => {
    const raw = englishLyricsInput.trim();
    if (!raw) {
      setLyricsTextError('ဘာသာပြန်ရန် English သီချင်းစာသား အရင်ထည့်ပေးပါ။');
      return;
    }

    setLyricsTextError(null);
    setIsTranslatingLyricsText(true);
    try {
      const pasteMode =
        translateOutputMode === 'english_only' ? 'burmese_only' : translateOutputMode;
      const parsedSrtCues = parseSrt(raw);
      if (parsedSrtCues.length > 0) {
        const translations = await translateSongLyricsApi({
          lines: parsedSrtCues.map((c, idx) => ({ index: idx + 1, text: c.text })),
          outputMode: pasteMode,
          styleNote: translateStyleNote.trim() || undefined,
        });
        const nextCues = parsedSrtCues.map((cue, idx) => ({
          ...cue,
          text: translations[idx]?.formatted || cue.text,
        }));
        const nextSrt = serializeSrt(nextCues);
        setTranslatedSrtCandidate(nextSrt);
        setTranslatedLyricsOutput(
          translations.map((t) => t.formatted).join('\n')
        );
      } else {
        const translations = await translateSongLyricsApi({
          rawText: raw,
          outputMode: pasteMode,
          styleNote: translateStyleNote.trim() || undefined,
        });
        const plainOutput = translations.map((t) => t.formatted).join('\n');
        setTranslatedLyricsOutput(plainOutput);

        // Build sequential In/Out cues so user can send lyrics directly to the video timeline
        let cursorSec = 0;
        const seqCues: SrtCue[] = translations.map((t, idx) => {
          const startSec = cursorSec;
          const endSec = startSec + 3.2;
          cursorSec = endSec;
          return {
            index: idx + 1,
            startSec,
            endSec,
            startTimestamp: formatSecondsToSrt(startSec),
            endTimestamp: formatSecondsToSrt(endSec),
            text: t.formatted,
          };
        });
        setTranslatedSrtCandidate(seqCues.length > 0 ? serializeSrt(seqCues) : null);
      }
    } catch (err) {
      setLyricsTextError(
        err instanceof Error ? err.message : 'ဘာသာပြန်ရာတွင် အမှားဖြစ်ပွားပါသည်။'
      );
    } finally {
      setIsTranslatingLyricsText(false);
    }
  };

  const handleCopyTranslatedLyrics = async () => {
    if (!translatedLyricsOutput.trim()) return;
    try {
      await navigator.clipboard.writeText(translatedLyricsOutput);
      setCopiedLyrics(true);
      setTimeout(() => setCopiedLyrics(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleApplyTranslatedLyricsToCues = () => {
    if (!translatedSrtCandidate) return;
    onChangeSrtText(translatedSrtCandidate);
    setEditorTab('cues');
  };

  const handleRunVideoTranslation = async () => {
    const effectiveOutputMode: SongTranslationOutputMode =
      songLanguage === 'myanmar' ? 'burmese_only' : translateOutputMode;
    const ok = await onTranslateVideoToBurmese(
      songLanguage,
      effectiveOutputMode,
      translateStyleNote.trim() || undefined
    );
    if (ok) {
      setEditorTab('cues');
    }
  };

  const toolDockItems: Array<{
    id: StudioToolId;
    label: string;
    fullTitle: string;
    summary: string;
    icon: React.ReactNode;
    badgeDot?: boolean;
  }> = [
    {
      id: 'srt_editor',
      label: 'စာတန်း/ပြန်',
      fullTitle: '၁။ မြန်မာ & English သီချင်းစာတန်း / EN→MY ဘာသာပြန်',
      summary:
        cues.length > 0
          ? `${cues.length} ကြောင်း · မြန်မာ / English စာတန်း & အဝင်/အထွက်`
          : 'မြန်မာ & English သီချင်းစာတန်းထိုး · အဝင်/အထွက် ထည့်ရန်',
      icon: <FileText className="w-5 h-5" />,
      badgeDot: cues.length > 0,
    },
    {
      id: 'color',
      label: 'အရောင်',
      fullTitle: '၂။ ကာလာပြောင်း (Color Grading)',
      summary: `${activePresetLabel}${isColorModified ? ' · Custom' : ''}`,
      icon: <Sliders className="w-5 h-5" />,
      badgeDot: colorPresetId !== 'original' || isColorModified,
    },
    {
      id: 'subtitle_style',
      label: 'ဖောင့်',
      fullTitle: '၃။ မြန်မာဖောင့် ၁၀ မျိုး & စာတန်းဒီဇိုင်း',
      summary: `${activeFontSpec.label} · ${activeColorSpec.labelMy.split(' ')[0]} · ${activeAnimLabel}`,
      icon: <Type className="w-5 h-5" />,
    },
    {
      id: 'logo',
      label: 'Logo',
      fullTitle: '၄။ စိတ်ကြိုက် Logo / Animated စာသား Logo',
      summary: hasActiveTextLogo
        ? `"${textLogoConfig.text.trim()}" · ${activeTextLogoAnimShort}`
        : logoMeta && logoConfig.enabled
        ? `ပုံ Logo · ${activeLogoPosLabel}`
        : 'Logo ပုံ သို့မဟုတ် စာလုံးလှုပ် Logo ထည့်ရန်',
      icon: <ImagePlus className="w-5 h-5" />,
      badgeDot: Boolean(hasActiveTextLogo || (logoMeta && logoConfig.enabled)),
    },
    {
      id: 'video_size',
      label: 'အချိုး',
      fullTitle: '၅။ ဗီဒီယိုဆိုဒ် (TikTok / YouTube)',
      summary:
        videoAspectId === 'original'
          ? 'Original (မူရင်းဆိုဒ်အတိုင်း)'
          : `${activeAspectSpec.shortMy} · ${
              videoFitMode === 'blur_fit' ? 'Blur Fit' : 'Full Crop'
            }`,
      icon: <Maximize2 className="w-5 h-5" />,
      badgeDot: videoAspectId !== 'original',
    },
    {
      id: 'export',
      label: 'Export Video',
      fullTitle: 'ဗီဒီယို ထုတ်ယူမည် & Download',
      summary: renderResult
        ? `Ready · ${renderResult.filename}`
        : `${activeAspectSpec.shortMy} · ${activePresetLabel} · ${cues.length} cues`,
      icon: <Clapperboard className="w-5 h-5" />,
      badgeDot: Boolean(renderResult),
    },
  ];

  const activeToolMeta = toolDockItems.find((t) => t.id === openToolId) ?? null;

  return (
    <aside
      aria-label="Studio Tools"
      className="border border-slate-800/80 bg-[#0B101B] rounded-2xl overflow-hidden flex flex-col"
    >
      {/* Horizontal Icon Tool Strip with Flowing Luminous Light Effects */}
      <div className="relative overflow-hidden border-b border-slate-800/80 bg-[#080C15]">
        {/* Top flowing multi-color light ribbon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 right-0 h-[2px] overflow-hidden z-20"
        >
          <div className="h-full mv-toolstrip-ribbon" />
        </div>

        {/* Sweeping aurora glow sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden z-0"
        >
          <div className="w-[140%] h-full mv-toolstrip-aurora" />
        </div>

        {/* Bottom hairline light flow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 right-0 h-[1px] overflow-hidden opacity-75 z-20"
        >
          <div className="h-full mv-toolstrip-ribbon" />
        </div>

        <div className="relative z-10 px-2.5 py-2.5 flex items-center gap-1.5 overflow-x-auto studio-no-scrollbar">
          {toolDockItems.map((item, idx) => {
            const isOpen = openToolId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isOpen}
                onClick={() => onToggleTool(item.id)}
                className={`min-w-[68px] min-h-[58px] px-2.5 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all duration-150 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isOpen
                    ? 'mv-tool-active-glow bg-gradient-to-b from-sky-500/25 via-blue-600/20 to-indigo-600/15 border-sky-400/75 text-white'
                    : 'bg-slate-900/35 border-slate-800/50 hover:bg-slate-800/70 hover:border-sky-500/40 text-slate-200 hover:text-white'
                }`}
              >
                <span
                  style={!isOpen ? { animationDelay: `${idx * 180}ms` } : undefined}
                  className={
                    isOpen
                      ? 'text-sky-300'
                      : 'text-sky-300/90 mv-tool-icon-pulse'
                  }
                >
                  {item.icon}
                </span>
                <span className="text-[11px] font-medium whitespace-nowrap leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tool Panel Header */}
      {activeToolMeta ? (
        <div className="px-4 py-3 border-b border-slate-800/70 bg-[#0D1320] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
              {activeToolMeta.fullTitle}
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {activeToolMeta.summary}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToggleTool(activeToolMeta.id)}
            aria-label="Close active tool"
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>ပိတ်မည်</span>
          </button>
        </div>
      ) : (
        <div className="px-4 py-3 border-b border-slate-800/70 bg-[#0D1320] flex items-center justify-between gap-2">
          <p className="text-xs text-slate-400">
            အပေါ်မှ Tool Icon တစ်ခုကို နှိပ်၍ စတင်တည်းဖြတ်ပါ
          </p>
          <button
            type="button"
            onClick={() => onOpenTool('srt_editor')}
            className="px-3 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer hover:bg-blue-600/30"
          >
            စာတန်းထည့်မည်
          </button>
        </div>
      )}

      {/* Single Active Tool Content Panel */}
      <div>
        {/* TOOL 1: Song Lyrics In/Out, SRT Editor & EN->MY Translation */}
        {openToolId === 'srt_editor' && (
          <div className="px-4 py-4 space-y-3 bg-[#090D16]/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center p-0.5 rounded-md bg-[#090B0E] border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setEditorTab('cues')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      editorTab === 'cues'
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    အဝင်/အထွက် ({cues.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearTranslateError();
                      setEditorTab('translate');
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                      editorTab === 'translate'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Languages className="w-3 h-3" />
                    <span>Auto စာတန်း / EN→MY</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorTab('raw')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      editorTab === 'raw'
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Raw .srt
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {cues.length > 0 && (
                    <div className="flex items-center p-0.5 rounded-md bg-[#090B0E] border border-zinc-800">
                      <button
                        type="button"
                        onClick={() => handleShiftTiming(-0.5)}
                        title="စာတန်းအားလုံး 0.5s ရှေ့တိုးမည်"
                        className="px-2 py-1 text-xs font-mono tabular-nums text-zinc-300 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        -0.5s
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShiftTiming(0.5)}
                        title="စာတန်းအားလုံး 0.5s နောက်ဆုတ်မည်"
                        className="px-2 py-1 text-xs font-mono tabular-nums text-zinc-300 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        +0.5s
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!srtText.trim()}
                    onClick={handleDownloadDraftSrt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[#090B0E] border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save .srt</span>
                  </button>

                  {srtText.trim() && (
                    <button
                      type="button"
                      onClick={() => onChangeSrtText('')}
                      title="စာတန်းအားလုံး ဖျက်မည်"
                      className="inline-flex items-center px-2 py-1 text-xs rounded-md bg-[#090B0E] border border-zinc-800 text-zinc-400 hover:text-red-300 hover:border-red-900/60 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {editorTab === 'translate' ? (
                <div className="space-y-3">
                  {/* Song Language & Subtitle Mode Selector */}
                  <div className="p-3 rounded-xl bg-[#090B0E] border border-zinc-800 space-y-2.5">
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-zinc-300 block">
                        သီချင်းဘာသာစကား ရွေးချယ်ရန်
                      </span>
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-zinc-900 border border-zinc-800">
                        <button
                          type="button"
                          onClick={() => setSongLanguage('auto')}
                          className={`px-1.5 py-1.5 text-[10.5px] sm:text-[11px] font-medium rounded-md transition-colors cursor-pointer leading-tight text-center ${
                            songLanguage === 'auto'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          အလိုအလျောက်
                        </button>
                        <button
                          type="button"
                          onClick={() => setSongLanguage('myanmar')}
                          className={`px-1.5 py-1.5 text-[10.5px] sm:text-[11px] font-medium rounded-md transition-colors cursor-pointer leading-tight text-center ${
                            songLanguage === 'myanmar'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          မြန်မာသီချင်း
                        </button>
                        <button
                          type="button"
                          onClick={() => setSongLanguage('english')}
                          className={`px-1.5 py-1.5 text-[10.5px] sm:text-[11px] font-medium rounded-md transition-colors cursor-pointer leading-tight text-center ${
                            songLanguage === 'english'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          English သီချင်း
                        </button>
                      </div>
                    </div>

                    {songLanguage === 'myanmar' ? (
                      <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-md px-2.5 py-1.5">
                        မြန်မာသီချင်းအတွက် မြန်မာ Unicode စာတန်းများကို အဝင်/အထွက် အချိန်နှင့်တကွ ထုတ်ပေးပါမည်။
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        <span className="text-xs font-medium text-zinc-300 block">
                          English သီချင်း စာတန်းထုတ်ပုံစံ
                        </span>
                        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-zinc-900 border border-zinc-800">
                          <button
                            type="button"
                            onClick={() => setTranslateOutputMode('burmese_only')}
                            className={`px-1.5 py-1.5 text-[10.5px] sm:text-[11px] font-medium rounded-md transition-colors cursor-pointer leading-tight text-center ${
                              translateOutputMode === 'burmese_only'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            မြန်မာဘာသာပြန်
                          </button>
                          <button
                            type="button"
                            onClick={() => setTranslateOutputMode('english_only')}
                            className={`px-1.5 py-1.5 text-[10.5px] sm:text-[11px] font-medium rounded-md transition-colors cursor-pointer leading-tight text-center ${
                              translateOutputMode === 'english_only'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            English စာတန်း
                          </button>
                          <button
                            type="button"
                            onClick={() => setTranslateOutputMode('dual')}
                            className={`px-1.5 py-1.5 text-[10.5px] sm:text-[11px] font-medium rounded-md transition-colors cursor-pointer leading-tight text-center ${
                              translateOutputMode === 'dual'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            EN + မြန်မာ
                          </button>
                        </div>
                      </div>
                    )}

                    <input
                      type="text"
                      value={translateStyleNote}
                      onChange={(e) => setTranslateStyleNote(e.target.value)}
                      placeholder="မှတ်ချက်/စတိုင် (Optional: ဥပမာ- အဆိုတော်နာမည် / ကဗျာဆန်ဆန်)"
                      className="w-full h-8 px-2.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
                    />
                  </div>

                  {/* Option 1: Auto Subtitles from Loaded Myanmar or English Song Video/Audio */}
                  <div className="p-3 rounded-xl bg-[#090B0E] border border-amber-500/30 space-y-2">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-amber-300">
                        ၁။ တင်ထားသော Video/Audio မှ သီချင်းစာတန်း ထုတ်မည် (MY / EN)
                      </p>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        မြန်မာသီချင်းကို မြန်မာစာတန်းအဖြစ် လည်းကောင်း၊ English သီချင်းကို English စာတန်း သို့မဟုတ် မြန်မာဘာသာပြန်အဖြစ် လည်းကောင်း အဝင်/အထွက် အချိန်များနှင့်တကွ ထုတ်ပေးပါသည်။
                      </p>
                    </div>

                    {translateError && (
                      <div className="px-2.5 py-2 rounded-lg bg-red-950/50 border border-red-900/70 text-[11px] text-red-300">
                        {translateError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isTranslatingSong || (!hasVideo && !hasLocalVideo)}
                      onClick={handleRunVideoTranslation}
                      className="w-full min-h-[38px] py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed leading-snug text-center"
                    >
                      {isTranslatingSong ? (
                        <>
                          <span className="w-3.5 h-3.5 rounded-full border-2 border-zinc-950 border-t-transparent animate-spin shrink-0" />
                          <span>
                            {songLanguage === 'myanmar'
                              ? 'မြန်မာသီချင်း နားထောင်ပြီး စာတန်းထုတ်နေသည်...'
                              : songLanguage === 'english' && translateOutputMode === 'english_only'
                              ? 'English သီချင်း နားထောင်ပြီး စာတန်းထုတ်နေသည်...'
                              : 'သီချင်းနားထောင်ပြီး စာတန်းထုတ်နေသည်...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {!(hasVideo || hasLocalVideo)
                              ? 'Video ဖိုင် အရင်ထည့်ပေးပါ'
                              : songLanguage === 'myanmar'
                              ? 'Video မှ မြန်မာသီချင်း စာတန်းထုတ်မည်'
                              : songLanguage === 'english'
                              ? translateOutputMode === 'english_only'
                                ? 'Video မှ English သီချင်း စာတန်းထုတ်မည်'
                                : 'Video မှ English သီချင်း ဘာသာပြန်စာတန်းထုတ်မည်'
                              : 'Video မှ သီချင်းစာတန်း အလိုအလျောက်ထုတ်မည်'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Option 2: Paste English Lyrics or SRT and Translate Accurately */}
                  <div className="p-3 rounded-xl bg-[#090B0E] border border-blue-500/30 space-y-2.5">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-blue-300">
                        ၂။ English သီချင်းစာသား (Lyrics) ထည့်၍ မြန်မာဘာသာပြန်မည်
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        English သီချင်းစာသား (သို့) English .srt ကို ကူးထည့်ပြီး တိကျစွာ ဘာသာပြန်နိုင်ပါသည်။
                      </p>
                    </div>

                    <textarea
                      rows={5}
                      value={englishLyricsInput}
                      onChange={(e) => {
                        setEnglishLyricsInput(e.target.value);
                        if (lyricsTextError) setLyricsTextError(null);
                      }}
                      placeholder={`I've been waiting for you all night\nUnderneath the city lights...`}
                      className="w-full rounded-lg bg-zinc-900/90 border border-zinc-800 px-3 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/70 resize-y leading-snug"
                    />

                    {lyricsTextError && (
                      <p className="text-[11px] text-red-300">{lyricsTextError}</p>
                    )}

                    <button
                      type="button"
                      disabled={isTranslatingLyricsText || !englishLyricsInput.trim()}
                      onClick={handleTranslatePastedLyrics}
                      className="w-full h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {isTranslatingLyricsText ? (
                        <>
                          <span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin shrink-0" />
                          <span>မြန်မာဘာသာ တိတိကျကျ ပြန်နေသည်...</span>
                        </>
                      ) : (
                        <>
                          <Languages className="w-3.5 h-3.5" />
                          <span>မြန်မာဘာသာ တိတိကျကျ ပြန်မည်</span>
                        </>
                      )}
                    </button>

                    {translatedLyricsOutput && (
                      <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-emerald-400">
                            မြန်မာဘာသာပြန် ရလဒ်
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyTranslatedLyrics}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                          >
                            {copiedLyrics ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-300">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>

                        <textarea
                          rows={5}
                          value={translatedLyricsOutput}
                          onChange={(e) => setTranslatedLyricsOutput(e.target.value)}
                          className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-emerald-500/60 resize-y leading-relaxed"
                        />

                        {translatedSrtCandidate && (
                          <button
                            type="button"
                            onClick={handleApplyTranslatedLyricsToCues}
                            className="w-full h-9 px-3 rounded-lg bg-emerald-500/20 border border-emerald-500/45 hover:bg-emerald-500/30 text-emerald-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>စာတန်း (အဝင်/အထွက်) ထဲသို့ ထည့်မည်</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : editorTab === 'raw' ? (
                <textarea
                  value={srtText}
                  onChange={(e) => onChangeSrtText(e.target.value)}
                  rows={8}
                  spellCheck={false}
                  placeholder={`1\n00:00:01,000 --> 00:00:04,500\nဒီနေရာမှာ သီချင်းစာတန်း ပေါ်လာပါမယ်...`}
                  className="w-full rounded-lg bg-[#090B0E] border border-zinc-800 p-3 text-xs sm:text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500/70 font-sans resize-y"
                />
              ) : (
                <div className="space-y-3">
                  {cues.length > 0 && (
                    <button
                      type="button"
                      disabled={isTranslatingSong}
                      onClick={() =>
                        onTranslateExistingCuesToBurmese(
                          translateOutputMode === 'english_only'
                            ? 'burmese_only'
                            : translateOutputMode,
                          translateStyleNote.trim() || undefined
                        )
                      }
                      className="w-full h-9 px-3 rounded-lg bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      <span>
                        {isTranslatingSong
                          ? 'မြန်မာဘာသာ တိတိကျကျ ပြန်နေသည်...'
                          : 'လက်ရှိစာတန်းများကို EN → မြန်မာ ဘာသာပြန်မည်'}
                      </span>
                    </button>
                  )}

                  {translateError && (
                    <div className="px-3 py-2 rounded-lg bg-red-950/50 border border-red-900/70 text-xs text-red-300">
                      {translateError}
                    </div>
                  )}

                  {/* New Song Lyric In/Out Composer */}
                  <div className="p-3 rounded-xl bg-[#090B0E] border border-blue-500/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-blue-300">
                        သီချင်းစာသား &amp; အဝင်/အထွက် အသစ်ထည့်ရန်
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                        Player: {formatTimecodeDisplay(currentTime)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="text-[11px] text-zinc-400">အဝင်အချိန် (In)</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draftStartInput}
                            onChange={(e) => setDraftStartInput(e.target.value)}
                            placeholder="00:00.0"
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-md bg-zinc-900 border border-zinc-800 font-mono text-xs tabular-nums text-zinc-100 focus:outline-none focus:border-amber-500/70"
                          />
                          <button
                            type="button"
                            disabled={!hasVideo}
                            onClick={() => setDraftStartInput(formatTimecodeDisplay(currentTime))}
                            title="လက်ရှိ Video Player အချိန်ကို အဝင်အဖြစ် ယူမည်"
                            className="h-8 px-2 rounded-md bg-zinc-900 border border-zinc-800 hover:border-blue-500/60 text-[11px] text-blue-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                          >
                            Player မှယူ
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] text-zinc-400">အထွက်အချိန် (Out)</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draftEndInput}
                            onChange={(e) => setDraftEndInput(e.target.value)}
                            placeholder="အလိုအလျောက် (+3s)"
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-md bg-zinc-900 border border-zinc-800 font-mono text-xs tabular-nums text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500/70"
                          />
                          <button
                            type="button"
                            disabled={!hasVideo}
                            onClick={() => setDraftEndInput(formatTimecodeDisplay(currentTime))}
                            title="လက်ရှိ Video Player အချိန်ကို အထွက်အဖြစ် ယူမည်"
                            className="h-8 px-2 rounded-md bg-zinc-900 border border-zinc-800 hover:border-blue-500/60 text-[11px] text-blue-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                          >
                            Player မှယူ
                          </button>
                        </div>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={draftText}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        if (draftError) setDraftError(null);
                      }}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleAddLyricCue();
                        }
                      }}
                      placeholder="သီချင်းစာသားကို ဒီနေရာမှာ ရိုက်ထည့်ပါ..."
                      className="w-full rounded-lg bg-zinc-900/90 border border-zinc-800 px-3 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70 resize-none leading-snug"
                    />

                    {draftError && (
                      <p className="text-[11px] text-red-300">{draftError}</p>
                    )}

                    <button
                      type="button"
                      onClick={handleAddLyricCue}
                      className="w-full h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>စာတန်းထည့်မည်</span>
                    </button>
                  </div>

                  {/* Per-Line Lyric In/Out List */}
                  {cues.length === 0 ? (
                    <div className="py-6 text-center space-y-1 border border-dashed border-zinc-800 rounded-lg bg-[#090B0E]">
                      <p className="text-xs text-zinc-300">သီချင်းစာတန်း မရှိသေးပါ</p>
                      <p className="text-[11px] text-zinc-500 px-3">
                        အပေါ်က အကွက်တွင် အဝင်/အထွက် အချိန်နှင့် သီချင်းစာသား ထည့်သွင်းနိုင်ပါသည်။
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
                      {cues.map((cue, idx) => {
                        const isActive =
                          currentTime >= cue.startSec && currentTime <= cue.endSec;
                        return (
                          <div
                            key={`${cue.index}-${cue.startTimestamp}-${idx}`}
                            className={`p-2.5 rounded-lg border space-y-2 transition-colors ${
                              isActive
                                ? 'bg-amber-500/10 border-amber-500/60'
                                : 'bg-[#090B0E] border-zinc-800/90 hover:border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[11px] font-semibold text-zinc-400">
                                  #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onSeekTo(cue.startSec)}
                                  title="ဤစာတန်းနေရာသို့ Video ဖွင့်ကြည့်မည်"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 hover:border-amber-500/60 text-[11px] font-mono tabular-nums text-zinc-300 hover:text-amber-300 cursor-pointer"
                                >
                                  <Play className="w-2.5 h-2.5" />
                                  <span>{formatTimecodeDisplay(cue.startSec)}</span>
                                </button>
                                {isActive && (
                                  <span className="text-[10px] font-medium text-amber-300">
                                    ပေါ်နေသည်
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleDeleteCue(idx)}
                                title="ဤစာကြောင်းကို ဖျက်မည်"
                                aria-label={`Delete line ${idx + 1}`}
                                className="p-1 rounded text-zinc-500 hover:text-red-300 hover:bg-zinc-900 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-zinc-400">အဝင် (In)</span>
                                  <button
                                    type="button"
                                    disabled={!hasVideo}
                                    onClick={() => handleCueTimeChange(idx, 'start', currentTime)}
                                    className="text-[10px] text-blue-300 hover:text-blue-200 cursor-pointer disabled:opacity-40"
                                  >
                                    Player
                                  </button>
                                </div>
                                <TimecodeSlotInput
                                  seconds={cue.startSec}
                                  ariaLabel={`Line ${idx + 1} start time`}
                                  onCommit={(sec) => handleCueTimeChange(idx, 'start', sec)}
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-zinc-400">အထွက် (Out)</span>
                                  <button
                                    type="button"
                                    disabled={!hasVideo}
                                    onClick={() => handleCueTimeChange(idx, 'end', currentTime)}
                                    className="text-[10px] text-blue-300 hover:text-blue-200 cursor-pointer disabled:opacity-40"
                                  >
                                    Player
                                  </button>
                                </div>
                                <TimecodeSlotInput
                                  seconds={cue.endSec}
                                  ariaLabel={`Line ${idx + 1} end time`}
                                  onCommit={(sec) => handleCueTimeChange(idx, 'end', sec)}
                                />
                              </div>
                            </div>

                            <CueTextSlotInput
                              value={cue.text}
                              onChangeText={(nextText) => handleCueTextChange(idx, nextText)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
        )}

        {/* TOOL 3: Color Grading */}
        {openToolId === 'color' && (
          <div className="px-4 py-4 space-y-4 bg-[#090D16]/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-400">
                  Color Grading Presets
                </span>
                {isColorModified && (
                  <button
                    type="button"
                    onClick={onResetAdjustments}
                    className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Sliders</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {COLOR_PRESETS.map((preset) => {
                  const selected = preset.id === colorPresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onChangeColorPreset(preset.id)}
                      className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-amber-500/10 border-amber-500/70 text-zinc-100'
                          : 'bg-[#090B0E] border-zinc-800/80 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          style={{ background: preset.swatchGradient }}
                          className="w-5 h-5 rounded shrink-0 border border-white/10"
                        />
                        <span className="text-xs font-medium truncate">
                          {preset.labelMy}
                        </span>
                      </div>
                      {selected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="slider-brightness" className="text-zinc-300">
                      အလင်း (Brightness)
                    </label>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {brightness >= 0 ? `+${brightness.toFixed(2)}` : brightness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-brightness"
                    type="range"
                    min={-0.3}
                    max={0.3}
                    step={0.02}
                    value={brightness}
                    onChange={(e) => onChangeBrightness(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="slider-contrast" className="text-zinc-300">
                      Contrast
                    </label>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {contrast.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-contrast"
                    type="range"
                    min={0.7}
                    max={1.5}
                    step={0.05}
                    value={contrast}
                    onChange={(e) => onChangeContrast(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="slider-saturation" className="text-zinc-300">
                      အရောင်စို (Saturation)
                    </label>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {saturation.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-saturation"
                    type="range"
                    min={0.0}
                    max={2.0}
                    step={0.05}
                    value={saturation}
                    onChange={(e) => onChangeSaturation(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              </div>
            </div>
        )}

        {/* TOOL 4: 10 Stylish Myanmar Fonts & Subtitle Style */}
        {openToolId === 'subtitle_style' && (
          <div className="px-4 py-4 space-y-4 bg-[#090D16]/40">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-300">
                    မြန်မာအလှဖောင့် (၁၀ မျိုး)
                  </span>
                  <span className="text-[11px] text-zinc-400 truncate">
                    {activeFontSpec.label}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {MYANMAR_FONTS.map((font) => {
                    const selected = font.fontFamily === fontName;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => onChangeFontName(font.fontFamily)}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex flex-col gap-1 ${
                          selected
                            ? 'bg-amber-500/10 border-amber-500/80 text-zinc-100'
                            : 'bg-[#090B0E] border-zinc-800/90 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-medium text-zinc-400 truncate">
                            {font.label}
                          </span>
                          <span
                            className={`text-[10px] shrink-0 ${
                              selected ? 'text-amber-300' : 'text-zinc-500'
                            }`}
                          >
                            {font.styleTagMy}
                          </span>
                        </div>
                        <span
                          style={{
                            fontFamily: `"${font.fontFamily}", "Noto Sans Myanmar", sans-serif`,
                          }}
                          className="text-sm sm:text-base leading-snug text-zinc-100 truncate"
                        >
                          {font.sampleText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="slider-fontsize" className="text-zinc-300">
                    စာလုံးအရွယ်အစား (Font Size)
                  </label>
                  <span className="font-mono tabular-nums text-zinc-400">
                    {fontSize}px
                  </span>
                </div>
                <input
                  id="slider-fontsize"
                  type="range"
                  min={14}
                  max={42}
                  step={1}
                  value={fontSize}
                  onChange={(e) => onChangeFontSize(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-400">
                      စာတန်းအရောင် (Color &amp; Rainbow)
                    </span>
                    <span className="text-[11px] text-amber-300/90">
                      {activeColorSpec.labelMy}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-lg bg-[#090B0E] border border-zinc-800">
                    {(Object.keys(SUBTITLE_COLORS) as SubtitleColorId[]).map((cid) => {
                      const item = SUBTITLE_COLORS[cid];
                      const active = textColorId === cid;
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => onChangeTextColor(cid)}
                          className={`px-2 py-1.5 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
                            active
                              ? 'bg-zinc-800 border-amber-500/70 text-zinc-100'
                              : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            style={{ background: item.swatchCss }}
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/20"
                          />
                          <span className="truncate">{item.labelMy.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-400">
                      စာတန်းနေရာ ({activePosLabel})
                    </span>
                    <button
                      type="button"
                      onClick={onShowPositionGuide}
                      className="text-[11px] font-medium text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
                    >
                      Player ပေါ် နေရာပြမည်
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#090B0E] border border-zinc-800">
                    {(['top', 'center', 'bottom'] as SubtitlePositionId[]).map((pid) => {
                      const item = SUBTITLE_POSITIONS[pid];
                      const active =
                        positionId === pid ||
                        (subtitleX === item.xPct && subtitleY === item.yPct);
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => onChangePosition(pid)}
                          className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-zinc-800 text-amber-300 border border-amber-500/50'
                              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                          }`}
                        >
                          {item.labelMy}
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-2.5 rounded-lg bg-[#090B0E] border border-zinc-800/90 space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label htmlFor="slider-sub-y" className="text-zinc-300">
                          အပေါ် / အောက် နေရာ (Vertical Y)
                        </label>
                        <span className="font-mono tabular-nums text-amber-300">
                          {subtitleY}%
                        </span>
                      </div>
                      <input
                        id="slider-sub-y"
                        type="range"
                        min={8}
                        max={92}
                        step={1}
                        value={subtitleY}
                        onChange={(e) =>
                          onChangeSubtitlePosition(subtitleX, Number(e.target.value))
                        }
                        className="studio-slider w-full cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label htmlFor="slider-sub-x" className="text-zinc-300">
                          ဘယ် / ညာ နေရာ (Horizontal X)
                        </label>
                        <div className="flex items-center gap-2">
                          {subtitleX !== 50 && (
                            <button
                              type="button"
                              onClick={() => onChangeSubtitlePosition(50, subtitleY)}
                              className="text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer"
                            >
                              အလယ်ချိန်
                            </button>
                          )}
                          <span className="font-mono tabular-nums text-amber-300">
                            {subtitleX}%
                          </span>
                        </div>
                      </div>
                      <input
                        id="slider-sub-x"
                        type="range"
                        min={15}
                        max={85}
                        step={1}
                        value={subtitleX}
                        onChange={(e) =>
                          onChangeSubtitlePosition(Number(e.target.value), subtitleY)
                        }
                        className="studio-slider w-full cursor-pointer"
                      />
                    </div>

                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      ဗီဒီယိုပေါ်ရှိ စာတန်းကိုလည်း လက်ဖြင့်တိုက်ရိုက် ဆွဲရွှေ့၍ မိမိစိတ်ကြိုက်နေရာ ထားနိုင်ပါသည်။
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">
                    စာတန်းလှုပ်ရှားမှု (Animation)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SUBTITLE_ANIMATIONS.map((anim) => {
                      const active = subtitleAnimation === anim.id;
                      const isFeatured = anim.id === 'word_pop';
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => onChangeSubtitleAnimation(anim.id)}
                          className={`${
                            isFeatured ? 'col-span-2' : ''
                          } px-2.5 py-2 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer truncate ${
                            active
                              ? 'bg-amber-500/15 border-amber-500/70 text-amber-300'
                              : 'bg-[#090B0E] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {anim.labelMy}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
          </div>
        )}

        {/* TOOL 5: Custom Logo / Animated Text Logo Studio */}
        {openToolId === 'logo' && (
          <div className="px-4 py-4 bg-[#090D16]/40">
              <LogoStudioPanel
                logoMeta={logoMeta}
                logoConfig={logoConfig}
                textLogoConfig={textLogoConfig}
                fontName={fontName}
                isUploadingLogo={isUploadingLogo}
                logoError={logoError}
                onUploadLogoFile={onUploadLogoFile}
                onChangeLogoConfig={onChangeLogoConfig}
                onChangeTextLogoConfig={onChangeTextLogoConfig}
                onRemoveLogo={onRemoveLogo}
              />
          </div>
        )}

        {/* TOOL 6: Video Size / Aspect Ratio (TikTok / YouTube) */}
        {openToolId === 'video_size' && (
          <div className="px-4 py-4 space-y-3 bg-[#090D16]/40">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">
                  Platform နှင့် ဗီဒီယိုဆိုဒ် ရွေးချယ်ရန်
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {VIDEO_ASPECT_PRESETS.map((preset) => {
                    const selected = preset.id === videoAspectId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeVideoAspect(preset.id)}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/15 border-amber-500/70 text-zinc-100'
                            : 'bg-[#090B0E] border-zinc-800/80 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 flex items-center justify-center shrink-0">
                            <span
                              aria-hidden="true"
                              className={`border rounded-[2px] ${
                                selected
                                  ? 'border-amber-400 bg-amber-500/20'
                                  : 'border-zinc-500 bg-zinc-900'
                              } ${
                                preset.id === 'tiktok_9_16'
                                  ? 'w-3 h-5'
                                  : preset.id === 'youtube_16_9'
                                  ? 'w-5 h-3'
                                  : preset.id === 'portrait_4_5'
                                  ? 'w-3.5 h-4.5'
                                  : preset.id === 'square_1_1'
                                  ? 'w-4 h-4'
                                  : 'w-5 h-3.5 border-dashed'
                              }`}
                            />
                          </span>
                          <span className="text-xs font-medium truncate">
                            {preset.labelMy}
                          </span>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {videoAspectId !== 'original' && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-xs font-medium text-zinc-400">
                    ပုံအပြည့်ညှိပုံ (Fit Mode)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VIDEO_FIT_MODES.map((mode) => {
                      const active = videoFitMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => onChangeVideoFitMode(mode.id)}
                          className={`px-2.5 py-2 rounded-lg border text-[11px] font-medium text-center transition-colors cursor-pointer ${
                            active
                              ? 'bg-zinc-800 border-amber-500/70 text-amber-300'
                              : 'bg-[#090B0E] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {mode.labelMy}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
          </div>
        )}
      </div>

      {/* Pinned Export & Download Dock (always visible when Export tab active, rendering, or result/error present) */}
      {(openToolId === 'export' || isRendering || Boolean(renderResult) || Boolean(renderError)) && (
        <div className="p-4 bg-[#090D16] border-t border-slate-800/80 space-y-3">
        <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-relaxed">
          <span>{activeAspectSpec.shortMy}</span>
          <span aria-hidden="true">·</span>
          <span>{activePresetLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{activeFontSpec.label}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{cues.length} cues</span>
          <span aria-hidden="true">·</span>
          <span>
            {hasActiveTextLogo || (logoMeta && logoConfig.enabled)
              ? `Logo: ${
                  hasActiveTextLogo
                    ? `${textLogoConfig.text.trim().slice(0, 12)} (${activeTextLogoAnimShort})`
                    : activeLogoPosLabel
                }`
              : 'Logo: Off'}
          </span>
        </div>

        {renderError && (
          <div className="px-3 py-2.5 rounded-lg bg-red-950/50 border border-red-900/70 text-xs text-red-300 whitespace-pre-wrap break-words max-h-48 overflow-y-auto space-y-1.5">
            <p>{renderError}</p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={CREATOR_FACEBOOK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-sky-300 hover:text-sky-200"
              >
                အဆင်မပြေမှုကို Facebook မှ ဆက်သွယ်ပြောပြရန်
              </a>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onRenderVideo}
          disabled={(!hasVideo && !hasLocalVideo) || isRendering}
          className="w-full h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
        >
          {isRendering ? (
            <>
              <span className="w-4 h-4 rounded-full border-2 border-zinc-950 border-t-transparent animate-spin" />
              <span>
                {renderProgress !== null && renderProgress !== undefined
                  ? `Browser ဖြင့် ဗီဒီယိုထုတ်နေသည် (${renderProgress}%)...`
                  : 'Browser ဖြင့် ဗီဒီယိုထုတ်နေသည်...'}
              </span>
            </>
          ) : (
            <>
              <Clapperboard className="w-4 h-4" />
              <span>ကာလာပြောင်း &amp; ဗီဒီယိုထုတ်မယ် (Export Video)</span>
            </>
          )}
        </button>

        {renderResult && (
          <div className="pt-2 border-t border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-emerald-400 truncate">
                Export ပြီးပါပြီ · {renderResult.filename}
              </p>
              <button
                type="button"
                onClick={onPreviewRendered}
                className="text-xs font-medium text-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Video ကြည့်မည်
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onDownloadMp4}
                disabled={isDownloadingMp4}
                className="h-10 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {isDownloadingMp4
                    ? downloadProgress !== null && downloadProgress !== undefined
                      ? `Downloading ${downloadProgress}%`
                      : 'Preparing...'
                    : 'Download Video'}
                </span>
              </button>
              {renderResult.srtUrl || srtText.trim() ? (
                <button
                  type="button"
                  onClick={onDownloadSrt}
                  className="h-10 px-3 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Download .srt</span>
                </button>
              ) : (
                <div className="h-10 px-3 rounded-lg bg-zinc-900/50 border border-zinc-800/50 text-zinc-600 text-xs inline-flex items-center justify-center">
                  No .srt file
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canShareMp4 && onShareMp4 && (
                <button
                  type="button"
                  onClick={onShareMp4}
                  disabled={isDownloadingMp4}
                  className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Save / Share (Gallery)</span>
                </button>
              )}

              <a
                href={renderResult.blobUrl || renderResult.videoUrl}
                download={renderResult.filename}
                target={isEmbeddedIframe() ? '_blank' : undefined}
                rel={isEmbeddedIframe() ? 'noopener noreferrer' : undefined}
                className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                <span>{isEmbeddedIframe() ? 'Tab အသစ်တွင် ဖွင့်/ဒေါင်း' : 'Direct Save Video'}</span>
              </a>
            </div>

            {isInAppBrowser() && (
              <p className="text-[11px] leading-relaxed text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-md px-2.5 py-1.5">
                Facebook App Browser ထဲတွင် Download မဆင်းပါက ညာဘက်အပေါ် (⋮) မှ{' '}
                <span className="font-semibold">Open in Chrome / External Browser</span>{' '}
                ဖြင့် ဖွင့်ပြီး Download ဆွဲပါ။
              </p>
            )}
          </div>
        )}
        </div>
      )}
    </aside>
  );
};
