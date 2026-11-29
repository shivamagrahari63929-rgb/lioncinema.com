import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deriveAdSenseVerificationStatus,
  isSafeDestinationUrl,
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  sanitizeHtmlCreative,
} from './adsense';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_GENRES,
  DEFAULT_LANGUAGES,
  DEFAULT_SITE_SETTINGS,
  DEMO_ADS,
  DEMO_EPISODES,
  DEMO_MOVIES,
  DEMO_SERIES,
} from '../data/demoCatalog';
import type {
  AdEvent,
  Advertisement,
  AuditLog,
  DownloadLog,
  Episode,
  Movie,
  Series,
  SiteSettings,
  TakedownRequest,
  TaxonomyItem,
  UploadJob,
  UserPrivateInfo,
  UserProfile,
  WatchHistoryItem,
  WatchlistItem,
} from '../types/lioncinema';

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return s || `item-${Date.now()}`;
}

function clampStr(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.slice(0, max);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

// --- User Profile & Auth Sync ---

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function syncUserProfileOnSignIn(user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);
    const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'Viewer', 100);
    const photoURL = user.photoURL ? clampStr(user.photoURL, 500) : undefined;

    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        role: 'user',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    const email = clampStr(user.email || 'user@lioncinema.example', 254);

    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email,
        totpEnabled: false,
        consentAnalytics: true,
        consentAds: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function fetchUserPrivateInfo(uid: string): Promise<UserPrivateInfo | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'private', 'info'));
    return snap.exists() ? (snap.data() as UserPrivateInfo) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserPrivatePreferences(
  uid: string,
  updates: Partial<Pick<UserPrivateInfo, 'totpEnabled' | 'consentAnalytics' | 'consentAds'>>
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'private', 'info'), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserAccountData(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  try {
    const wlSnap = await getDocs(
      query(collection(db, 'users', safeUid, 'watchlist'), where('userId', '==', safeUid))
    );
    for (const d of wlSnap.docs) {
      await deleteDoc(d.ref);
    }
    const whSnap = await getDocs(
      query(collection(db, 'users', safeUid, 'watchHistory'), where('userId', '==', safeUid))
    );
    for (const d of whSnap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, 'users', safeUid, 'private', 'info'));
    await deleteDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${safeUid}`);
  }
}

// --- Public Catalog Subscriptions ---

export function subscribePublishedMovies(
  onData: (movies: Movie[]) => void
): Unsubscribe {
  const q = query(collection(db, 'movies'), where('publicationStatus', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Movie, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'movies')
  );
}

export function subscribeAllMoviesAdmin(onData: (movies: Movie[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'movies'),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Movie, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'movies')
  );
}

export function subscribePublishedSeries(onData: (series: Series[]) => void): Unsubscribe {
  const q = query(collection(db, 'series'), where('publicationStatus', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Series, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'series')
  );
}

export function subscribeAllSeriesAdmin(onData: (series: Series[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'series'),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Series, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'series')
  );
}

export async function fetchSeriesEpisodes(
  seriesId: string,
  includeDrafts = false
): Promise<Episode[]> {
  const safeSeriesId = sanitizeId(seriesId);
  const path = `series/${safeSeriesId}/episodes`;
  try {
    const colRef = collection(db, 'series', safeSeriesId, 'episodes');
    const q = includeDrafts
      ? colRef
      : query(colRef, where('publicationStatus', '==', 'published'));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Episode, 'id'>) }))
      .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeTaxonomy(
  collectionName: 'categories' | 'genres' | 'languages',
  includeInactive: boolean,
  onData: (items: TaxonomyItem[]) => void
): Unsubscribe {
  const colRef = collection(db, collectionName);
  const q = includeInactive ? colRef : query(colRef, where('active', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TaxonomyItem, 'id'>) }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, collectionName)
  );
}

export function subscribeActiveAds(
  includeInactive: boolean,
  onData: (ads: Advertisement[]) => void
): Unsubscribe {
  const colRef = collection(db, 'ads');
  const q = includeInactive ? colRef : query(colRef, where('active', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Advertisement, 'id'>) }));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'ads')
  );
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as SiteSettings;
      const resolvedPubId = data.adsenseDefaultPublisherId || data.adsenseClientId;
      const adsenseEnabled = data.adsenseEnabled ?? true;
      return {
        ...DEFAULT_SITE_SETTINGS,
        ...data,
        adsenseEnabled,
        adsenseAutoAdsEnabled: data.adsenseAutoAdsEnabled ?? false,
        adsensePublisherVerificationStatus:
          data.adsensePublisherVerificationStatus ||
          deriveAdSenseVerificationStatus({ adsenseEnabled, publisherId: resolvedPubId }),
        ...(resolvedPubId
          ? {
              adsenseDefaultPublisherId: resolvedPubId,
              adsenseClientId: data.adsenseClientId || resolvedPubId,
            }
          : {}),
      };
    }
    return { ...DEFAULT_SITE_SETTINGS };
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

// --- User Watchlist & Watch History ---

export function subscribeWatchlist(
  userId: string,
  onData: (items: WatchlistItem[]) => void
): Unsubscribe {
  const safeUid = sanitizeId(userId);
  const q = query(collection(db, 'users', safeUid, 'watchlist'), where('userId', '==', safeUid));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchlistItem, 'id'>) })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${safeUid}/watchlist`)
  );
}

export async function toggleWatchlistItem(params: {
  userId: string;
  mediaId: string;
  mediaType: 'movie' | 'series';
  isFavorite?: boolean;
  remove?: boolean;
}): Promise<void> {
  const safeUid = sanitizeId(params.userId);
  const safeMediaId = sanitizeId(params.mediaId);
  const docId = `${params.mediaType}_${safeMediaId}`;
  const path = `users/${safeUid}/watchlist/${docId}`;
  try {
    const ref = doc(db, 'users', safeUid, 'watchlist', docId);
    if (params.remove) {
      await deleteDoc(ref);
      return;
    }
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        isFavorite: params.isFavorite ?? !snap.data().isFavorite,
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        mediaId: safeMediaId,
        mediaType: params.mediaType,
        isFavorite: Boolean(params.isFavorite),
        addedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeWatchHistory(
  userId: string,
  onData: (items: WatchHistoryItem[]) => void
): Unsubscribe {
  const safeUid = sanitizeId(userId);
  const q = query(collection(db, 'users', safeUid, 'watchHistory'), where('userId', '==', safeUid));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchHistoryItem, 'id'>) })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${safeUid}/watchHistory`)
  );
}

export async function saveWatchProgress(params: {
  userId: string;
  mediaId: string;
  mediaType: 'movie' | 'series';
  episodeId?: string;
  progressSeconds: number;
  durationSeconds: number;
}): Promise<void> {
  const safeUid = sanitizeId(params.userId);
  const safeMediaId = sanitizeId(params.mediaId);
  const docId = params.episodeId ? `${safeMediaId}_${sanitizeId(params.episodeId)}` : safeMediaId;
  const path = `users/${safeUid}/watchHistory/${docId}`;
  const safeProgress = Number.isFinite(params.progressSeconds)
    ? Math.max(0, Math.round(params.progressSeconds))
    : 0;
  const safeDuration = Number.isFinite(params.durationSeconds)
    ? Math.max(0, Math.round(params.durationSeconds))
    : 0;
  const completed = safeDuration > 0 && safeProgress / safeDuration >= 0.92;

  try {
    const ref = doc(db, 'users', safeUid, 'watchHistory', docId);
    const snap = await getDoc(ref);
    const payload = {
      userId: safeUid,
      mediaId: safeMediaId,
      mediaType: params.mediaType,
      ...(params.episodeId ? { episodeId: sanitizeId(params.episodeId) } : {}),
      progressSeconds: safeProgress,
      durationSeconds: safeDuration,
      completed,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        ...(params.episodeId ? { episodeId: sanitizeId(params.episodeId) } : {}),
        progressSeconds: payload.progressSeconds,
        durationSeconds: payload.durationSeconds,
        completed,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Public Telemetry & Legal Submissions ---

export async function recordAdEvent(params: {
  adId: string;
  eventType: 'impression' | 'click';
  placement: string;
}): Promise<void> {
  const safeAdId = sanitizeId(params.adId);
  const id = sanitizeId(`adev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const deviceType: 'desktop' | 'mobile' | 'tablet' =
    width < 640 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  try {
    await setDoc(doc(db, 'adEvents', id), {
      adId: safeAdId,
      eventType: params.eventType,
      placement: clampStr(params.placement, 64),
      deviceType,
      createdAt: serverTimestamp(),
    });
    // Atomically increment trusted server-validated counter on active Direct campaigns
    try {
      await updateDoc(doc(db, 'ads', safeAdId), {
        [params.eventType === 'impression' ? 'impressions' : 'clicks']: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if campaign is demo-only or removed before flush
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `adEvents/${id}`);
  }
}

export async function recordDownloadLog(params: {
  userId?: string;
  mediaId: string;
  quality: '480p' | '720p' | '1080p';
}): Promise<void> {
  const id = sanitizeId(`dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  try {
    await setDoc(doc(db, 'downloadLogs', id), {
      ...(params.userId ? { userId: sanitizeId(params.userId) } : {}),
      mediaId: sanitizeId(params.mediaId),
      quality: params.quality,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `downloadLogs/${id}`);
  }
}

export async function submitTakedownOrContactRequest(params: {
  requestType: 'dmca' | 'contact' | 'grievance';
  claimantName: string;
  claimantEmail: string;
  targetMediaId?: string;
  targetTitle?: string;
  details: string;
}): Promise<string> {
  const id = sanitizeId(`req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  try {
    await setDoc(doc(db, 'takedownRequests', id), {
      requestType: params.requestType,
      claimantName: clampStr(params.claimantName.trim(), 150),
      claimantEmail: clampStr(params.claimantEmail.trim(), 254),
      ...(params.targetMediaId ? { targetMediaId: sanitizeId(params.targetMediaId) } : {}),
      ...(params.targetTitle ? { targetTitle: clampStr(params.targetTitle.trim(), 200) } : {}),
      details: clampStr(params.details.trim(), 4000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `takedownRequests/${id}`);
  }
}

// --- Admin CRUD & Audit Operations ---

export async function writeAuditLog(params: {
  actorUid: string;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: string;
}): Promise<void> {
  const id = sanitizeId(`audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorUid: sanitizeId(params.actorUid),
      ...(params.actorEmail ? { actorEmail: clampStr(params.actorEmail, 254) } : {}),
      action: clampStr(params.action, 120),
      resourceType: clampStr(params.resourceType, 80),
      ...(params.resourceId ? { resourceId: sanitizeId(params.resourceId) } : {}),
      ...(params.details ? { details: clampStr(params.details, 1000) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function saveMovieAdmin(
  adminUid: string,
  adminEmail: string | null,
  movie: Omit<Movie, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string }
): Promise<string> {
  const id = sanitizeId(movie.id || `mov_${slugify(movie.title)}_${Date.now().toString(36)}`);
  const ref = doc(db, 'movies', id);
  const path = `movies/${id}`;
  try {
    const existing = await getDoc(ref);
    const cleanCast = (movie.cast || [])
      .map((c) => clampStr(c.trim(), 100))
      .filter(Boolean)
      .slice(0, 25);
    const hasRating =
      movie.verifiedRating !== undefined &&
      movie.verifiedRating !== null &&
      Number.isFinite(Number(movie.verifiedRating));

    const corePayload = {
      slug: slugify(movie.slug || movie.title),
      title: clampStr(movie.title.trim(), 200) || 'Untitled Film',
      shortDescription: clampStr(movie.shortDescription.trim(), 400) || 'Authorized film',
      fullDescription: clampStr(movie.fullDescription.trim(), 4000) || 'Authorized digital cinema release.',
      releaseYear: clampInt(movie.releaseYear, 1900, 2100, new Date().getFullYear()),
      durationMinutes: clampInt(movie.durationMinutes, 1, 1200, 90),
      category: clampStr(movie.category.trim(), 80) || 'Feature Film',
      genres: movie.genres
        .map((g) => clampStr(g.trim(), 60))
        .filter(Boolean)
        .slice(0, 12),
      languages: movie.languages
        .map((l) => clampStr(l.trim(), 60))
        .filter(Boolean)
        .slice(0, 12),
      streamingAvailable: Boolean(movie.streamingAvailable),
      downloadAvailable: Boolean(movie.downloadAvailable),
      copyrightOwner: clampStr(movie.copyrightOwner.trim(), 200) || 'Authorized Rights Holder',
      licenseStatus: movie.licenseStatus,
      publicationStatus: movie.publicationStatus,
      featured: Boolean(movie.featured),
      trending: Boolean(movie.trending),
      viewCount: clampInt(movie.viewCount, 0, 1_000_000_000, 0),
      downloadCount: clampInt(movie.downloadCount, 0, 1_000_000_000, 0),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...corePayload,
        ...(movie.posterUrl ? { posterUrl: clampStr(movie.posterUrl, 1000) } : {}),
        ...(movie.backdropUrl ? { backdropUrl: clampStr(movie.backdropUrl, 1000) } : {}),
        ...(movie.director ? { director: clampStr(movie.director, 150) } : {}),
        ...(cleanCast.length > 0 ? { cast: cleanCast } : {}),
        ...(movie.trailerUrl ? { trailerUrl: clampStr(movie.trailerUrl, 1000) } : {}),
        ...(movie.imdbId ? { imdbId: clampStr(movie.imdbId, 32) } : {}),
        ...(hasRating ? { verifiedRating: clampNum(movie.verifiedRating, 0, 10, 0) } : {}),
        ...(movie.certification ? { certification: clampStr(movie.certification, 24) } : {}),
        ...(movie.videoSourceKey ? { videoSourceKey: clampStr(movie.videoSourceKey, 500) } : {}),
        ...(movie.hlsStreamUrl ? { hlsStreamUrl: clampStr(movie.hlsStreamUrl, 1000) } : {}),
        ...(movie.downloadRenditions && movie.downloadRenditions.length > 0
          ? { downloadRenditions: movie.downloadRenditions.slice(0, 6) }
          : {}),
        ...(movie.subtitles && movie.subtitles.length > 0
          ? { subtitles: movie.subtitles.slice(0, 15) }
          : {}),
        ...(movie.licenseStartDate ? { licenseStartDate: clampStr(movie.licenseStartDate, 32) } : {}),
        ...(movie.licenseExpirationDate
          ? { licenseExpirationDate: clampStr(movie.licenseExpirationDate, 32) }
          : {}),
        ...(movie.isDemo !== undefined ? { isDemo: Boolean(movie.isDemo) } : {}),
        ...(movie.seoTitle ? { seoTitle: clampStr(movie.seoTitle, 160) } : {}),
        ...(movie.seoDescription ? { seoDescription: clampStr(movie.seoDescription, 320) } : {}),
        createdBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        actorUid: adminUid,
        actorEmail: adminEmail,
        action: 'CREATE_MOVIE',
        resourceType: 'movie',
        resourceId: id,
        details: `Created movie "${corePayload.title}" (${corePayload.publicationStatus})`,
      });
    } else {
      await updateDoc(ref, {
        ...corePayload,
        posterUrl: movie.posterUrl ? clampStr(movie.posterUrl, 1000) : deleteField(),
        backdropUrl: movie.backdropUrl ? clampStr(movie.backdropUrl, 1000) : deleteField(),
        director: movie.director ? clampStr(movie.director, 150) : deleteField(),
        cast: cleanCast.length > 0 ? cleanCast : deleteField(),
        trailerUrl: movie.trailerUrl ? clampStr(movie.trailerUrl, 1000) : deleteField(),
        imdbId: movie.imdbId ? clampStr(movie.imdbId, 32) : deleteField(),
        verifiedRating: hasRating ? clampNum(movie.verifiedRating, 0, 10, 0) : deleteField(),
        certification: movie.certification ? clampStr(movie.certification, 24) : deleteField(),
        videoSourceKey: movie.videoSourceKey ? clampStr(movie.videoSourceKey, 500) : deleteField(),
        hlsStreamUrl: movie.hlsStreamUrl ? clampStr(movie.hlsStreamUrl, 1000) : deleteField(),
        downloadRenditions:
          movie.downloadRenditions && movie.downloadRenditions.length > 0
            ? movie.downloadRenditions.slice(0, 6)
            : deleteField(),
        subtitles:
          movie.subtitles && movie.subtitles.length > 0
            ? movie.subtitles.slice(0, 15)
            : deleteField(),
        licenseStartDate: movie.licenseStartDate ? clampStr(movie.licenseStartDate, 32) : deleteField(),
        licenseExpirationDate: movie.licenseExpirationDate
          ? clampStr(movie.licenseExpirationDate, 32)
          : deleteField(),
        ...(movie.isDemo !== undefined ? { isDemo: Boolean(movie.isDemo) } : {}),
        seoTitle: movie.seoTitle ? clampStr(movie.seoTitle, 160) : deleteField(),
        seoDescription: movie.seoDescription ? clampStr(movie.seoDescription, 320) : deleteField(),
        createdBy: existing.data().createdBy,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        actorUid: adminUid,
        actorEmail: adminEmail,
        action: 'UPDATE_MOVIE',
        resourceType: 'movie',
        resourceId: id,
        details: `Updated movie "${corePayload.title}" (${corePayload.publicationStatus})`,
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMovieAdmin(
  adminUid: string,
  adminEmail: string | null,
  movieId: string
): Promise<void> {
  const id = sanitizeId(movieId);
  try {
    await deleteDoc(doc(db, 'movies', id));
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'DELETE_MOVIE',
      resourceType: 'movie',
      resourceId: id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `movies/${id}`);
  }
}

export async function saveSeriesAdmin(
  adminUid: string,
  adminEmail: string | null,
  series: Omit<Series, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string }
): Promise<string> {
  const id = sanitizeId(series.id || `ser_${slugify(series.title)}_${Date.now().toString(36)}`);
  const ref = doc(db, 'series', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      slug: slugify(series.slug || series.title),
      title: clampStr(series.title.trim(), 200) || 'Untitled Series',
      description: clampStr(series.description.trim(), 4000) || 'Authorized web series.',
      releaseYear: clampInt(series.releaseYear, 1900, 2100, new Date().getFullYear()),
      seasonsCount: clampInt(series.seasonsCount, 1, 100, 1),
      genres: series.genres
        .map((g) => clampStr(g.trim(), 60))
        .filter(Boolean)
        .slice(0, 12),
      languages: series.languages
        .map((l) => clampStr(l.trim(), 60))
        .filter(Boolean)
        .slice(0, 12),
      copyrightOwner: clampStr(series.copyrightOwner.trim(), 200) || 'Authorized Rights Holder',
      licenseStatus: series.licenseStatus,
      publicationStatus: series.publicationStatus,
      featured: Boolean(series.featured),
      ...(series.isDemo !== undefined ? { isDemo: Boolean(series.isDemo) } : {}),
      viewCount: clampInt(series.viewCount, 0, 1_000_000_000, 0),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        ...(series.posterUrl ? { posterUrl: clampStr(series.posterUrl, 1000) } : {}),
        ...(series.backdropUrl ? { backdropUrl: clampStr(series.backdropUrl, 1000) } : {}),
        createdBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        posterUrl: series.posterUrl ? clampStr(series.posterUrl, 1000) : deleteField(),
        backdropUrl: series.backdropUrl ? clampStr(series.backdropUrl, 1000) : deleteField(),
        createdBy: existing.data().createdBy,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: existing.exists() ? 'UPDATE_SERIES' : 'CREATE_SERIES',
      resourceType: 'series',
      resourceId: id,
      details: `Saved series "${payload.title}"`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `series/${id}`);
  }
}

export async function saveEpisodeAdmin(
  adminUid: string,
  adminEmail: string | null,
  episode: Omit<Episode, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const seriesId = sanitizeId(episode.seriesId);
  const safeSeason = clampInt(episode.seasonNumber, 1, 100, 1);
  const safeEpisode = clampInt(episode.episodeNumber, 1, 500, 1);
  const id = sanitizeId(
    episode.id || `ep_s${safeSeason}e${safeEpisode}_${Date.now().toString(36)}`
  );
  const ref = doc(db, 'series', seriesId, 'episodes', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      seriesId,
      seasonNumber: safeSeason,
      episodeNumber: safeEpisode,
      title: clampStr(episode.title.trim(), 200) || `Episode ${safeEpisode}`,
      durationMinutes: clampInt(episode.durationMinutes, 1, 600, 30),
      publicationStatus: episode.publicationStatus,
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        ...(episode.description ? { description: clampStr(episode.description, 2000) } : {}),
        ...(episode.thumbnailUrl ? { thumbnailUrl: clampStr(episode.thumbnailUrl, 1000) } : {}),
        ...(episode.videoSourceKey ? { videoSourceKey: clampStr(episode.videoSourceKey, 500) } : {}),
        ...(episode.hlsStreamUrl ? { hlsStreamUrl: clampStr(episode.hlsStreamUrl, 1000) } : {}),
        ...(episode.subtitles && episode.subtitles.length > 0
          ? { subtitles: episode.subtitles.slice(0, 15) }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        description: episode.description ? clampStr(episode.description, 2000) : deleteField(),
        thumbnailUrl: episode.thumbnailUrl ? clampStr(episode.thumbnailUrl, 1000) : deleteField(),
        videoSourceKey: episode.videoSourceKey ? clampStr(episode.videoSourceKey, 500) : deleteField(),
        hlsStreamUrl: episode.hlsStreamUrl ? clampStr(episode.hlsStreamUrl, 1000) : deleteField(),
        subtitles:
          episode.subtitles && episode.subtitles.length > 0
            ? episode.subtitles.slice(0, 15)
            : deleteField(),
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: existing.exists() ? 'UPDATE_EPISODE' : 'CREATE_EPISODE',
      resourceType: 'episode',
      resourceId: id,
      details: `Saved S${payload.seasonNumber}E${payload.episodeNumber} "${payload.title}"`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `series/${seriesId}/episodes/${id}`);
  }
}

export async function saveTaxonomyAdmin(
  collectionName: 'categories' | 'genres' | 'languages',
  item: Omit<TaxonomyItem, 'createdAt'>
): Promise<void> {
  const id = sanitizeId(item.id || `${collectionName}_${slugify(item.name)}`);
  const ref = doc(db, collectionName, id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      name: clampStr(item.name.trim(), 80) || 'General',
      slug: slugify(item.slug || item.name),
      ...(item.description ? { description: clampStr(item.description, 300) } : {}),
      sortOrder: clampInt(item.sortOrder, 0, 10000, 0),
      active: Boolean(item.active),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${id}`);
  }
}

export async function deleteTaxonomyAdmin(
  collectionName: 'categories' | 'genres' | 'languages',
  id: string
): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, collectionName, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${safeId}`);
  }
}

export async function saveAdvertisementAdmin(
  adminUid: string,
  adminEmail: string | null,
  ad: Omit<Advertisement, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string }
): Promise<string> {
  const adSource = ad.adSource === 'adsense' || ad.format === 'adsense' ? 'adsense' : 'direct';
  const cleanPubId = ad.adsensePublisherId?.trim() || '';
  const cleanSlotId = ad.adsenseSlotId?.trim() || '';
  const cleanDestUrl = ad.destinationUrl?.trim() || '';
  const cleanImageUrl = ad.imageUrl?.trim() || '';
  const sanitizedHtml = ad.htmlContent?.trim() ? sanitizeHtmlCreative(ad.htmlContent.trim()) : '';

  if (cleanPubId && !isValidAdSensePublisherId(cleanPubId)) {
    throw new Error('Invalid Google AdSense Publisher ID. Expected format: ca-pub-xxxxxxxxxxxxxxxx.');
  }
  if (cleanSlotId && !isValidAdSenseSlotId(cleanSlotId)) {
    throw new Error('Invalid Google AdSense Ad Unit Slot ID. Expected 6 to 20 digits.');
  }
  if (adSource === 'adsense' && !cleanSlotId) {
    throw new Error('Google AdSense Ad Unit Slot ID is required for Google AdSense campaigns.');
  }
  if (cleanDestUrl && !isSafeDestinationUrl(cleanDestUrl)) {
    throw new Error('Destination URL must start with https://, http://, /, or #/.');
  }
  if (cleanImageUrl && !isSafeDestinationUrl(cleanImageUrl)) {
    throw new Error('Banner image URL must start with https://, http://, /, or #/.');
  }
  if (ad.startDate && ad.endDate && ad.endDate < ad.startDate) {
    throw new Error('Campaign end date cannot be earlier than the start date.');
  }

  const id = sanitizeId(ad.id || `ad_${slugify(ad.title)}_${Date.now().toString(36)}`);
  const ref = doc(db, 'ads', id);
  try {
    const existing = await getDoc(ref);
    const existingData = existing.exists() ? existing.data() : null;
    const basePayload = {
      adSource,
      title: clampStr(ad.title.trim(), 160),
      advertiserName: clampStr((ad.advertiserName || (adSource === 'adsense' ? 'Google AdSense' : '')).trim(), 160),
      placement: ad.placement,
      format: adSource === 'adsense' ? 'adsense' : ad.format,
      deviceTarget: ad.deviceTarget,
      active: Boolean(ad.active),
      // Never allow client-supplied counter overrides on updates
      impressions:
        adSource === 'adsense'
          ? 0
          : existingData
          ? Math.max(0, Math.round(Number(existingData.impressions || 0)))
          : 0,
      clicks:
        adSource === 'adsense'
          ? 0
          : existingData
          ? Math.max(0, Math.round(Number(existingData.clicks || 0)))
          : 0,
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...basePayload,
        ...(cleanDestUrl ? { destinationUrl: clampStr(cleanDestUrl, 1000) } : {}),
        ...(cleanImageUrl ? { imageUrl: clampStr(cleanImageUrl, 1000) } : {}),
        ...(sanitizedHtml ? { htmlContent: clampStr(sanitizedHtml, 4000) } : {}),
        ...(ad.dimensions?.trim() ? { dimensions: clampStr(ad.dimensions.trim(), 40) } : {}),
        ...(cleanPubId ? { adsensePublisherId: clampStr(cleanPubId, 64) } : {}),
        ...(cleanSlotId ? { adsenseSlotId: clampStr(cleanSlotId, 64) } : {}),
        ...(adSource === 'adsense'
          ? {
              adsenseFormat: ad.adsenseFormat || 'auto',
              responsive: ad.responsive ?? true,
            }
          : {}),
        ...(ad.displayFrequency ? { displayFrequency: Math.max(1, Math.min(100, Number(ad.displayFrequency))) } : {}),
        ...(ad.startDate?.trim() ? { startDate: clampStr(ad.startDate.trim(), 32) } : {}),
        ...(ad.endDate?.trim() ? { endDate: clampStr(ad.endDate.trim(), 32) } : {}),
        createdBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...basePayload,
        destinationUrl: cleanDestUrl ? clampStr(cleanDestUrl, 1000) : deleteField(),
        imageUrl: cleanImageUrl ? clampStr(cleanImageUrl, 1000) : deleteField(),
        htmlContent: sanitizedHtml ? clampStr(sanitizedHtml, 4000) : deleteField(),
        dimensions: ad.dimensions?.trim() ? clampStr(ad.dimensions.trim(), 40) : deleteField(),
        adsensePublisherId: cleanPubId ? clampStr(cleanPubId, 64) : deleteField(),
        adsenseSlotId: cleanSlotId ? clampStr(cleanSlotId, 64) : deleteField(),
        adsenseFormat: adSource === 'adsense' ? (ad.adsenseFormat || 'auto') : deleteField(),
        responsive: adSource === 'adsense' ? (ad.responsive ?? true) : deleteField(),
        displayFrequency: ad.displayFrequency ? Math.max(1, Math.min(100, Number(ad.displayFrequency))) : deleteField(),
        startDate: ad.startDate?.trim() ? clampStr(ad.startDate.trim(), 32) : deleteField(),
        endDate: ad.endDate?.trim() ? clampStr(ad.endDate.trim(), 32) : deleteField(),
        createdBy: existing.data().createdBy,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: existing.exists() ? 'UPDATE_AD' : 'CREATE_AD',
      resourceType: 'advertisement',
      resourceId: id,
      details: `${adSource === 'adsense' ? 'AdSense' : 'Direct'} Ad "${basePayload.title}" on ${basePayload.placement}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ads/${id}`);
  }
}

export async function deleteAdvertisementAdmin(
  adminUid: string,
  adminEmail: string | null,
  adId: string
): Promise<void> {
  const safeId = sanitizeId(adId);
  try {
    await deleteDoc(doc(db, 'ads', safeId));
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'DELETE_AD',
      resourceType: 'advertisement',
      resourceId: safeId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ads/${safeId}`);
  }
}

export async function saveUploadJobAdmin(
  job: Omit<UploadJob, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const safeId = sanitizeId(job.id);
  const ref = doc(db, 'uploadJobs', safeId);
  try {
    const existing = await getDoc(ref);
    const payload = {
      adminUid: sanitizeId(job.adminUid),
      fileName: clampStr(job.fileName, 255),
      fileSize: Math.max(0, Math.round(job.fileSize)),
      mimeType: clampStr(job.mimeType, 100),
      ...(job.sha256 ? { sha256: clampStr(job.sha256, 128) } : {}),
      storageKey: clampStr(job.storageKey, 500),
      storageProvider: job.storageProvider,
      status: job.status,
      progressPercent: Math.min(100, Math.max(0, Number(job.progressPercent))),
      ...(job.movieId ? { movieId: sanitizeId(job.movieId) } : {}),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `uploadJobs/${safeId}`);
  }
}

export async function fetchAdminAnalyticsData(): Promise<{
  users: UserProfile[];
  adEvents: AdEvent[];
  downloadLogs: DownloadLog[];
  takedowns: TakedownRequest[];
  auditLogs: AuditLog[];
  uploadJobs: UploadJob[];
}> {
  try {
    const [usersSnap, adEventsSnap, downloadsSnap, takedownsSnap, auditsSnap, uploadsSnap] =
      await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'adEvents')),
        getDocs(collection(db, 'downloadLogs')),
        getDocs(collection(db, 'takedownRequests')),
        getDocs(collection(db, 'auditLogs')),
        getDocs(collection(db, 'uploadJobs')),
      ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfile),
      adEvents: adEventsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdEvent, 'id'>) })),
      downloadLogs: downloadsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DownloadLog, 'id'>),
      })),
      takedowns: takedownsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TakedownRequest, 'id'>),
      })),
      auditLogs: auditsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })),
      uploadJobs: uploadsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<UploadJob, 'id'>),
      })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_analytics');
  }
}

export async function updateTakedownStatusAdmin(
  adminUid: string,
  adminEmail: string | null,
  requestId: string,
  status: TakedownRequest['status'],
  disableMovieId?: string
): Promise<void> {
  const safeId = sanitizeId(requestId);
  try {
    await updateDoc(doc(db, 'takedownRequests', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (disableMovieId) {
      const mId = sanitizeId(disableMovieId);
      const mRef = doc(db, 'movies', mId);
      const mSnap = await getDoc(mRef);
      if (mSnap.exists()) {
        await updateDoc(mRef, {
          publicationStatus: 'unpublished',
          licenseStatus: 'disputed',
          updatedAt: serverTimestamp(),
        });
      }
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'UPDATE_TAKEDOWN',
      resourceType: 'takedownRequest',
      resourceId: safeId,
      details: `Marked request ${status}${disableMovieId ? ` and disabled ${disableMovieId}` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `takedownRequests/${safeId}`);
  }
}

export async function updateUserRoleOrStatusAdmin(
  adminUid: string,
  adminEmail: string | null,
  targetUid: string,
  role: 'user' | 'admin',
  status: 'active' | 'suspended'
): Promise<void> {
  const safeUid = sanitizeId(targetUid);
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      role,
      status,
      updatedAt: serverTimestamp(),
    });
    if (role === 'admin') {
      await setDoc(doc(db, 'admins', safeUid), {
        uid: safeUid,
        email: `${safeUid}@lioncinema.user`,
        grantedBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
      });
    } else if (safeUid !== adminUid) {
      await deleteDoc(doc(db, 'admins', safeUid)).catch(() => {});
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'UPDATE_USER_ACCESS',
      resourceType: 'user',
      resourceId: safeUid,
      details: `Set role=${role}, status=${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }
}

export async function saveSiteSettingsAdmin(
  adminUid: string,
  adminEmail: string | null,
  settings: Omit<SiteSettings, 'updatedAt'>
): Promise<void> {
  const cleanPubId =
    settings.adsenseDefaultPublisherId?.trim() || settings.adsenseClientId?.trim() || '';
  if (cleanPubId && !isValidAdSensePublisherId(cleanPubId)) {
    throw new Error('Invalid Default AdSense Publisher ID. Expected format: ca-pub-xxxxxxxxxxxxxxxx.');
  }
  const adsenseEnabled = settings.adsenseEnabled ?? true;
  const verificationStatus = deriveAdSenseVerificationStatus({
    adsenseEnabled,
    publisherId: cleanPubId,
  });

  try {
    await setDoc(doc(db, 'siteSettings', 'global'), {
      siteName: clampStr(settings.siteName.trim(), 80) || 'LIONCINEMA',
      tagline: clampStr(settings.tagline.trim(), 160),
      seoTitle: clampStr(settings.seoTitle.trim(), 160),
      seoDescription: clampStr(settings.seoDescription.trim(), 320),
      adsEnabled: Boolean(settings.adsEnabled),
      adsenseEnabled,
      adsenseAutoAdsEnabled: Boolean(settings.adsenseAutoAdsEnabled),
      adsensePublisherVerificationStatus: verificationStatus,
      ...(cleanPubId
        ? {
            adsenseDefaultPublisherId: clampStr(cleanPubId, 64),
            adsenseClientId: clampStr(cleanPubId, 64),
          }
        : {}),
      maintenanceMode: Boolean(settings.maintenanceMode),
      ...(settings.grievanceOfficerEmail?.trim()
        ? { grievanceOfficerEmail: clampStr(settings.grievanceOfficerEmail.trim(), 254) }
        : {}),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'UPDATE_SITE_SETTINGS',
      resourceType: 'siteSettings',
      resourceId: 'global',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteSettings/global');
  }
}

export async function seedDemoCatalogToFirestore(
  adminUid: string,
  adminEmail: string | null
): Promise<void> {
  for (const cat of DEFAULT_CATEGORIES) {
    await saveTaxonomyAdmin('categories', cat);
  }
  for (const gen of DEFAULT_GENRES) {
    await saveTaxonomyAdmin('genres', gen);
  }
  for (const lang of DEFAULT_LANGUAGES) {
    await saveTaxonomyAdmin('languages', lang);
  }
  for (const mov of DEMO_MOVIES) {
    await saveMovieAdmin(adminUid, adminEmail, { ...mov, isDemo: true });
  }
  for (const ser of DEMO_SERIES) {
    const serId = await saveSeriesAdmin(adminUid, adminEmail, { ...ser, isDemo: true });
    const eps = DEMO_EPISODES[ser.id] || [];
    for (const ep of eps) {
      await saveEpisodeAdmin(adminUid, adminEmail, { ...ep, seriesId: serId });
    }
  }
  for (const ad of DEMO_ADS) {
    await saveAdvertisementAdmin(adminUid, adminEmail, ad);
  }
  await saveSiteSettingsAdmin(adminUid, adminEmail, DEFAULT_SITE_SETTINGS);
  await writeAuditLog({
    actorUid: adminUid,
    actorEmail: adminEmail,
    action: 'SEED_DEMO_CATALOG',
    resourceType: 'system',
    details: 'Populated Firestore with clearly labeled demo catalog and taxonomy.',
  });
}
