import type { ProviderName } from "@/lib/transcription";

export type ScanEntryMode = "manual" | "voice";

/** Single place to flip the default chakra scan entry mode. */
export const DEFAULT_SCAN_ENTRY_MODE: ScanEntryMode = "manual";

/**
 * Which engine backs Voice mode.
 * - "browser": the Web Speech API (VoiceRecorder) — the browser owns the mic
 *   and decides where recognition runs.
 * - "whisper" / "vosk": we capture raw mic audio ourselves (AudioChunker) and
 *   transcribe it in-browser (TranscriptionRecorder). Vosk needs its model
 *   tarball under public/models, which isn't shipped yet.
 */
export type VoiceEngine = "browser" | ProviderName;

export const VOICE_ENGINE: VoiceEngine = "whisper";
