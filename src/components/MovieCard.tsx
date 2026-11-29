import React from 'react';
import { Bookmark, Check, Info, Play, Star } from 'lucide-react';
import type { Movie, Series } from '../types/lioncinema';
import { PosterArtwork } from './PosterArtwork';

interface MovieCardProps {
  item: Movie | Series;
  type: 'movie' | 'series';
  inWatchlist?: boolean;
  onWatch: () => void;
  onDetails: () => void;
  onToggleWatchlist?: () => void;
}

export function MovieCard({
  item,
  type,
  inWatchlist = false,
  onWatch,
  onDetails,
  onToggleWatchlist,
}: MovieCardProps) {
  const movie = type === 'movie' ? (item as Movie) : null;
  const primaryLang = item.languages?.[0] || 'Hindi';
  const primaryGenre = item.genres?.[0] || 'Drama';
  const contentTypeLabel = type === 'series' ? 'Web Series' : movie?.category || 'Feature Film';

  return (
    <article className="group flex flex-col bg-[#1C1C1C] rounded-lg overflow-hidden border border-white/10 hover:border-white/25 transition-all duration-200 shrink-0 w-[195px] sm:w-[215px]">
      <div
        onClick={onDetails}
        className="relative aspect-[3/4] w-full bg-[#151515] overflow-hidden cursor-pointer"
      >
        <PosterArtwork
          src={item.posterUrl}
          title={item.title}
          subtitle={`${item.releaseYear} · ${primaryLang}`}
          category={contentTypeLabel}
          className="group-hover:scale-[1.03] transition-transform duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end p-3">
          <div className="w-full flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onWatch();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#E50914] hover:bg-[#c80710] text-white text-xs font-semibold rounded transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Watch
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDetails();
              }}
              aria-label={`Details for ${item.title}`}
              className="p-2 bg-[#151515]/90 hover:bg-white/20 text-white rounded border border-white/15 transition-colors"
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="p-3.5 flex flex-col justify-between flex-1 gap-2">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3
              onClick={onDetails}
              className="text-sm font-semibold text-white leading-snug line-clamp-1 cursor-pointer hover:text-[#E50914] transition-colors"
            >
              {item.title}
            </h3>
            {onToggleWatchlist && (
              <button
                type="button"
                onClick={onToggleWatchlist}
                aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                className="text-[#A8A8A8] hover:text-white shrink-0 pt-0.5"
              >
                {inWatchlist ? (
                  <Check className="w-4 h-4 text-[#E50914]" />
                ) : (
                  <Bookmark className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          {/* Clean unboxed metadata with typographic separators (zero-pill rule) */}
          <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-[#A8A8A8] tabular-nums">
            <span>{item.releaseYear}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[75px]">{primaryLang}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[75px]">{primaryGenre}</span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#A8A8A8] pt-1 border-t border-white/5">
          <span className="truncate">{contentTypeLabel}</span>
          {movie?.verifiedRating !== undefined && movie.verifiedRating > 0 ? (
            <span className="inline-flex items-center gap-1 text-white font-medium tabular-nums shrink-0">
              <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
              {movie.verifiedRating.toFixed(1)}
            </span>
          ) : (
            <span className="text-[11px]">{item.isDemo ? 'Demo' : 'Licensed'}</span>
          )}
        </div>
      </div>
    </article>
  );
}
