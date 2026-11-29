import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Trash2, User as UserIcon } from 'lucide-react';
import type {
  Movie,
  Series,
  UserPrivateInfo,
  WatchHistoryItem,
  WatchlistItem,
} from '../types/lioncinema';
import {
  deleteUserAccountData,
  fetchUserPrivateInfo,
  updateUserPrivatePreferences,
} from '../lib/firestoreService';
import { MovieCard } from './MovieCard';

interface AccountViewProps {
  user: User | null;
  movies: Movie[];
  series: Series[];
  watchlist: WatchlistItem[];
  watchHistory: WatchHistoryItem[];
  onSignIn: () => void;
  onSignOut: () => void;
  onNavigate: (route: string) => void;
  onWatchMovie: (movie: Movie) => void;
  onWatchSeries: (ser: Series) => void;
  onToggleWatchlist: (mediaId: string, mediaType: 'movie' | 'series') => void;
  onConsentAdsChanged?: (consentAds: boolean) => void;
}

export function AccountView({
  user,
  movies,
  series,
  watchlist,
  watchHistory,
  onSignIn,
  onSignOut,
  onNavigate,
  onWatchMovie,
  onWatchSeries,
  onToggleWatchlist,
  onConsentAdsChanged,
}: AccountViewProps) {
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    fetchUserPrivateInfo(user.uid)
      .then((info) => setPrivateInfo(info))
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <UserIcon className="w-12 h-12 text-[#A8A8A8] mx-auto" />
        <h1 className="text-2xl font-display font-bold text-white">
          Sign In to Your LIONCINEMA Account
        </h1>
        <p className="text-sm text-[#A8A8A8]">
          Sync your watchlist, favorites, continue watching progress, and privacy preferences across devices.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-6 py-3 bg-[#E50914] hover:bg-[#c80710] text-white text-sm font-semibold rounded-md"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  const watchlistItems = watchlist
    .map((w) => {
      if (w.mediaType === 'movie') {
        const m = movies.find((item) => item.id === w.mediaId);
        return m ? { type: 'movie' as const, item: m, fav: w.isFavorite } : null;
      }
      const s = series.find((item) => item.id === w.mediaId);
      return s ? { type: 'series' as const, item: s, fav: w.isFavorite } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const favorites = watchlistItems.filter((w) => w.fav);

  const historyItems = watchHistory
    .map((h) => {
      if (h.mediaType === 'movie') {
        const m = movies.find((item) => item.id === h.mediaId);
        return m ? { history: h, title: m.title, slug: m.slug, movie: m } : null;
      }
      const s = series.find((item) => item.id === h.mediaId);
      return s ? { history: h, title: s.title, slug: s.slug, series: s } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const handlePreferenceChange = async (
    key: 'consentAnalytics' | 'consentAds',
    value: boolean
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await updateUserPrivatePreferences(user.uid, { [key]: value });
      setPrivateInfo((prev) => (prev ? { ...prev, [key]: value } : prev));
      if (key === 'consentAds') {
        onConsentAdsChanged?.(value);
      }
      setStatusMessage('Privacy preferences saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save privacy preferences.');
    }
  };

  const handleDeleteAccount = async () => {
    setErrorMessage(null);
    try {
      await deleteUserAccountData(user.uid);
      onSignOut();
      onNavigate('/');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete account data.');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-10">
      <div className="bg-[#151515] border border-white/10 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Profile'}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-full object-cover border border-white/15"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-[#1C1C1C] flex items-center justify-center">
              <UserIcon className="w-6 h-6 text-[#A8A8A8]" />
            </div>
          )}
          <div>
            <h1 className="text-xl font-display font-bold text-white">
              {user.displayName || 'Viewer'}
            </h1>
            <p className="text-sm text-[#A8A8A8]">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="px-4 py-2 bg-[#1C1C1C] hover:bg-white/10 border border-white/10 rounded-md text-xs font-medium text-white self-start sm:self-auto"
        >
          Sign Out
        </button>
      </div>

      {/* Watchlist */}
      <section className="space-y-4">
        <h2 className="text-xl font-display font-bold text-white">My Watchlist</h2>
        {watchlistItems.length === 0 ? (
          <div className="bg-[#151515] border border-white/10 rounded-lg p-8 text-sm text-[#A8A8A8]">
            Your watchlist is empty. Click the bookmark icon on any movie or series to save it here.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {watchlistItems.map((entry) => (
              <MovieCard
                key={`${entry.type}_${entry.item.id}`}
                item={entry.item}
                type={entry.type}
                inWatchlist
                onWatch={() =>
                  entry.type === 'movie'
                    ? onWatchMovie(entry.item as Movie)
                    : onWatchSeries(entry.item as Series)
                }
                onDetails={() =>
                  onNavigate(
                    entry.type === 'movie'
                      ? `/movie/${entry.item.slug}`
                      : `/series/${entry.item.slug}`
                  )
                }
                onToggleWatchlist={() => onToggleWatchlist(entry.item.id, entry.type)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Favorites */}
      {favorites.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-display font-bold text-white">Favorites</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {favorites.map((entry) => (
              <MovieCard
                key={`fav_${entry.type}_${entry.item.id}`}
                item={entry.item}
                type={entry.type}
                inWatchlist
                onWatch={() =>
                  entry.type === 'movie'
                    ? onWatchMovie(entry.item as Movie)
                    : onWatchSeries(entry.item as Series)
                }
                onDetails={() =>
                  onNavigate(
                    entry.type === 'movie'
                      ? `/movie/${entry.item.slug}`
                      : `/series/${entry.item.slug}`
                  )
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* Watch History */}
      <section className="space-y-4">
        <h2 className="text-xl font-display font-bold text-white">Watch History</h2>
        {historyItems.length === 0 ? (
          <div className="bg-[#151515] border border-white/10 rounded-lg p-8 text-sm text-[#A8A8A8]">
            No playback history recorded yet.
          </div>
        ) : (
          <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/10">
            {historyItems.map((h) => {
              const pct =
                h.history.durationSeconds > 0
                  ? Math.round((h.history.progressSeconds / h.history.durationSeconds) * 100)
                  : 0;
              return (
                <div
                  key={h.history.id}
                  className="p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{h.title}</p>
                    <p className="text-xs text-[#A8A8A8] tabular-nums">
                      Watched {pct}% · {h.history.completed ? 'Completed' : 'In Progress'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        h.history.mediaType === 'movie'
                          ? `/movie/${h.slug}`
                          : `/series/${h.slug}`
                      )
                    }
                    className="px-3.5 py-1.5 bg-[#1C1C1C] hover:bg-white/10 border border-white/10 rounded text-xs text-white"
                  >
                    Open
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Privacy & Account Deletion */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4">
          <h2 className="text-lg font-display font-bold text-white">
            Privacy & Consent Settings
          </h2>
          <label className="flex items-center justify-between gap-4 text-sm text-white">
            <span>Privacy-conscious playback analytics</span>
            <input
              type="checkbox"
              checked={privateInfo?.consentAnalytics ?? true}
              onChange={(e) => handlePreferenceChange('consentAnalytics', e.target.checked)}
              className="accent-[#E50914] w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between gap-4 text-sm text-white">
            <span>Sponsored partner placements</span>
            <input
              type="checkbox"
              checked={privateInfo?.consentAds ?? true}
              onChange={(e) => handlePreferenceChange('consentAds', e.target.checked)}
              className="accent-[#E50914] w-4 h-4"
            />
          </label>
          {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
          {errorMessage && <p className="text-xs text-red-400">{errorMessage}</p>}
        </div>

        <div className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4">
          <h2 className="text-lg font-display font-bold text-white">
            Account Data Deletion
          </h2>
          <p className="text-xs text-[#A8A8A8] leading-relaxed">
            Permanently remove your LIONCINEMA profile, watchlist, watch history, and stored preferences from Firestore.
          </p>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#1C1C1C] hover:bg-red-950/60 border border-red-500/40 text-red-400 text-xs font-semibold rounded"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete My Account Data
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
              >
                Confirm Permanent Deletion
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-2 bg-[#1C1C1C] text-xs text-white rounded"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
