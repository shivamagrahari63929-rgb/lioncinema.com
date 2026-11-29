import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, Check, Play, ShieldCheck } from 'lucide-react';
import type { Advertisement, Episode, Series } from '../types/lioncinema';
import { DEMO_EPISODES } from '../data/demoCatalog';
import { fetchSeriesEpisodes } from '../lib/firestoreService';
import { AdSlot } from './AdSlot';
import { PosterArtwork } from './PosterArtwork';

interface SeriesDetailViewProps {
  series: Series;
  ads: Advertisement[];
  adsEnabled: boolean;
  adsenseEnabled?: boolean;
  defaultAdsensePublisherId?: string;
  adConsentGranted: boolean;
  inWatchlist: boolean;
  onBack: () => void;
  onWatchEpisode: (series: Series, episode: Episode, allEpisodes: Episode[]) => void;
  onToggleWatchlist: (mediaId: string, mediaType: 'movie' | 'series') => void;
}

export function SeriesDetailView({
  series,
  ads,
  adsEnabled,
  adsenseEnabled = true,
  defaultAdsensePublisherId,
  adConsentGranted,
  inWatchlist,
  onBack,
  onWatchEpisode,
  onToggleWatchlist,
}: SeriesDetailViewProps) {
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSeason, setSelectedSeason] = useState(1);

  useEffect(() => {
    setSelectedSeason(1);
  }, [series.id]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const list = await fetchSeriesEpisodes(series.id, false);
        if (active) {
          if (list.length > 0) {
            setEpisodes(list);
          } else if (series.isDemo && DEMO_EPISODES[series.id]) {
            setEpisodes(DEMO_EPISODES[series.id] as Episode[]);
          } else {
            setEpisodes([]);
          }
        }
      } catch {
        if (active && series.isDemo && DEMO_EPISODES[series.id]) {
          setEpisodes(DEMO_EPISODES[series.id] as Episode[]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [series]);

  const seasons = Array.from(
    { length: Math.max(1, series.seasonsCount) },
    (_, i) => i + 1
  );
  const seasonEpisodes = episodes.filter((e) => e.seasonNumber === selectedSeason);

  return (
    <div className="pb-16">
      <div className="relative min-h-[360px] bg-[#151515] border-b border-white/10 overflow-hidden">
        <div className="absolute inset-0">
          <PosterArtwork
            src={series.backdropUrl || series.posterUrl}
            title={series.title}
            aspect="backdrop"
            category="Web Series"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080808] via-[#080808]/75 to-black/40" />
        </div>

        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-black/60 hover:bg-black/80 text-sm text-white border border-white/10 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>

          <div className="flex flex-col md:flex-row gap-8 items-start md:items-end">
            <div className="w-40 sm:w-48 aspect-[3/4] rounded-lg overflow-hidden border border-white/15 shrink-0 bg-[#1C1C1C]">
              <PosterArtwork src={series.posterUrl} title={series.title} category="Web Series" />
            </div>

            <div className="space-y-4 max-w-3xl">
              <h1 className="text-3xl sm:text-5xl font-display font-extrabold text-white tracking-tight">
                {series.title}
              </h1>
              <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-sm text-[#A8A8A8] tabular-nums">
                <span>{series.releaseYear}</span>
                <span aria-hidden="true">·</span>
                <span>{series.seasonsCount} {series.seasonsCount === 1 ? 'Season' : 'Seasons'}</span>
                <span aria-hidden="true">·</span>
                <span>{series.genres.join(' / ')}</span>
                <span aria-hidden="true">·</span>
                <span>{series.languages.join(' / ')}</span>
              </div>
              <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                {series.description}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {episodes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onWatchEpisode(series, episodes[0], episodes)}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#E50914] hover:bg-[#c80710] text-white text-sm font-semibold rounded-md transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Watch S1 E1
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(series.id, 'series')}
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
              </div>
              <p className="inline-flex items-center gap-1.5 text-xs text-[#A8A8A8]">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Rights Holder: {series.copyrightOwner}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 space-y-6">
        <AdSlot
          placement="in_content"
          ads={ads}
          adsEnabled={adsEnabled}
          adsenseEnabled={adsenseEnabled}
          defaultAdsensePublisherId={defaultAdsensePublisherId}
          adConsentGranted={adConsentGranted}
        />

        <div className="flex items-center justify-between flex-wrap gap-4 border-b border-white/10 pb-4">
          <h2 className="text-xl font-display font-bold text-white">Episodes</h2>
          <div className="flex items-center gap-2 overflow-x-auto">
            {seasons.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSelectedSeason(s)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  selectedSeason === s
                    ? 'bg-[#E50914] text-white'
                    : 'bg-[#151515] text-[#A8A8A8] hover:text-white border border-white/10'
                }`}
              >
                Season {s}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 rounded-lg bg-[#151515] animate-pulse" />
            ))}
          </div>
        ) : seasonEpisodes.length === 0 ? (
          <div className="bg-[#151515] border border-white/10 rounded-lg p-8 text-center text-sm text-[#A8A8A8]">
            No episodes published for Season {selectedSeason} yet.
          </div>
        ) : (
          <div className="space-y-3">
            {seasonEpisodes.map((ep) => (
              <div
                key={ep.id}
                className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-lg bg-[#151515] border border-white/10 hover:border-white/25 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-32 aspect-video rounded overflow-hidden bg-[#1C1C1C] shrink-0">
                    <PosterArtwork
                      src={ep.thumbnailUrl || series.backdropUrl}
                      title={`E${ep.episodeNumber} · ${ep.title}`}
                      aspect="backdrop"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-[#A8A8A8] tabular-nums">
                      Season {ep.seasonNumber} · Episode {ep.episodeNumber} · {ep.durationMinutes} min
                    </p>
                    <h3 className="text-base font-semibold text-white truncate">
                      {ep.title}
                    </h3>
                    {ep.description && (
                      <p className="text-xs text-[#A8A8A8] line-clamp-2">{ep.description}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onWatchEpisode(series, ep, episodes)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#E50914] hover:bg-[#c80710] text-white text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play Episode
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
