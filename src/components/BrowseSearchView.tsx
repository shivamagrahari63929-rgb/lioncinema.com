import React, { useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { Movie, Series, TaxonomyItem, WatchlistItem } from '../types/lioncinema';
import { MovieCard } from './MovieCard';

interface BrowseSearchViewProps {
  initialType?: 'all' | 'movie' | 'series';
  movies: Movie[];
  series: Series[];
  genres: TaxonomyItem[];
  languages: TaxonomyItem[];
  watchlist: WatchlistItem[];
  onNavigate: (route: string) => void;
  onWatchMovie: (movie: Movie) => void;
  onWatchSeries: (ser: Series) => void;
  onToggleWatchlist: (mediaId: string, mediaType: 'movie' | 'series') => void;
}

export function BrowseSearchView({
  initialType = 'all',
  movies,
  series,
  genres,
  languages,
  watchlist,
  onNavigate,
  onWatchMovie,
  onWatchSeries,
  onToggleWatchlist,
}: BrowseSearchViewProps) {
  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [contentType, setContentType] = useState<'all' | 'movie' | 'series'>(initialType);
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [selectedLanguage, setSelectedLanguage] = useState('All');
  const [selectedYear, setSelectedYear] = useState('All');
  const [sortBy, setSortBy] = useState<'latest' | 'popular' | 'most_viewed' | 'highest_rated'>('latest');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  useEffect(() => {
    setContentType(initialType);
    setPage(1);
  }, [initialType]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(rawQuery.trim().toLowerCase());
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [rawQuery]);

  const watchlistIds = new Set(watchlist.map((w) => w.mediaId));

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    movies.forEach((m) => years.add(m.releaseYear));
    series.forEach((s) => years.add(s.releaseYear));
    return Array.from(years).sort((a, b) => b - a);
  }, [movies, series]);

  const combinedResults = useMemo(() => {
    type CombinedItem =
      | { kind: 'movie'; data: Movie }
      | { kind: 'series'; data: Series };

    const items: CombinedItem[] = [];
    if (contentType === 'all' || contentType === 'movie') {
      movies.forEach((m) => items.push({ kind: 'movie', data: m }));
    }
    if (contentType === 'all' || contentType === 'series') {
      series.forEach((s) => items.push({ kind: 'series', data: s }));
    }

    const filtered = items.filter(({ kind, data }) => {
      if (selectedGenre !== 'All' && !data.genres.includes(selectedGenre)) return false;
      if (selectedLanguage !== 'All' && !data.languages.includes(selectedLanguage)) return false;
      if (selectedYear !== 'All' && String(data.releaseYear) !== selectedYear) return false;

      if (debouncedQuery) {
        const movieData = kind === 'movie' ? (data as Movie) : null;
        const haystack = [
          data.title,
          data.genres.join(' '),
          data.languages.join(' '),
          String(data.releaseYear),
          kind === 'series' ? 'web series' : movieData?.category || 'movie',
          movieData?.director || '',
          ...(movieData?.cast || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(debouncedQuery)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'latest') return b.data.releaseYear - a.data.releaseYear;
      if (sortBy === 'most_viewed' || sortBy === 'popular') {
        return b.data.viewCount - a.data.viewCount;
      }
      const rA = a.kind === 'movie' ? (a.data as Movie).verifiedRating || 0 : 0;
      const rB = b.kind === 'movie' ? (b.data as Movie).verifiedRating || 0 : 0;
      return rB - rA;
    });

    return filtered;
  }, [
    contentType,
    debouncedQuery,
    movies,
    selectedGenre,
    selectedLanguage,
    selectedYear,
    series,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(combinedResults.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = combinedResults.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetFilters = () => {
    setRawQuery('');
    setContentType('all');
    setSelectedGenre('All');
    setSelectedLanguage('All');
    setSelectedYear('All');
    setSortBy('latest');
    setPage(1);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
            {contentType === 'movie'
              ? 'Movies Catalog'
              : contentType === 'series'
              ? 'Web Series Catalog'
              : 'Browse & Search'}
          </h1>
          <p className="text-sm text-[#A8A8A8]">
            Search by title, actor, director, language, genre, or release year.
          </p>
        </div>

        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-[#A8A8A8] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            placeholder="Search titles, cast, directors..."
            className="w-full pl-10 pr-9 py-2.5 bg-[#151515] border border-white/15 focus:border-[#E50914] rounded-md text-sm text-white placeholder-[#A8A8A8] outline-none"
          />
          {rawQuery && (
            <button
              type="button"
              onClick={() => setRawQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A8A8A8] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-[#151515] border border-white/10 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] text-[#A8A8A8] mb-1">Type</label>
          <select
            value={contentType}
            onChange={(e) => {
              setContentType(e.target.value as 'all' | 'movie' | 'series');
              setPage(1);
            }}
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          >
            <option value="all">Movies & Series</option>
            <option value="movie">Movies Only</option>
            <option value="series">Web Series Only</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#A8A8A8] mb-1">Genre</label>
          <select
            value={selectedGenre}
            onChange={(e) => {
              setSelectedGenre(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          >
            <option value="All">All Genres</option>
            {genres.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#A8A8A8] mb-1">Language</label>
          <select
            value={selectedLanguage}
            onChange={(e) => {
              setSelectedLanguage(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          >
            <option value="All">All Languages</option>
            {languages.map((l) => (
              <option key={l.id} value={l.name}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#A8A8A8] mb-1">Release Year</label>
          <select
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          >
            <option value="All">All Years</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#A8A8A8] mb-1">Sort By</label>
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as 'latest' | 'popular' | 'most_viewed' | 'highest_rated'
              )
            }
            className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
          >
            <option value="latest">Latest Releases</option>
            <option value="popular">Popular</option>
            <option value="most_viewed">Most Viewed</option>
            <option value="highest_rated">Highest Rated</option>
          </select>
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-[#A8A8A8] tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Showing {combinedResults.length} results
        </span>
        <button
          type="button"
          onClick={resetFilters}
          className="hover:text-white underline"
        >
          Reset Filters
        </button>
      </div>

      {paginated.length === 0 ? (
        <div className="bg-[#151515] border border-white/10 rounded-lg p-12 text-center space-y-3">
          <p className="text-base font-medium text-white">No matching titles found</p>
          <p className="text-sm text-[#A8A8A8]">
            Try clearing one or more filters or searching for another actor, director, or language.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded-md"
          >
            Reset Search
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {paginated.map(({ kind, data }) => (
              <MovieCard
                key={`${kind}_${data.id}`}
                item={data}
                type={kind}
                inWatchlist={watchlistIds.has(data.id)}
                onWatch={() =>
                  kind === 'movie'
                    ? onWatchMovie(data as Movie)
                    : onWatchSeries(data as Series)
                }
                onDetails={() =>
                  onNavigate(
                    kind === 'movie' ? `/movie/${data.slug}` : `/series/${data.slug}`
                  )
                }
                onToggleWatchlist={() => onToggleWatchlist(data.id, kind)}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(Math.max(1, safePage - 1))}
                className="px-3.5 py-2 bg-[#151515] disabled:opacity-40 border border-white/10 rounded text-xs text-white"
              >
                Previous
              </button>
              <span className="text-xs text-[#A8A8A8] tabular-nums px-2">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                className="px-3.5 py-2 bg-[#151515] disabled:opacity-40 border border-white/10 rounded text-xs text-white"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
