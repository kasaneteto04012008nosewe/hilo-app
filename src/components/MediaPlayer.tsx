import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';

function fmtTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface VideoPlayerProps {
  src: string;
  name?: string | null;
}

export function VideoPlayer({ src, name }: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  function scheduleHide() {
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (playing) {
      hideTimerRef.current = window.setTimeout(() => setShowControls(false), 2400);
    }
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => setError('No se pudo reproducir este video en tu navegador.'));
    } else {
      v.pause();
    }
  }

  function handleSeek(next: number) {
    const v = videoRef.current;
    if (!v || !Number.isFinite(duration) || duration <= 0) return;
    v.currentTime = Math.min(Math.max(next, 0), duration);
    setCurrent(v.currentTime);
  }

  function cycleSpeed() {
    const speeds = [0.5, 1, 1.25, 1.5, 2];
    const idx = speeds.indexOf(speed);
    const next = speeds[(idx + 1) % speeds.length]!;
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  }

  function toggleMute() {
    const v = videoRef.current;
    if (!v) return;
    const next = !muted;
    setMuted(next);
    v.muted = next;
  }

  function handleVolume(val: number) {
    const v = videoRef.current;
    setVolume(val);
    setMuted(val === 0);
    if (v) {
      v.volume = val;
      v.muted = val === 0;
    }
  }

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      await document.exitFullscreen?.().catch(() => {});
    }
  }

  async function togglePip() {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (v.requestPictureInPicture) {
        await v.requestPictureInPicture();
      }
    } catch {
      // Ignore unsupported PiP.
    }
  }

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  const bufPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHide}
      onMouseLeave={() => playing && setShowControls(false)}
      className="group/vid relative mt-2 max-w-[460px] overflow-hidden rounded-2xl border border-white/10 bg-[#0B0C0E] shadow-xl"
    >
      <video
        ref={videoRef}
        src={src}
        preload="metadata"
        playsInline
        onClick={togglePlay}
        onPlay={() => {
          setPlaying(true);
          setError(null);
          scheduleHide();
        }}
        onPause={() => {
          setPlaying(false);
          setShowControls(true);
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrent(v.currentTime);
          if (v.buffered.length > 0) {
            setBuffered(v.buffered.end(v.buffered.length - 1));
          }
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onError={() => setError('Error al cargar el video. Puedes descargarlo abajo.')}
        className="max-h-[360px] w-full cursor-pointer object-contain bg-black"
      />

      {/* Big center play button */}
      {!playing && !error && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Reproducir video"
          className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white ring-2 ring-white/25 backdrop-blur-md transition-transform hover:scale-110 hover:bg-[#14B8A6]/90"
        >
          <Play className="ml-0.5 h-6 w-6 fill-current" />
        </button>
      )}

      {/* Top filename chip */}
      {name && (
        <div
          className={`pointer-events-none absolute left-3 right-3 top-2.5 flex items-center justify-between transition-opacity duration-200 ${
            showControls || !playing ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span className="truncate rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-sm">
            {name}
          </span>
        </div>
      )}

      {error && (
        <div className="flex flex-col items-center gap-2 bg-[#16181D] p-4 text-center text-xs text-[#FCA5A5]">
          <p>{error}</p>
          <a
            href={src}
            download={name || 'video'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar video
          </a>
        </div>
      )}

      {/* Bottom control bar */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-2.5 pt-6 transition-opacity duration-200 ${
          showControls || !playing ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Seek bar */}
        <div
          className="relative mb-2 flex h-3 cursor-pointer items-center"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            handleSeek(ratio * duration);
          }}
        >
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white/40 transition-all"
              style={{ width: `${bufPct}%` }}
            />
          </div>
          <div
            className="pointer-events-none absolute left-0 h-1 rounded-full bg-[#14B8A6]"
            style={{ width: `${pct}%` }}
          />
          <div
            className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-white shadow"
            style={{ left: `${pct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pausar' : 'Reproducir'}
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15"
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => handleVolume(Number(e.target.value))}
              aria-label="Volumen"
              className="hidden h-1 w-14 accent-[#14B8A6] sm:block"
            />
            <span className="font-mono text-[11px] text-white/85 tabular-nums">
              {fmtTime(current)} / {fmtTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cycleSpeed}
              title="Velocidad de reproducción"
              className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold hover:bg-white/15"
            >
              {speed}x
            </button>
            <button
              type="button"
              onClick={() => void togglePip()}
              title="Imagen en imagen"
              aria-label="Imagen en imagen"
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15"
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
            </button>
            <a
              href={src}
              download={name || 'video'}
              title="Descargar video"
              aria-label="Descargar video"
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title="Pantalla completa"
              aria-label="Pantalla completa"
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15"
            >
              {fullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AudioPlayerProps {
  src: string;
  name?: string | null;
}

const WAVE_BARS = [35, 62, 48, 85, 70, 40, 92, 58, 76, 44, 88, 65, 52, 79, 42, 68, 95, 55, 73, 46, 82, 60, 45, 74, 58, 84, 50, 66];

export function AudioPlayer({ src, name }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  function togglePlay() {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) {
      void a.play().catch(() => {});
    } else {
      a.pause();
    }
  }

  function cycleSpeed() {
    const speeds = [1, 1.5, 2];
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length]!;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  const ratio = duration > 0 ? Math.min(1, current / duration) : 0;
  const activeBars = Math.floor(ratio * WAVE_BARS.length);

  return (
    <div className="mt-2 flex w-full max-w-[360px] items-center gap-3 rounded-2xl border border-[#E5E7EB] dark:border-white/10 bg-[#F3F4F6] dark:bg-[#232428] px-3 py-2.5 shadow-sm">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14B8A6] text-white shadow transition-transform hover:scale-105 hover:bg-[#0D9488]"
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        {name && (
          <p className="mb-1 truncate text-[11px] font-medium text-[#4B5563] dark:text-[#B5BAC1]">
            {name}
          </p>
        )}
        <div
          className="flex h-6 cursor-pointer items-center gap-[3px]"
          onClick={(e) => {
            const a = audioRef.current;
            if (!a || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const r = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            a.currentTime = r * duration;
            setCurrent(a.currentTime);
          }}
        >
          {WAVE_BARS.map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={`w-[3px] flex-1 rounded-full transition-colors ${
                i <= activeBars
                  ? 'bg-[#14B8A6]'
                  : 'bg-[#9CA3AF]/40 dark:bg-white/20'
              }`}
            />
          ))}
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-[#6B7280] dark:text-[#949BA4] tabular-nums">
          <span>
            {fmtTime(current)} / {fmtTime(duration)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              className="rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold hover:bg-black/10 dark:hover:bg-white/20"
            >
              {speed}x
            </button>
            <a
              href={src}
              download={name || 'audio'}
              aria-label="Descargar audio"
              className="hover:text-[#111827] dark:hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
