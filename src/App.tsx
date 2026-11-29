import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_GENRES,
  DEFAULT_LANGUAGES,
  DEFAULT_SITE_SETTINGS,
  DEMO_ADS,
  DEMO_EPISODES,
  DEMO_MOVIES,
  DEMO_SERIES,
} from './data/demoCatalog';
import { auth, googleProvider } from './lib/firebase';
import { isValidAdSensePublisherId, loadAdSenseScript } from './lib/adsense';
import {
  checkIsAdminUser,
  fetchSeriesEpisodes,
  fetchSiteSettings,
  fetchUserPrivateInfo,
  saveWatchProgress,
  subscribeActiveAds,
  subscribePublishedMovies,
  subscribePublishedSeries,
  subscribeTaxonomy,
  subscribeWatchHistory,
  subscribeWatchlist,
  syncUserProfileOnSignIn,
  toggleWatchlistItem,
  updateUserPrivatePreferences,
} from './lib/firestoreService';
import type {
  Advertisement,
  Episode,
  Movie,
  Series,
  SiteSettings,
  TaxonomyItem,
  WatchHistoryItem,
  WatchlistItem,
} from './types/lioncinema';
import { AccountView } from './components/AccountView';
import { AdSlot } from './components/AdSlot';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { BrowseSearchView } from './components/BrowseSearchView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LegalPagesView, type LegalSlug } from './components/LegalPagesView';
import { MovieDetailView } from './components/MovieDetailView';
import { SeriesDetailView } from './components/SeriesDetailView';
import { VideoPlayerModal, type PlaybackTarget } from './components/VideoPlayerModal';

function getRouteFromHash(): string {
  if (typeof window === 'undefined') return '/';
  const raw = window.location.hash.replace(/^#/, '');
  return raw || '/';
}

export default function App() {
  const [route, setRoute] = useState<string>(getRouteFromHash);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  // Firestore catalog states
  const [firestoreMovies, setFirestoreMovies] = useState<Movie[]>([]);
  const [firestoreSeries, setFirestoreSeries] = useState<Series[]>([]);
  const [categories, setCategories] = useState<TaxonomyItem[]>(DEFAULT_CATEGORIES as TaxonomyItem[]);
  const [genres, setGenres] = useState<TaxonomyItem[]>(DEFAULT_GENRES as TaxonomyItem[]);
  const [languages, setLanguages] = useState<TaxonomyItem[]>(DEFAULT_LANGUAGES as TaxonomyItem[]);
  const [firestoreAds, setFirestoreAds] = useState<Advertisement[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [catalogLoading, setCatalogLoading] = useState(true);

  // User data
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchHistory, setWatchHistory] = useState<WatchHistoryItem[]>([]);

  // Player & Consent state
  const [playbackTarget, setPlaybackTarget] = useState<PlaybackTarget | null>(null);
  const [episodeQueue, setEpisodeQueue] = useState<{
    series: Series;
    episodes: Episode[];
    currentIndex: number;
  } | null>(null);
  const [adConsentGranted, setAdConsentGranted] = useState<boolean>(() => {
    try {
      const stored = typeof window !== 'undefined' ? window.localStorage.getItem('lioncinema_ad_consent') : null;
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });
  const [consentModalOpen, setConsentModalOpen] = useState(false);

  const persistAdConsent = (granted: boolean) => {
    setAdConsentGranted(granted);
    try {
      window.localStorage.setItem('lioncinema_ad_consent', String(granted));
    } catch {
      // Ignore storage access restriction
    }
  };

  // Sync hash navigation
  useEffect(() => {
    const onHashChange = () => {
      setRoute(getRouteFromHash());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (nextRoute: string) => {
    const normalized = nextRoute.startsWith('/') ? nextRoute : `/${nextRoute}`;
    window.location.hash = `#${normalized}`;
    setRoute(normalized);
  };

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await syncUserProfileOnSignIn(nextUser);
          const [adminFlag, privateInfo] = await Promise.all([
            checkIsAdminUser(nextUser),
            fetchUserPrivateInfo(nextUser.uid).catch(() => null),
          ]);
          setIsAdmin(adminFlag);
          if (privateInfo && typeof privateInfo.consentAds === 'boolean') {
            persistAdConsent(privateInfo.consentAds);
          }
        } catch {
          setIsAdmin(false);
        }
      } else {
        setIsAdmin(false);
        setWatchlist([]);
        setWatchHistory([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Public catalog subscriptions
  useEffect(() => {
    const unsubMovies = subscribePublishedMovies((list) => {
      setFirestoreMovies(list);
      setCatalogLoading(false);
    });
    const unsubSeries = subscribePublishedSeries(setFirestoreSeries);
    const unsubCats = subscribeTaxonomy('categories', false, (list) => {
      if (list.length > 0) setCategories(list);
    });
    const unsubGenres = subscribeTaxonomy('genres', false, (list) => {
      if (list.length > 0) setGenres(list);
    });
    const unsubLangs = subscribeTaxonomy('languages', false, (list) => {
      if (list.length > 0) setLanguages(list);
    });
    const unsubAds = subscribeActiveAds(false, setFirestoreAds);
    fetchSiteSettings().then(setSiteSettings).catch(() => {});

    return () => {
      unsubMovies();
      unsubSeries();
      unsubCats();
      unsubGenres();
      unsubLangs();
      unsubAds();
    };
  }, []);

  // User watchlist & history subscriptions (only when auth ready & signed in)
  useEffect(() => {
    if (!authReady || !user) return;
    const unsubWl = subscribeWatchlist(user.uid, setWatchlist);
    const unsubWh = subscribeWatchHistory(user.uid, setWatchHistory);
    return () => {
      unsubWl();
      unsubWh();
    };
  }, [authReady, user]);

  // Load Google AdSense Auto Ads script once if enabled globally and consented
  useEffect(() => {
    const pubId = (siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId || '').trim();
    if (
      !siteSettings.adsEnabled ||
      siteSettings.adsenseEnabled === false ||
      !siteSettings.adsenseAutoAdsEnabled ||
      !adConsentGranted ||
      route === '/admin' ||
      !isValidAdSensePublisherId(pubId)
    ) {
      return;
    }
    loadAdSenseScript(pubId).catch(() => {});
  }, [
    siteSettings.adsEnabled,
    siteSettings.adsenseEnabled,
    siteSettings.adsenseAutoAdsEnabled,
    siteSettings.adsenseDefaultPublisherId,
    siteSettings.adsenseClientId,
    adConsentGranted,
    route,
  ]);

  // Use Firestore records when populated; fallback to clearly labeled demo showcase in dev preview
  const isCatalogDemoFallback = firestoreMovies.length === 0;
  const activeMovies: Movie[] = isCatalogDemoFallback
    ? (DEMO_MOVIES as Movie[])
    : firestoreMovies;
  const activeSeries: Series[] =
    firestoreSeries.length === 0 ? (DEMO_SERIES as Series[]) : firestoreSeries;
  const activeAds: Advertisement[] =
    firestoreAds.length === 0 ? (DEMO_ADS as Advertisement[]) : firestoreAds;

  const handleSignIn = async () => {
    setAuthMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleToggleWatchlist = async (
    mediaId: string,
    mediaType: 'movie' | 'series',
    favorite?: boolean
  ) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const existing = watchlist.find((w) => w.mediaId === mediaId);
    await toggleWatchlistItem({
      userId: user.uid,
      mediaId,
      mediaType,
      isFavorite: favorite,
      remove: favorite === undefined ? Boolean(existing) : false,
    });
  };

  const handleWatchMovie = (movie: Movie) => {
    const history = watchHistory.find((h) => h.mediaId === movie.id);
    setEpisodeQueue(null);
    setPlaybackTarget({
      mediaId: movie.id,
      mediaType: 'movie',
      title: movie.title,
      subtitle: `${movie.releaseYear} · ${movie.category} · ${movie.languages[0] || ''}`,
      hlsStreamUrl: movie.hlsStreamUrl,
      videoSourceKey: movie.videoSourceKey,
      subtitles: movie.subtitles,
      resumeSeconds: history && !history.completed ? history.progressSeconds : 0,
    });
  };

  const handleWatchSeries = async (ser: Series) => {
    let eps: Episode[] = [];
    try {
      eps = await fetchSeriesEpisodes(ser.id, false);
    } catch {
      eps = [];
    }
    if (eps.length === 0 && ser.isDemo && DEMO_EPISODES[ser.id]) {
      eps = DEMO_EPISODES[ser.id] as Episode[];
    }
    if (eps.length > 0) {
      handleWatchEpisode(ser, eps[0], eps);
    } else {
      navigate(`/series/${ser.slug}`);
    }
  };

  const handleWatchEpisode = (ser: Series, ep: Episode, allEps: Episode[]) => {
    const idx = allEps.findIndex((e) => e.id === ep.id);
    setEpisodeQueue({
      series: ser,
      episodes: allEps,
      currentIndex: Math.max(0, idx),
    });
    const history = watchHistory.find(
      (h) => h.mediaId === ser.id && h.episodeId === ep.id
    );
    setPlaybackTarget({
      mediaId: ser.id,
      mediaType: 'series',
      episodeId: ep.id,
      title: `${ser.title} — S${ep.seasonNumber}E${ep.episodeNumber}: ${ep.title}`,
      subtitle: `${ep.durationMinutes} min`,
      hlsStreamUrl: ep.hlsStreamUrl,
      videoSourceKey: ep.videoSourceKey,
      subtitles: ep.subtitles,
      resumeSeconds: history && !history.completed ? history.progressSeconds : 0,
    });
  };

  const handleSaveProgress = (progressSeconds: number, durationSeconds: number) => {
    if (!user || !playbackTarget) return;
    saveWatchProgress({
      userId: user.uid,
      mediaId: playbackTarget.mediaId,
      mediaType: playbackTarget.mediaType,
      episodeId: playbackTarget.episodeId,
      progressSeconds,
      durationSeconds,
    }).catch(() => {});
  };

  // Route matching
  const renderMainView = () => {
    if (siteSettings.maintenanceMode && !isAdmin && route !== '/admin') {
      return (
        <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-3">
          <h1 className="text-2xl font-display font-bold text-white">
            Scheduled Maintenance
          </h1>
          <p className="text-sm text-[#A8A8A8]">
            LIONCINEMA is performing infrastructure updates. Please check back shortly.
          </p>
        </div>
      );
    }

    if (route === '/admin') {
      if (!authReady) {
        return (
          <div className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-[#A8A8A8]">
            Verifying administrator credentials...
          </div>
        );
      }
      if (!user || !isAdmin) {
        return (
          <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
            <h1 className="text-2xl font-display font-bold text-white">
              Administrator Access Required
            </h1>
            <p className="text-sm text-[#A8A8A8]">
              Uploading content, managing advertisements, and publishing titles is restricted to authenticated LIONCINEMA administrators.
            </p>
            {!user ? (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-5 py-2.5 bg-[#E50914] text-white text-sm font-semibold rounded-md"
              >
                Sign In as Administrator
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-5 py-2.5 bg-[#1C1C1C] border border-white/10 text-white text-sm font-medium rounded-md"
              >
                Return to Storefront
              </button>
            )}
          </div>
        );
      }
      return (
        <AdminDashboard
          user={user}
          siteSettings={siteSettings}
          onSiteSettingsChanged={() => fetchSiteSettings().then(setSiteSettings).catch(() => {})}
        />
      );
    }

    if (route === '/movies') {
      return (
        <BrowseSearchView
          initialType="movie"
          movies={activeMovies}
          series={activeSeries}
          genres={genres}
          languages={languages}
          watchlist={watchlist}
          onNavigate={navigate}
          onWatchMovie={handleWatchMovie}
          onWatchSeries={handleWatchSeries}
          onToggleWatchlist={handleToggleWatchlist}
        />
      );
    }

    if (route === '/series') {
      return (
        <BrowseSearchView
          initialType="series"
          movies={activeMovies}
          series={activeSeries}
          genres={genres}
          languages={languages}
          watchlist={watchlist}
          onNavigate={navigate}
          onWatchMovie={handleWatchMovie}
          onWatchSeries={handleWatchSeries}
          onToggleWatchlist={handleToggleWatchlist}
        />
      );
    }

    if (route === '/search') {
      return (
        <BrowseSearchView
          initialType="all"
          movies={activeMovies}
          series={activeSeries}
          genres={genres}
          languages={languages}
          watchlist={watchlist}
          onNavigate={navigate}
          onWatchMovie={handleWatchMovie}
          onWatchSeries={handleWatchSeries}
          onToggleWatchlist={handleToggleWatchlist}
        />
      );
    }

    if (route === '/account') {
      return (
        <AccountView
          user={user}
          movies={activeMovies}
          series={activeSeries}
          watchlist={watchlist}
          watchHistory={watchHistory}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onNavigate={navigate}
          onWatchMovie={handleWatchMovie}
          onWatchSeries={handleWatchSeries}
          onToggleWatchlist={handleToggleWatchlist}
          onConsentAdsChanged={persistAdConsent}
        />
      );
    }

    if (route.startsWith('/movie/')) {
      const slug = route.replace('/movie/', '').trim();
      const movie = activeMovies.find((m) => m.slug === slug || m.id === slug);
      if (!movie) {
        return (
          <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
            <h1 className="text-2xl font-display font-bold text-white">Movie Not Found</h1>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-5 py-2.5 bg-[#E50914] text-white text-sm font-semibold rounded-md"
            >
              Browse Catalog
            </button>
          </div>
        );
      }
      const wl = watchlist.find((w) => w.mediaId === movie.id);
      return (
        <MovieDetailView
          movie={movie}
          allMovies={activeMovies}
          ads={activeAds}
          adsEnabled={siteSettings.adsEnabled}
          adsenseEnabled={siteSettings.adsenseEnabled ?? true}
          defaultAdsensePublisherId={siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId}
          adConsentGranted={adConsentGranted}
          userId={user?.uid}
          inWatchlist={Boolean(wl)}
          isFavorite={Boolean(wl?.isFavorite)}
          onBack={() => navigate('/')}
          onNavigate={navigate}
          onWatch={handleWatchMovie}
          onToggleWatchlist={handleToggleWatchlist}
        />
      );
    }

    if (route.startsWith('/series/')) {
      const slug = route.replace('/series/', '').trim();
      const ser = activeSeries.find((s) => s.slug === slug || s.id === slug);
      if (!ser) {
        return (
          <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
            <h1 className="text-2xl font-display font-bold text-white">Series Not Found</h1>
            <button
              type="button"
              onClick={() => navigate('/series')}
              className="px-5 py-2.5 bg-[#E50914] text-white text-sm font-semibold rounded-md"
            >
              Browse Web Series
            </button>
          </div>
        );
      }
      const wl = watchlist.find((w) => w.mediaId === ser.id);
      return (
        <SeriesDetailView
          series={ser}
          ads={activeAds}
          adsEnabled={siteSettings.adsEnabled}
          adsenseEnabled={siteSettings.adsenseEnabled ?? true}
          defaultAdsensePublisherId={siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId}
          adConsentGranted={adConsentGranted}
          inWatchlist={Boolean(wl)}
          onBack={() => navigate('/series')}
          onWatchEpisode={handleWatchEpisode}
          onToggleWatchlist={handleToggleWatchlist}
        />
      );
    }

    if (route.startsWith('/legal/')) {
      const slug = route.replace('/legal/', '') as LegalSlug;
      return (
        <LegalPagesView
          slug={slug}
          grievanceEmail={siteSettings.grievanceOfficerEmail}
          onNavigate={navigate}
        />
      );
    }

    return (
      <HomeView
        movies={activeMovies}
        series={activeSeries}
        ads={activeAds}
        adsEnabled={siteSettings.adsEnabled}
        adsenseEnabled={siteSettings.adsenseEnabled ?? true}
        defaultAdsensePublisherId={siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId}
        adConsentGranted={adConsentGranted}
        watchlist={watchlist}
        watchHistory={watchHistory}
        loading={catalogLoading}
        isCatalogDemoFallback={isCatalogDemoFallback}
        onNavigate={navigate}
        onWatchMovie={handleWatchMovie}
        onWatchSeries={handleWatchSeries}
        onToggleWatchlist={handleToggleWatchlist}
      />
    );
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#080808] text-white flex flex-col">
        {/* Header Ad Placement */}
        {route !== '/admin' && (
          <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-10 pt-2">
            <AdSlot
              placement="header_banner"
              ads={activeAds}
              adsEnabled={siteSettings.adsEnabled}
              adsenseEnabled={siteSettings.adsenseEnabled ?? true}
              defaultAdsensePublisherId={siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId}
              adConsentGranted={adConsentGranted}
            />
          </div>
        )}

        <Header
          currentRoute={route}
          onNavigate={navigate}
          user={user}
          isAdmin={isAdmin}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />

        {authMessage && (
          <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-10 pt-3">
            <div className="p-3 rounded bg-red-950/60 border border-red-500/40 text-xs text-red-200 flex justify-between">
              <span>{authMessage}</span>
              <button type="button" onClick={() => setAuthMessage(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="flex-1">{renderMainView()}</div>

        {/* Footer Ad Placement */}
        {route !== '/admin' && (
          <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-10 pt-6">
            <AdSlot
              placement="footer"
              ads={activeAds}
              adsEnabled={siteSettings.adsEnabled}
              adsenseEnabled={siteSettings.adsenseEnabled ?? true}
              defaultAdsensePublisherId={siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId}
              adConsentGranted={adConsentGranted}
            />
          </div>
        )}

        <Footer
          onNavigate={navigate}
          onOpenConsent={() => setConsentModalOpen(true)}
        />

        {/* Video Player Modal */}
        {playbackTarget && (
          <div>
            <VideoPlayerModal
              target={playbackTarget}
              ads={activeAds}
              adsEnabled={siteSettings.adsEnabled}
              adsenseEnabled={siteSettings.adsenseEnabled ?? true}
              defaultAdsensePublisherId={siteSettings.adsenseDefaultPublisherId || siteSettings.adsenseClientId}
              adConsentGranted={adConsentGranted}
              onClose={() => {
                setPlaybackTarget(null);
                setEpisodeQueue(null);
              }}
              onSaveProgress={handleSaveProgress}
            />
            {episodeQueue && episodeQueue.episodes.length > 1 && (
              <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 bg-[#151515] border border-white/15 rounded-md px-3 py-1.5 text-xs">
                <button
                  type="button"
                  disabled={episodeQueue.currentIndex <= 0}
                  onClick={() => {
                    const prev = episodeQueue.episodes[episodeQueue.currentIndex - 1];
                    if (prev) handleWatchEpisode(episodeQueue.series, prev, episodeQueue.episodes);
                  }}
                  className="px-2.5 py-1 bg-[#1C1C1C] disabled:opacity-40 rounded text-white"
                >
                  Previous Episode
                </button>
                <button
                  type="button"
                  disabled={episodeQueue.currentIndex >= episodeQueue.episodes.length - 1}
                  onClick={() => {
                    const next = episodeQueue.episodes[episodeQueue.currentIndex + 1];
                    if (next) handleWatchEpisode(episodeQueue.series, next, episodeQueue.episodes);
                  }}
                  className="px-2.5 py-1 bg-[#E50914] disabled:opacity-40 rounded text-white font-semibold"
                >
                  Next Episode
                </button>
              </div>
            )}
          </div>
        )}

        {/* Privacy & Ad Consent Preferences Modal */}
        {consentModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-[#151515] border border-white/15 rounded-lg p-6 space-y-4">
              <h2 className="text-lg font-display font-bold text-white">
                Privacy & Ad Consent Preferences
              </h2>
              <p className="text-xs text-[#A8A8A8] leading-relaxed">
                LIONCINEMA respects your privacy. Essential session storage remains active for playback and sign-in; you can toggle sponsored advertising placements below.
              </p>
              <label className="flex items-center justify-between text-sm text-white">
                <span>Allow Sponsored Placements</span>
                <input
                  type="checkbox"
                  checked={adConsentGranted}
                  onChange={(e) => persistAdConsent(e.target.checked)}
                  className="accent-[#E50914] w-4 h-4"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    persistAdConsent(adConsentGranted);
                    if (user) {
                      updateUserPrivatePreferences(user.uid, {
                        consentAds: adConsentGranted,
                      }).catch(() => {});
                    }
                    setConsentModalOpen(false);
                  }}
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Save Preferences
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
