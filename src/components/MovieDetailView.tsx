import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Download,
  Film,
  Heart,
  Play,
  Share2,
  ShieldCheck,
  Star,
} from 'lucide-react';
import type { Advertisement, DownloadRendition, Movie } from '../types/lioncinema';
import { recordDownloadLog } from '../lib/firestoreService';
import { AdSlot } from './AdSlot';
import { MovieCard } from './MovieCard';
import { PosterArtwork } from './PosterArtwork';

interface MovieDetailViewProps {
  movie: Movie;
  allMovies: Movie[];
  ads: Advertisement[];
  adsEnabled: boolean;
  adsenseEnabled?: boolean;
  defaultAdsensePublisherId?: string;
  adConsentGranted: boolean;
  userId?: string;
  inWatchlist: boolean;
  isFavorite: boolean;
  onBack: () => void;
  onNavigate: (route: string) => void;
  onWatch: (movie: Movie) => void;
  onToggleWatchlist: (mediaId: string, mediaType: 'movie' | 'series', favorite?: boolean) => void;
}

export function MovieDetailView({
  movie,
  allMovies,
  ads,
  adsEnabled,
  adsenseEnabled = true,
  defaultAdsensePublisherId,
  adConsentGranted,
  userId,
  inWatchlist,
  isFavorite,
  onBack,
  onNavigate,
  onWatch,
  onToggleWatchlist,
}: MovieDetailViewProps) {
  const [downloadingQuality, setDownloadingQuality] = useState<string | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // Reset transient UI state when navigating to a different movie
  useEffect(() => {
    setTrailerOpen(false);
    setDownloadFeedback(null);
    setDownloadingQuality(null);
    setCopiedShare(false);
  }, [movie.id]);

  // Inject dynamic SEO title and JSON-LD for published movie
  useEffect(() => {
    const prevTitle = document.title;
    document.title = movie.seoTitle || `${movie.title} (${movie.releaseYear}) – LIONCINEMA`;
    return () => {
      document.title = prevTitle;
    };
  }, [movie]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const licenseExpired =
    Boolean(movie.licenseExpirationDate) && todayIso > movie.licenseExpirationDate!;
  const licenseAllowsDownload =
    movie.downloadAvailable &&
    !licenseExpired &&
    ['licensed', 'public_domain', 'original'].includes(movie.licenseStatus);

  const relatedMovies = allMovies
    .filter(
      (m) =>
        m.id !== movie.id &&
        (m.category === movie.category || m.genres.some((g) => movie.genres.includes(g)))
    )
    .slice(0, 6);

  const handleDownload = async (rendition: DownloadRendition) => {
    setDownloadingQuality(rendition.quality);
    setDownloadFeedback(null);
    try {
      const res = await fetch('/api/media/authorize-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storageKey: rendition.storageKey || movie.videoSourceKey || undefined,
          externalUrl: rendition.externalUrl || undefined,
          fileName: `${movie.slug}-${rendition.quality}.mp4`,
          quality: rendition.quality,
          licenseAllowsDownload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Download authorization failed.');
      }

      await recordDownloadLog({
        userId,
        mediaId: movie.id,
        quality: rendition.quality,
      }).catch(() => {});

      const anchor = document.createElement('a');
      anchor.href = data.downloadUrl;
      anchor.download = `${movie.slug}-${rendition.quality}.mp4`;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setDownloadFeedback(`Authorized ${rendition.quality} download link generated (expires in 15 min).`);
    } catch (err) {
      setDownloadFeedback(
        err instanceof Error ? err.message : 'Unable to authorize download.'
      );
    } finally {
      setDownloadingQuality(null);
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/#/movie/${movie.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: movie.title,
          text: movie.shortDescription,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2500);
      }
    } catch {
      // User cancelled share
    }
  };

  return (
    <div className="pb-16">
      {/* Structured Data for Published Movie */}
      {movie.publicationStatus === 'published' && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Movie',
              name: movie.title,
              description: movie.shortDescription,
              datePublished: String(movie.releaseYear),
              genre: movie.genres,
              inLanguage: movie.languages,
              director: movie.director
                ? { '@type': 'Person', name: movie.director }
                : undefined,
            }),
          }}
        />
      )}

      {/* Backdrop Header */}
      <div className="relative min-h-[380px] sm:min-h-[460px] bg-[#151515] overflow-hidden border-b border-white/10">
        <div className="absolute inset-0">
          <PosterArtwork
            src={movie.backdropUrl || movie.posterUrl}
            title={movie.title}
            aspect="backdrop"
            category={movie.category}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080808] via-[#080808]/75 to-black/40" />
        </div>

        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 flex flex-col justify-between min-h-[380px] sm:min-h-[460px]">
          <button
            type="button"
            onClick={onBack}
            className="self-start inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-black/60 hover:bg-black/80 text-sm text-white border border-white/10 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <div className="flex flex-col md:flex-row gap-8 items-start md:items-end pt-8">
            <div className="w-40 sm:w-52 aspect-[3/4] rounded-lg overflow-hidden border border-white/15 shrink-0 bg-[#1C1C1C]">
              <PosterArtwork
                src={movie.posterUrl}
                title={movie.title}
                subtitle={`${movie.releaseYear}`}
                category={movie.category}
              />
            </div>

            <div className="space-y-4 max-w-3xl">
              <h1 className="text-3xl sm:text-5xl font-display font-extrabold text-white tracking-tight">
                {movie.title}
              </h1>

              <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-sm text-[#A8A8A8] tabular-nums">
                <span>{movie.releaseYear}</span>
                <span aria-hidden="true">·</span>
                <span>{movie.durationMinutes} min</span>
                <span aria-hidden="true">·</span>
                <span>{movie.category}</span>
                <span aria-hidden="true">·</span>
                <span>{movie.certification || 'U/A'}</span>
                {movie.verifiedRating !== undefined && movie.verifiedRating > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-white font-semibold">
                      <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                      {movie.verifiedRating.toFixed(1)}
                    </span>
                  </>
                )}
              </div>

              <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                {movie.fullDescription}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {movie.streamingAvailable && (
                  <button
                    type="button"
                    onClick={() => onWatch(movie)}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#E50914] hover:bg-[#c80710] text-white text-sm font-semibold rounded-md transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Watch Now
                  </button>
                )}

                {movie.trailerUrl && (
                  <button
                    type="button"
                    onClick={() => setTrailerOpen((v) => !v)}
                    className="inline-flex items-center gap-2 px-5 py-3 bg-[#1C1C1C] hover:bg-white/15 text-white text-sm font-semibold rounded-md border border-white/15 transition-colors whitespace-nowrap"
                  >
                    <Film className="w-4 h-4" />
                    {trailerOpen ? 'Hide Trailer' : 'Watch Trailer'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleWatchlist(movie.id, 'movie')}
                  className="inline-flex items-center gap-2 px-4 py-3 bg-[#151515] hover:bg-[#1C1C1C] text-white text-sm font-medium rounded-md border border-white/15 transition-colors whitespace-nowrap"
                >
                  {inWatchlist ? (
                    <>
                      <Check className="w-4 h-4 text-[#E50914]" />
                      In Watchlist
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" />
                      Watchlist
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWatchlist(movie.id, 'movie', !isFavorite)}
                  aria-label="Favorite"
                  className={`p-3 rounded-md border transition-colors ${
                    isFavorite
                      ? 'bg-[#E50914]/15 border-[#E50914] text-[#E50914]'
                      : 'bg-[#151515] border-white/15 text-white hover:bg-[#1C1C1C]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-2 px-4 py-3 bg-[#151515] hover:bg-[#1C1C1C] text-white text-sm font-medium rounded-md border border-white/15 transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4" />
                  {copiedShare ? 'Link Copied' : 'Share'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content & Sidebar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 space-y-10">
        {trailerOpen && movie.trailerUrl && (
          <div className="bg-[#151515] border border-white/10 rounded-lg p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white">Official Trailer</h2>
            <video
              src={movie.trailerUrl}
              controls
              playsInline
              className="w-full max-h-[420px] rounded bg-black"
            />
          </div>
        )}

        <AdSlot
          placement="movie_detail"
          ads={ads}
          adsEnabled={adsEnabled}
          adsenseEnabled={adsenseEnabled}
          defaultAdsensePublisherId={defaultAdsensePublisherId}
          adConsentGranted={adConsentGranted}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            {/* Credits & Metadata */}
            <div className="bg-[#151515] border border-white/10 rounded-lg p-6 grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div>
                <p className="text-xs text-[#A8A8A8] mb-1">Genres</p>
                <p className="text-white font-medium">{movie.genres.join(' · ')}</p>
              </div>
              <div>
                <p className="text-xs text-[#A8A8A8] mb-1">Audio Languages</p>
                <p className="text-white font-medium">{movie.languages.join(' · ')}</p>
              </div>
              {movie.director && (
                <div>
                  <p className="text-xs text-[#A8A8A8] mb-1">Director</p>
                  <p className="text-white font-medium">{movie.director}</p>
                </div>
              )}
              {movie.cast && movie.cast.length > 0 && (
                <div>
                  <p className="text-xs text-[#A8A8A8] mb-1">Cast</p>
                  <p className="text-white font-medium">{movie.cast.join(', ')}</p>
                </div>
              )}
              <div className="sm:col-span-2 pt-3 border-t border-white/10 flex items-center justify-between gap-4 text-xs text-[#A8A8A8]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Rights Holder: {movie.copyrightOwner} ({movie.licenseStatus.replace('_', ' ')})
                </span>
                <span className="tabular-nums">
                  {movie.viewCount.toLocaleString()} views
                </span>
              </div>
            </div>

            {/* Authorized Download Section */}
            <section className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-display font-bold text-white">
                    Authorized Offline Downloads
                  </h2>
                  <p className="text-xs text-[#A8A8A8]">
                    Expiring signed download links generated only for licensed downloadable titles.
                  </p>
                </div>
              </div>

              {!licenseAllowsDownload || !movie.downloadRenditions?.length ? (
                <div className="p-4 rounded bg-[#1C1C1C] border border-white/10 text-sm text-[#A8A8A8]">
                  Offline downloads are not enabled under the current distribution license for this title. Streaming remains available above.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {movie.downloadRenditions.map((rendition) => (
                    <div
                      key={rendition.quality}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-md bg-[#1C1C1C] border border-white/10"
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-white tabular-nums">
                          {rendition.quality} HD MP4
                        </p>
                        <p className="text-xs text-[#A8A8A8] tabular-nums">
                          {rendition.fileSizeLabel} · {rendition.language} ·{' '}
                          {rendition.subtitlesIncluded ? 'Subtitles Included' : 'No Subtitles'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingQuality === rendition.quality}
                        onClick={() => handleDownload(rendition)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#E50914] hover:bg-[#c80710] disabled:opacity-50 text-white text-xs font-semibold rounded transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingQuality === rendition.quality
                          ? 'Authorizing...'
                          : `Download ${rendition.quality}`}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {downloadFeedback && (
                <p className="text-xs text-emerald-400">{downloadFeedback}</p>
              )}
            </section>
          </div>

          <aside className="space-y-6">
            <AdSlot
              placement="sidebar"
              ads={ads}
              adsEnabled={adsEnabled}
              adsenseEnabled={adsenseEnabled}
              defaultAdsensePublisherId={defaultAdsensePublisherId}
              adConsentGranted={adConsentGranted}
            />
          </aside>
        </div>

        {/* Related Movies */}
        {relatedMovies.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-display font-bold text-white">
              Related & Similar Cinema
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {relatedMovies.map((m) => (
                <MovieCard
                  key={m.id}
                  item={m}
                  type="movie"
                  onWatch={() => onWatch(m)}
                  onDetails={() => onNavigate(`/movie/${m.slug}`)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
