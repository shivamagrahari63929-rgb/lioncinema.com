import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Subtitles,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { Advertisement, SubtitleTrack } from '../types/lioncinema';
import { AdSlot } from './AdSlot';

export interface PlaybackTarget {
  mediaId: string;
  mediaType: 'movie' | 'series';
  episodeId?: string;
  title: string;
  subtitle?: string;
  hlsStreamUrl?: string;
  videoSourceKey?: string;
  subtitles?: SubtitleTrack[];
  resumeSeconds?: number;
}

interface VideoPlayerModalProps {
  target: PlaybackTarget;
  ads: Advertisement[];
  adsEnabled: boolean;
  adsenseEnabled?: boolean;
  defaultAdsensePublisherId?: string;
  adConsentGranted: boolean;
  onClose: () => void;
  onSaveProgress: (progressSeconds: number, durationSeconds: number) => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function VideoPlayerModal({
  target,
  ads,
  adsEnabled,
  adsenseEnabled = true,
  defaultAdsensePublisherId,
  adConsentGranted,
  onClose,
  onSaveProgress,
}: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const resumeSecondsRef = useRef<number>(target.resumeSeconds || 0);
  const handleCloseRef = useRef<() => void>(() => {});
  const toggleFullscreenRef = useRef<() => void>(() => {});

  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [activeSubtitle, setActiveSubtitle] = useState<string>('off');
  const [showSettings, setShowSettings] = useState(false);
  const [showSubtitlesMenu, setShowSubtitlesMenu] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [pipSupported, setPipSupported] = useState(false);

  useEffect(() => {
    resumeSecondsRef.current = target.resumeSeconds || 0;
  }, [target.mediaId, target.episodeId, target.hlsStreamUrl, target.videoSourceKey]);

  useEffect(() => {
    setPipSupported(
      typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled
    );
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Authorize playback via backend API for expiring signed stream URL
  useEffect(() => {
    let cancelled = false;
    setStreamUrl(null);
    setCurrentTime(0);
    setDuration(0);
    setBufferedPercent(0);
    setLevels([]);
    setActiveLevel(-1);
    setActiveSubtitle('off');

    async function authorize() {
      setAuthError(null);
      setPlayerError(null);
      try {
        const res = await fetch('/api/media/authorize-playback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storageKey: target.videoSourceKey || undefined,
            externalStreamUrl: target.hlsStreamUrl || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to authorize playback.');
        }
        if (!cancelled) {
          setStreamUrl(data.playbackUrl);
        }
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : 'Unable to load stream.');
        }
      }
    }
    authorize();
    return () => {
      cancelled = true;
    };
  }, [target.mediaId, target.episodeId, target.hlsStreamUrl, target.videoSourceKey]);

  // Attach HLS.js or direct video source
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls = streamUrl.includes('.m3u8');
    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      });
      hlsRef.current = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const mapped = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `Stream ${idx + 1}`,
        }));
        setLevels(mapped);
        setActiveLevel(-1);
        if (resumeSecondsRef.current > 5) {
          video.currentTime = resumeSecondsRef.current;
        }
        video.play().catch(() => {});
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setPlayerError('Playback stream interrupted. Click Retry to recover.');
          }
        }
      });
    } else {
      video.src = streamUrl;
      setLevels([]);
      video.onloadedmetadata = () => {
        if (resumeSecondsRef.current > 5) {
          video.currentTime = resumeSecondsRef.current;
        }
        video.play().catch(() => {});
      };
    }

    return () => {
      video.onloadedmetadata = null;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [streamUrl]);

  // Synchronize HTML5 textTracks mode when user toggles subtitle track
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;
    for (let i = 0; i < video.textTracks.length; i += 1) {
      const track = video.textTracks[i];
      track.mode =
        activeSubtitle !== 'off' && track.language === activeSubtitle
          ? 'showing'
          : 'disabled';
    }
  }, [activeSubtitle, streamUrl, target.subtitles]);

  // Periodically save resume progress
  useEffect(() => {
    const interval = setInterval(() => {
      const v = videoRef.current;
      if (v && Number.isFinite(v.duration) && v.duration > 0 && !v.paused) {
        onSaveProgress(v.currentTime, v.duration);
      }
    }, 8000);
    return () => clearInterval(interval);
  }, [onSaveProgress]);

  const handleClose = () => {
    const v = videoRef.current;
    if (v && Number.isFinite(v.duration) && v.duration > 0) {
      onSaveProgress(v.currentTime, v.duration);
    }
    onClose();
  };
  handleCloseRef.current = handleClose;

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const v = videoRef.current;
      if (!v) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      } else if (e.key.toLowerCase() === 'm') {
        v.muted = !v.muted;
        setMuted(v.muted);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreenRef.current();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        v.currentTime = Math.max(0, v.currentTime - 10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        v.currentTime = Math.min(Number.isFinite(v.duration) ? v.duration : 0, v.currentTime + 10);
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        handleCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const handleVolumeChange = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = val;
    v.muted = val === 0;
    setVolume(val);
    setMuted(val === 0);
  };

  const handleSeek = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = val;
    setCurrentTime(val);
  };

  const handleSpeedChange = (rate: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = rate;
    setPlaybackRate(rate);
  };

  const handleQualityChange = (levelIndex: number) => {
    setActiveLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    setShowSettings(false);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };
  toggleFullscreenRef.current = toggleFullscreen;

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejection
    }
  };

  const retryPlayback = () => {
    setPlayerError(null);
    if (hlsRef.current) {
      hlsRef.current.startLoad();
    } else if (videoRef.current && streamUrl) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col overflow-y-auto">
      <div className="max-w-6xl w-full mx-auto px-4 py-4 space-y-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-display font-bold text-white truncate">
              {target.title}
            </h2>
            {target.subtitle && (
              <p className="text-xs text-[#A8A8A8] truncate">{target.subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#A8A8A8]">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Connected</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-red-400" />
                  <span>Offline</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="p-2 rounded-md bg-[#151515] hover:bg-[#1C1C1C] border border-white/10 text-white"
              aria-label="Close player"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Above Player Ad Placement */}
        <AdSlot
          placement="above_player"
          ads={ads}
          adsEnabled={adsEnabled}
          adsenseEnabled={adsenseEnabled}
          defaultAdsensePublisherId={defaultAdsensePublisherId}
          adConsentGranted={adConsentGranted}
        />

        {/* Video Container */}
        <div
          ref={containerRef}
          className="relative w-full aspect-video bg-black rounded-lg overflow-hidden border border-white/10"
        >
          {authError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <AlertTriangle className="w-10 h-10 text-[#E50914]" />
              <p className="text-sm text-white font-medium">{authError}</p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                crossOrigin="anonymous"
                onClick={togglePlay}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  setCurrentTime(v.currentTime);
                  if (v.duration > 0 && v.buffered.length > 0) {
                    const buffEnd = v.buffered.end(v.buffered.length - 1);
                    setBufferedPercent(Math.min(100, (buffEnd / v.duration) * 100));
                  }
                }}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                className="w-full h-full object-contain cursor-pointer"
              >
                {(target.subtitles || []).map((track) => (
                  <track
                    key={track.url}
                    kind="subtitles"
                    src={track.url}
                    srcLang={track.language}
                    label={track.label}
                    default={activeSubtitle === track.language}
                  />
                ))}
              </video>

              {playerError && (
                <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 gap-3">
                  <p className="text-sm text-white">{playerError}</p>
                  <button
                    type="button"
                    onClick={retryPlayback}
                    className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                  >
                    Retry Stream
                  </button>
                </div>
              )}

              {/* Bottom Controls Overlay */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 sm:px-5 pt-10 pb-3 space-y-2.5">
                {/* Seek Bar */}
                <div className="relative flex items-center h-4">
                  <div className="absolute inset-x-0 h-1 bg-white/20 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-white/40"
                      style={{ width: `${bufferedPercent}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    step={0.5}
                    value={currentTime}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    aria-label="Seek video timeline"
                    className="relative z-10 w-full accent-[#E50914] cursor-pointer h-1.5"
                  />
                </div>

                {/* Control Buttons */}
                <div className="flex items-center justify-between gap-2 text-white">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={playing ? 'Pause' : 'Play'}
                      className="p-1.5 hover:text-[#E50914] transition-colors"
                    >
                      {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSeek(Math.max(0, currentTime - 10))}
                      aria-label="Rewind 10 seconds"
                      className="p-1.5 hover:text-[#E50914] transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSeek(Math.min(duration || 0, currentTime + 10))}
                      aria-label="Forward 10 seconds"
                      className="p-1.5 hover:text-[#E50914] transition-colors"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-label={muted ? 'Unmute' : 'Mute'}
                        className="p-1.5 hover:text-[#E50914] transition-colors"
                      >
                        {muted || volume === 0 ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        aria-label="Volume"
                        className="hidden sm:block w-16 accent-[#E50914] cursor-pointer h-1"
                      />
                    </div>

                    <span className="text-xs font-mono tabular-nums text-[#A8A8A8] ml-1">
                      {formatTime(currentTime)} / {formatTime(duration)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 relative">
                    {/* Subtitles */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSubtitlesMenu((v) => !v);
                          setShowSettings(false);
                        }}
                        aria-label="Subtitles"
                        className="p-1.5 hover:text-[#E50914] transition-colors"
                      >
                        <Subtitles className="w-4 h-4" />
                      </button>
                      {showSubtitlesMenu && (
                        <div className="absolute right-0 bottom-10 w-44 bg-[#151515] border border-white/10 rounded-lg p-1.5 shadow-2xl z-30 text-xs">
                          <p className="px-2 py-1 text-[#A8A8A8] font-semibold">Subtitles</p>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSubtitle('off');
                              setShowSubtitlesMenu(false);
                            }}
                            className={`w-full text-left px-2 py-1.5 rounded ${
                              activeSubtitle === 'off' ? 'bg-[#E50914] text-white' : 'hover:bg-[#1C1C1C]'
                            }`}
                          >
                            Off
                          </button>
                          {(target.subtitles || []).map((t) => (
                            <button
                              key={t.language}
                              type="button"
                              onClick={() => {
                                setActiveSubtitle(t.language);
                                setShowSubtitlesMenu(false);
                              }}
                              className={`w-full text-left px-2 py-1.5 rounded ${
                                activeSubtitle === t.language
                                  ? 'bg-[#E50914] text-white'
                                  : 'hover:bg-[#1C1C1C]'
                              }`}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Quality & Speed */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSettings((v) => !v);
                          setShowSubtitlesMenu(false);
                        }}
                        aria-label="Quality and speed settings"
                        className="p-1.5 hover:text-[#E50914] transition-colors"
                      >
                        <Settings className="w-4 h-4" />
                      </button>
                      {showSettings && (
                        <div className="absolute right-0 bottom-10 w-52 bg-[#151515] border border-white/10 rounded-lg p-2 shadow-2xl z-30 text-xs space-y-2">
                          <div>
                            <p className="px-2 py-1 text-[#A8A8A8] font-semibold">Playback Speed</p>
                            <div className="grid grid-cols-3 gap-1 px-1">
                              {[0.5, 1, 1.25, 1.5, 2].map((rate) => (
                                <button
                                  key={rate}
                                  type="button"
                                  onClick={() => handleSpeedChange(rate)}
                                  className={`py-1 rounded tabular-nums ${
                                    playbackRate === rate
                                      ? 'bg-[#E50914] text-white'
                                      : 'bg-[#1C1C1C] hover:bg-white/10'
                                  }`}
                                >
                                  {rate}x
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <p className="px-2 py-1 text-[#A8A8A8] font-semibold">Video Quality</p>
                            <button
                              type="button"
                              onClick={() => handleQualityChange(-1)}
                              className={`w-full text-left px-2 py-1.5 rounded ${
                                activeLevel === -1 ? 'bg-[#E50914] text-white' : 'hover:bg-[#1C1C1C]'
                              }`}
                            >
                              Auto (Adaptive HLS)
                            </button>
                            {levels.map((lvl) => (
                              <button
                                key={lvl.index}
                                type="button"
                                onClick={() => handleQualityChange(lvl.index)}
                                className={`w-full text-left px-2 py-1.5 rounded tabular-nums ${
                                  activeLevel === lvl.index
                                    ? 'bg-[#E50914] text-white'
                                    : 'hover:bg-[#1C1C1C]'
                                }`}
                              >
                                {lvl.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {pipSupported && (
                      <button
                        type="button"
                        onClick={togglePiP}
                        aria-label="Picture in Picture"
                        className="p-1.5 hover:text-[#E50914] transition-colors"
                      >
                        <PictureInPicture2 className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                      className="p-1.5 hover:text-[#E50914] transition-colors"
                    >
                      {isFullscreen ? (
                        <Minimize className="w-4 h-4" />
                      ) : (
                        <Maximize className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Below Player Ad Placement */}
        <AdSlot
          placement="below_player"
          ads={ads}
          adsEnabled={adsEnabled}
          adsenseEnabled={adsenseEnabled}
          defaultAdsensePublisherId={defaultAdsensePublisherId}
          adConsentGranted={adConsentGranted}
        />
      </div>
    </div>
  );
}
