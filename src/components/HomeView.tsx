import React, { useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  Star,
} from 'lucide-react';
import type {
  Advertisement,
  Movie,
  Series,
  WatchHistoryItem,
  WatchlistItem,
} from '../types/lioncinema';
import { AdSlot } from './AdSlot';
import { MovieCard } from './MovieCard';
import { PosterArtwork } from './PosterArtwork';

interface HomeViewProps {
  movies: Movie[];
  series: Series[];
  ads: Advertisement[];
  adsEnabled: boolean;
  adsenseEnabled?: boolean;
  defaultAdsensePublisherId?: string;
  adConsentGranted: boolean;
  watchlist: WatchlistItem[];
  watchHistory: WatchHistoryItem[];
  loading: boolean;
  isCatalogDemoFallback: boolean;
  onNavigate: (route: string) => void;
  onWatchMovie: (movie: Movie) => void;
  onWatchSeries: (ser: Series) => void;
  onToggleWatchlist: (mediaId: string, mediaType: 'movie' | 'series') => void;
}

function CarouselRow({
  title,
  items,
  type,
  watchlistIds,
  onWatchMovie,
  onWatchSeries,
  onNavigate,
  onToggleWatchlist,
}: {
  title: string;
  items: (Movie | Series)[];
  type: 'movie' | 'series';
  watchlistIds: Set<string>;
  onWatchMovie: (m: Movie) => void;
  onWatchSeries: (s: Series) => void;
  onNavigate: (route: string) => void;
  onToggleWatchlist: (mediaId: string, mediaType: 'movie' | 'series') => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (items.length === 0) return null;

  const scroll = (dir: -1 | 1) => {
    if (!scrollerRef.current) return;
    scrollerRef.current.scrollBy({ left: dir * 680, behavior: 'smooth' });
  };

  return (
    <section className="space-y-3.5" aria-label={title}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg sm:text-xl font-display font-bold text-white tracking-tight">
          {title}
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label={`Scroll ${title} left`}
            className="p-1.5 rounded-md bg-[#151515] hover:bg-[#1C1C1C] border border-white/10 text-[#A8A8A8] hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label={`Scroll ${title} right`}
            className="p-1.5 rounded-md bg-[#151515] hover:bg-[#1C1C1C] border border-white/10 text-[#A8A8A8] hover:text-white transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex items-stretch gap-4 overflow-x-auto no-scrollbar pb-2 scroll-smooth"
      >
        {items.map((item) => (
          <MovieCard
            key={item.id}
            item={item}
            type={type}
            inWatchlist={watchlistIds.has(item.id)}
            onWatch={() =>
              type === 'movie'
                ? onWatchMovie(item as Movie)
                : onWatchSeries(item as Series)
            }
            onDetails={() =>
              onNavigate(
                type === 'movie' ? `/movie/${item.slug}` : `/series/${item.slug}`
              )
            }
            onToggleWatchlist={() => onToggleWatchlist(item.id, type)}
          />
        ))}
      </div>
    </section>
  );
}

export function HomeView({
  movies,
  series,
  ads,
  adsEnabled,
  adsenseEnabled = true,
  defaultAdsensePublisherId,
  adConsentGranted,
  watchlist,
  watchHistory,
  loading,
  isCatalogDemoFallback,
  onNavigate,
  onWatchMovie,
  onWatchSeries,
  onToggleWatchlist,
}: HomeViewProps) {
  const [selectedShelfFilter, setSelectedShelfFilter] = useState<string>('All');
  const watchlistIds = new Set(watchlist.map((w) => w.mediaId));

  const heroMovie = movies.find((m) => m.featured) || movies[0];

  const shelfCategories = [
    'All',
    'Bollywood',
    'Hollywood',
    'South Indian',
    'Hindi Dubbed',
    'Punjabi',
    'Tamil',
    'Telugu',
    'Malayalam',
    'Kannada',
    'Documentary',
    'Animation',
  ];

  const byCategory = (cat: string) =>
    movies.filter(
      (m) =>
        m.category.toLowerCase() === cat.toLowerCase() ||
        m.languages.some((l) => l.toLowerCase() === cat.toLowerCase())
    );

  const featuredMovies = movies.filter((m) => m.featured);
  const trendingMovies = movies.filter((m) => m.trending);
  const latestMovies = [...movies].sort((a, b) => b.releaseYear - a.releaseYear);
  const mostViewedMovies = [...movies].sort((a, b) => b.viewCount - a.viewCount);
  const recentlyAdded = [...movies].reverse();
  const recommendedMovies = [...movies].sort(
    (a, b) => (b.verifiedRating || 0) - (a.verifiedRating || 0)
  );

  const continueWatchingMovies = watchHistory
    .filter((h) => h.mediaType === 'movie' && !h.completed && h.progressSeconds > 5)
    .map((h) => movies.find((m) => m.id === h.mediaId))
    .filter((m): m is Movie => Boolean(m));

  const filteredMovies =
    selectedShelfFilter === 'All' ? null : byCategory(selectedShelfFilter);

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-10">
        <div className="w-full h-[460px] rounded-xl bg-[#151515] animate-pulse border border-white/10" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="aspect-[3/4] rounded-lg bg-[#151515] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-8">
      {/* Below Navigation Ad */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-4">
        <AdSlot
          placement="below_navigation"
          ads={ads}
          adsEnabled={adsEnabled}
          adsenseEnabled={adsenseEnabled}
          defaultAdsensePublisherId={defaultAdsensePublisherId}
          adConsentGranted={adConsentGranted}
        />
      </div>

      {/* Hero Banner */}
      {heroMovie && (
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#151515] min-h-[440px] sm:min-h-[520px] flex items-end">
            <div className="absolute inset-0">
              <PosterArtwork
                src={heroMovie.backdropUrl || heroMovie.posterUrl}
                title={heroMovie.title}
                aspect="backdrop"
                category={heroMovie.category}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#080808] via-[#080808]/80 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#080808] via-[#080808]/35 to-transparent" />
            </div>

            <div className="relative z-10 p-6 sm:p-10 lg:p-14 max-w-2xl space-y-4">
              {isCatalogDemoFallback && (
                <p className="text-xs font-medium text-[#A8A8A8]">
                  Development Preview Catalog · Sign in as Admin to publish or upload original titles
                </p>
              )}

              <h1 className="text-3xl sm:text-5xl font-display font-extrabold text-white tracking-tight leading-[1.08]">
                {heroMovie.title}
              </h1>

              {/* Unboxed metadata line */}
              <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-sm text-[#A8A8A8] tabular-nums">
                <span>{heroMovie.releaseYear}</span>
                <span aria-hidden="true">·</span>
                <span>{heroMovie.category}</span>
                <span aria-hidden="true">·</span>
                <span>{heroMovie.durationMinutes} min</span>
                <span aria-hidden="true">·</span>
                <span>{heroMovie.languages.join(' / ')}</span>
                {heroMovie.verifiedRating !== undefined && heroMovie.verifiedRating > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-white font-semibold">
                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                      {heroMovie.verifiedRating.toFixed(1)}
                    </span>
                  </>
                )}
              </div>

              <p className="text-sm sm:text-base text-white/90 leading-relaxed line-clamp-3">
                {heroMovie.shortDescription}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onWatchMovie(heroMovie)}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#E50914] hover:bg-[#c80710] text-white text-sm font-semibold rounded-md transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Watch Now
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(`/movie/${heroMovie.slug}`)}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#1C1C1C]/90 hover:bg-[#1C1C1C] text-white text-sm font-semibold rounded-md border border-white/15 transition-colors whitespace-nowrap"
                >
                  <Info className="w-4 h-4" />
                  More Details
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(heroMovie.id, 'movie')}
                  aria-label="Toggle watchlist"
                  className="inline-flex items-center gap-2 px-4 py-3 bg-[#151515]/90 hover:bg-[#1C1C1C] text-white text-sm font-medium rounded-md border border-white/15 transition-colors whitespace-nowrap"
                >
                  {watchlistIds.has(heroMovie.id) ? (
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
            </div>
          </div>

          {/* Hero Section Ad Placement */}
          <div className="mt-4">
            <AdSlot
              placement="hero_section"
              ads={ads}
              adsEnabled={adsEnabled}
              adsenseEnabled={adsenseEnabled}
              defaultAdsensePublisherId={defaultAdsensePublisherId}
              adConsentGranted={adConsentGranted}
            />
          </div>
        </section>
      )}

      {/* Interactive Category Filter Bar */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {shelfCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedShelfFilter(cat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedShelfFilter === cat
                  ? 'bg-[#E50914] text-white'
                  : 'bg-[#151515] text-[#A8A8A8] hover:text-white border border-white/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Main Content Shelves */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
        {filteredMovies ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-display font-bold text-white">
                {selectedShelfFilter} Cinema
              </h2>
              <button
                type="button"
                onClick={() => setSelectedShelfFilter('All')}
                className="text-xs text-[#A8A8A8] hover:text-white underline"
              >
                Show All Shelves
              </button>
            </div>
            {filteredMovies.length === 0 ? (
              <div className="bg-[#151515] border border-white/10 rounded-lg p-10 text-center text-sm text-[#A8A8A8]">
                No titles published in {selectedShelfFilter} yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {filteredMovies.map((m) => (
                  <MovieCard
                    key={m.id}
                    item={m}
                    type="movie"
                    inWatchlist={watchlistIds.has(m.id)}
                    onWatch={() => onWatchMovie(m)}
                    onDetails={() => onNavigate(`/movie/${m.slug}`)}
                    onToggleWatchlist={() => onToggleWatchlist(m.id, 'movie')}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {continueWatchingMovies.length > 0 && (
              <CarouselRow
                title="Continue Watching"
                items={continueWatchingMovies}
                type="movie"
                watchlistIds={watchlistIds}
                onWatchMovie={onWatchMovie}
                onWatchSeries={onWatchSeries}
                onNavigate={onNavigate}
                onToggleWatchlist={onToggleWatchlist}
              />
            )}

            <CarouselRow
              title="Featured Content"
              items={featuredMovies}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Trending Movies"
              items={trendingMovies}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <AdSlot
              placement="between_rows"
              ads={ads}
              adsEnabled={adsEnabled}
              adsenseEnabled={adsenseEnabled}
              defaultAdsensePublisherId={defaultAdsensePublisherId}
              adConsentGranted={adConsentGranted}
            />

            <CarouselRow
              title="Latest Releases"
              items={latestMovies}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Web Series"
              items={series}
              type="series"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Bollywood Movies"
              items={byCategory('Bollywood')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Hollywood Movies"
              items={byCategory('Hollywood')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="South Indian Movies"
              items={byCategory('South Indian')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Hindi Dubbed Movies"
              items={byCategory('Hindi Dubbed')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Punjabi Movies"
              items={byCategory('Punjabi')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Tamil Movies"
              items={byCategory('Tamil')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Telugu Movies"
              items={byCategory('Telugu')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Malayalam Movies"
              items={byCategory('Malayalam')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Kannada Movies"
              items={byCategory('Kannada')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Documentaries"
              items={byCategory('Documentary')}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Most Viewed"
              items={mostViewedMovies}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Recently Added"
              items={recentlyAdded}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />

            <CarouselRow
              title="Recommended For You"
              items={recommendedMovies}
              type="movie"
              watchlistIds={watchlistIds}
              onWatchMovie={onWatchMovie}
              onWatchSeries={onWatchSeries}
              onNavigate={onNavigate}
              onToggleWatchlist={onToggleWatchlist}
            />
          </>
        )}

        <AdSlot
          placement="mobile_banner"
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
