import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Film,
  FolderTree,
  Globe,
  HardDrive,
  Languages,
  LayoutDashboard,
  Megaphone,
  Monitor,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  Tv,
  UploadCloud,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AdEvent,
  AdFormat,
  AdPlacement,
  AdSenseFormat,
  AdSource,
  Advertisement,
  AuditLog,
  DownloadLog,
  Episode,
  Movie,
  PublicationStatus,
  Series,
  SiteSettings,
  TakedownRequest,
  TaxonomyItem,
  UploadJob,
  UserProfile,
} from '../../types/lioncinema';
import {
  deriveAdSenseVerificationStatus,
  isAdSenseCampaign,
  isSafeDestinationUrl,
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  loadAdSenseScript,
  resolveAdSource,
} from '../../lib/adsense';
import {
  deleteAdvertisementAdmin,
  deleteMovieAdmin,
  deleteTaxonomyAdmin,
  fetchAdminAnalyticsData,
  fetchSeriesEpisodes,
  fetchUserPrivateInfo,
  saveAdvertisementAdmin,
  saveEpisodeAdmin,
  saveMovieAdmin,
  saveSeriesAdmin,
  saveSiteSettingsAdmin,
  saveTaxonomyAdmin,
  seedDemoCatalogToFirestore,
  subscribeActiveAds,
  subscribeAllMoviesAdmin,
  subscribeAllSeriesAdmin,
  subscribeTaxonomy,
  updateTakedownStatusAdmin,
  updateUserPrivatePreferences,
  updateUserRoleOrStatusAdmin,
} from '../../lib/firestoreService';
import { ChunkedUploadEngine } from './ChunkedUploadEngine';

export type AdminSection =
  | 'dashboard'
  | 'upload'
  | 'movies'
  | 'series'
  | 'episodes'
  | 'categories'
  | 'genres'
  | 'languages'
  | 'ads'
  | 'ad_analytics'
  | 'users'
  | 'copyright'
  | 'reports'
  | 'seo'
  | 'settings'
  | 'storage'
  | 'security_logs'
  | 'profile';

interface AdminDashboardProps {
  user: User;
  siteSettings: SiteSettings;
  onSiteSettingsChanged: () => void;
}

const AD_PLACEMENTS: { value: AdPlacement; label: string }[] = [
  { value: 'header_banner', label: 'Header Banner' },
  { value: 'below_navigation', label: 'Below Navigation' },
  { value: 'hero_section', label: 'Hero Section' },
  { value: 'between_rows', label: 'Between Movie Rows' },
  { value: 'sidebar', label: 'Sidebar' },
  { value: 'movie_detail', label: 'Movie Details' },
  { value: 'above_player', label: 'Above Player' },
  { value: 'below_player', label: 'Below Player' },
  { value: 'footer', label: 'Footer' },
  { value: 'mobile_banner', label: 'Mobile Banner' },
  { value: 'in_content', label: 'In Content' },
];

export function AdminDashboard({
  user,
  siteSettings,
  onSiteSettingsChanged,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [movies, setMovies] = useState<Movie[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [categories, setCategories] = useState<TaxonomyItem[]>([]);
  const [genres, setGenres] = useState<TaxonomyItem[]>([]);
  const [languages, setLanguages] = useState<TaxonomyItem[]>([]);
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [adEvents, setAdEvents] = useState<AdEvent[]>([]);
  const [downloadLogs, setDownloadLogs] = useState<DownloadLog[]>([]);
  const [takedowns, setTakedowns] = useState<TakedownRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const [storageInfo, setStorageInfo] = useState<{
    provider: string;
    totalBytes: number;
    objectCount: number;
    objects: Array<{ key: string; size: number; lastModified: string }>;
  } | null>(null);

  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [movieSearch, setMovieSearch] = useState('');

  // Series / Episode creation forms
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newSeriesDesc, setNewSeriesDesc] = useState('');
  const [newSeriesOwner, setNewSeriesOwner] = useState('LIONCINEMA Originals');
  const [selectedSeriesId, setSelectedSeriesId] = useState('');
  const [episodesList, setEpisodesList] = useState<Episode[]>([]);
  const [epTitle, setEpTitle] = useState('');
  const [epSeason, setEpSeason] = useState(1);
  const [epNumber, setEpNumber] = useState(1);
  const [epDuration, setEpDuration] = useState(45);
  const [epHls, setEpHls] = useState('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');

  // Taxonomy creation
  const [taxName, setTaxName] = useState('');

  // Ad creation & editing
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [adSource, setAdSource] = useState<AdSource>('direct');
  const [adTitle, setAdTitle] = useState('');
  const [adAdvertiser, setAdAdvertiser] = useState('');
  const [adPlacement, setAdPlacement] = useState<AdPlacement>('below_navigation');
  const [adFormat, setAdFormat] = useState<AdFormat>('direct');
  const [adDestUrl, setAdDestUrl] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adHtmlContent, setAdHtmlContent] = useState('');
  const [adDimensions, setAdDimensions] = useState('728x90');
  const [adDevice, setAdDevice] = useState<'all' | 'desktop' | 'mobile'>('all');
  const [adDisplayWeight, setAdDisplayWeight] = useState<number>(1);
  const [adStartDate, setAdStartDate] = useState('');
  const [adEndDate, setAdEndDate] = useState('');
  const [adsensePublisherId, setAdsensePublisherId] = useState('');
  const [adsenseSlotId, setAdsenseSlotId] = useState('');
  const [adsenseFormat, setAdsenseFormat] = useState<AdSenseFormat>('auto');
  const [adResponsive, setAdResponsive] = useState(true);
  const [adError, setAdError] = useState<string | null>(null);
  const [testingAdsense, setTestingAdsense] = useState(false);
  const [adsenseTestResult, setAdsenseTestResult] = useState<{
    ok: boolean;
    message: string;
    details?: string;
  } | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Site Settings form
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(siteSettings);
  const [totpEnabled, setTotpEnabled] = useState(false);

  useEffect(() => {
    setSettingsForm(siteSettings);
  }, [siteSettings]);

  const loadAnalyticsAndStorage = async () => {
    try {
      const data = await fetchAdminAnalyticsData();
      setUsersList(data.users);
      setAdEvents(data.adEvents);
      setDownloadLogs(data.downloadLogs);
      setTakedowns(data.takedowns);
      setAuditLogs(
        [...data.auditLogs].reverse()
      );
      setUploadJobs(data.uploadJobs);
    } catch {
      // Handled by error boundary if critical
    }

    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/storage/objects', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setStorageInfo(await res.json());
      }
    } catch {
      // Ignore storage list error
    }
  };

  useEffect(() => {
    let active = true;
    const unsubMovies = subscribeAllMoviesAdmin(setMovies);
    const unsubSeries = subscribeAllSeriesAdmin((list) => {
      setSeriesList(list);
      setSelectedSeriesId((prev) => prev || (list.length > 0 ? list[0].id : ''));
    });
    const unsubCats = subscribeTaxonomy('categories', true, setCategories);
    const unsubGenres = subscribeTaxonomy('genres', true, setGenres);
    const unsubLangs = subscribeTaxonomy('languages', true, setLanguages);
    const unsubAds = subscribeActiveAds(true, setAds);

    loadAnalyticsAndStorage();
    fetchUserPrivateInfo(user.uid)
      .then((info) => {
        if (active && info) setTotpEnabled(Boolean(info.totpEnabled));
      })
      .catch(() => {});

    return () => {
      active = false;
      unsubMovies();
      unsubSeries();
      unsubCats();
      unsubGenres();
      unsubLangs();
      unsubAds();
    };
  }, [user]);

  useEffect(() => {
    if (!selectedSeriesId) return;
    let active = true;
    fetchSeriesEpisodes(selectedSeriesId, true)
      .then((list) => {
        if (active) setEpisodesList(list);
      })
      .catch(() => {
        if (active) setEpisodesList([]);
      });
    return () => {
      active = false;
    };
  }, [selectedSeriesId]);

  const sidebarItems: { id: AdminSection; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'upload', label: 'Upload Movie', icon: <UploadCloud className="w-4 h-4" /> },
    { id: 'movies', label: 'Manage Movies', icon: <Film className="w-4 h-4" /> },
    { id: 'series', label: 'Manage Web Series', icon: <Tv className="w-4 h-4" /> },
    { id: 'episodes', label: 'Manage Episodes', icon: <Plus className="w-4 h-4" /> },
    { id: 'categories', label: 'Categories', icon: <FolderTree className="w-4 h-4" /> },
    { id: 'genres', label: 'Genres', icon: <Tag className="w-4 h-4" /> },
    { id: 'languages', label: 'Languages', icon: <Languages className="w-4 h-4" /> },
    { id: 'ads', label: 'Advertisements', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'ad_analytics', label: 'Ad Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'users', label: 'User Management', icon: <Users className="w-4 h-4" /> },
    { id: 'copyright', label: 'Copyright Management', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'reports', label: 'Reports', icon: <Activity className="w-4 h-4" /> },
    { id: 'seo', label: 'SEO Settings', icon: <Globe className="w-4 h-4" /> },
    { id: 'settings', label: 'Website Settings', icon: <Settings className="w-4 h-4" /> },
    { id: 'storage', label: 'Storage Management', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'security_logs', label: 'Security Logs', icon: <ShieldAlert className="w-4 h-4" /> },
    { id: 'profile', label: 'Admin Profile', icon: <UserCheck className="w-4 h-4" /> },
  ];

  const directAds = ads.filter((a) => !isAdSenseCampaign(a));
  const adsenseAds = ads.filter((a) => isAdSenseCampaign(a));
  const directAdIds = new Set(directAds.map((a) => a.id));

  const directCampaignMetrics = directAds.map((ad) => {
    const evImpr = adEvents.filter((e) => e.adId === ad.id && e.eventType === 'impression').length;
    const evClicks = adEvents.filter((e) => e.adId === ad.id && e.eventType === 'click').length;
    const impressions = Math.max(ad.impressions || 0, evImpr);
    const clicks = Math.max(ad.clicks || 0, evClicks);
    const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : '0.00';
    return { ad, impressions, clicks, ctr };
  });

  const totalViews = movies.reduce((sum, m) => sum + (m.viewCount || 0), 0);
  const totalDownloads =
    movies.reduce((sum, m) => sum + (m.downloadCount || 0), 0) + downloadLogs.length;
  const totalImpressions = directCampaignMetrics.reduce((sum, m) => sum + m.impressions, 0);
  const totalClicks = directCampaignMetrics.reduce((sum, m) => sum + m.clicks, 0);
  const overallCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : '0.00';

  const deviceBreakdown = (['desktop', 'mobile', 'tablet'] as const).map((deviceType) => {
    const events = adEvents.filter((e) => directAdIds.has(e.adId) && e.deviceType === deviceType);
    const impressions = events.filter((e) => e.eventType === 'impression').length;
    const clicks = events.filter((e) => e.eventType === 'click').length;
    const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : '0.00';
    return { deviceType, impressions, clicks, ctr };
  });

  const placementBreakdown = AD_PLACEMENTS.map(({ value, label }) => {
    const events = adEvents.filter((e) => directAdIds.has(e.adId) && e.placement === value);
    const impressions = events.filter((e) => e.eventType === 'impression').length;
    const clicks = events.filter((e) => e.eventType === 'click').length;
    const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : '0.00';
    const configuredCount = ads.filter((a) => a.placement === value && a.active).length;
    return { placement: value, label, impressions, clicks, ctr, configuredCount };
  }).filter((row) => row.configuredCount > 0 || row.impressions > 0 || row.clicks > 0);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await seedDemoCatalogToFirestore(user.uid, user.email);
      setFeedback('Demo catalog, categories, genres, languages, and sample ads synced to Firestore.');
      await loadAnalyticsAndStorage();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Seed failed.');
    } finally {
      setSeeding(false);
    }
  };

  const handleMovieStatusChange = async (m: Movie, status: PublicationStatus) => {
    setActionError(null);
    setFeedback(null);
    try {
      await saveMovieAdmin(user.uid, user.email, { ...m, publicationStatus: status });
      setFeedback(`Updated "${m.title}" to ${status}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update movie status.');
    }
  };

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setFeedback(null);
    if (!newSeriesTitle.trim() || !newSeriesDesc.trim()) return;
    try {
      const id = await saveSeriesAdmin(user.uid, user.email, {
        slug: newSeriesTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        title: newSeriesTitle,
        description: newSeriesDesc,
        releaseYear: new Date().getFullYear(),
        seasonsCount: 1,
        genres: ['Drama'],
        languages: ['Hindi'],
        copyrightOwner: newSeriesOwner,
        licenseStatus: 'original',
        publicationStatus: 'published',
        featured: false,
        viewCount: 0,
      });
      setNewSeriesTitle('');
      setNewSeriesDesc('');
      setSelectedSeriesId(id);
      setFeedback('Web Series created in Firestore.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create web series.');
    }
  };

  const handleCreateEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setFeedback(null);
    if (!selectedSeriesId || !epTitle.trim()) return;
    try {
      await saveEpisodeAdmin(user.uid, user.email, {
        seriesId: selectedSeriesId,
        seasonNumber: epSeason,
        episodeNumber: epNumber,
        title: epTitle,
        durationMinutes: epDuration,
        hlsStreamUrl: epHls,
        publicationStatus: 'published',
      });
      setEpTitle('');
      setEpisodesList(await fetchSeriesEpisodes(selectedSeriesId, true));
      setFeedback('Episode published to series.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to publish episode.');
    }
  };

  const resetAdForm = () => {
    setEditingAdId(null);
    setAdSource('direct');
    setAdTitle('');
    setAdAdvertiser('');
    setAdPlacement('below_navigation');
    setAdFormat('direct');
    setAdDestUrl('');
    setAdImageUrl('');
    setAdHtmlContent('');
    setAdDimensions('728x90');
    setAdDevice('all');
    setAdDisplayWeight(1);
    setAdStartDate('');
    setAdEndDate('');
    setAdsensePublisherId('');
    setAdsenseSlotId('');
    setAdsenseFormat('auto');
    setAdResponsive(true);
    setAdError(null);
  };

  const startEditAd = (ad: Advertisement) => {
    const source = resolveAdSource(ad);
    setEditingAdId(ad.id);
    setAdSource(source);
    setAdTitle(ad.title);
    setAdAdvertiser(ad.advertiserName);
    setAdPlacement(ad.placement);
    setAdFormat(ad.format === 'adsense' && source === 'direct' ? 'direct' : ad.format);
    setAdDestUrl(ad.destinationUrl || '');
    setAdImageUrl(ad.imageUrl || '');
    setAdHtmlContent(ad.htmlContent || '');
    setAdDimensions(ad.dimensions || '728x90');
    setAdDevice(ad.deviceTarget);
    setAdDisplayWeight(ad.displayFrequency || 1);
    setAdStartDate(ad.startDate || '');
    setAdEndDate(ad.endDate || '');
    setAdsensePublisherId(ad.adsensePublisherId || '');
    setAdsenseSlotId(ad.adsenseSlotId || '');
    setAdsenseFormat(ad.adsenseFormat || 'auto');
    setAdResponsive(ad.responsive ?? true);
    setAdError(null);
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdError(null);
    if (!adTitle.trim()) {
      setAdError('Campaign title is required.');
      return;
    }

    if (adSource === 'direct') {
      if (!adAdvertiser.trim()) {
        setAdError('Advertiser name is required for direct campaigns.');
        return;
      }
    } else {
      const slotPub = adsensePublisherId.trim();
      const globalPub =
        settingsForm.adsenseDefaultPublisherId?.trim() ||
        settingsForm.adsenseClientId?.trim() ||
        '';
      const effectivePub = slotPub || globalPub;
      if (!effectivePub || !isValidAdSensePublisherId(effectivePub)) {
        setAdError(
          'Enter a valid Google AdSense Publisher ID (ca-pub-xxxxxxxxxxxxxxxx) here or save a Default Publisher ID in the AdSense Configuration section above.'
        );
        return;
      }
      if (slotPub && !isValidAdSensePublisherId(slotPub)) {
        setAdError('Publisher ID must match format ca-pub-xxxxxxxxxxxxxxxx.');
        return;
      }
      if (!isValidAdSenseSlotId(adsenseSlotId)) {
        setAdError('Enter a valid numeric Google AdSense Ad Unit Slot ID (6–20 digits).');
        return;
      }
    }

    const existingAd = editingAdId ? ads.find((a) => a.id === editingAdId) : undefined;

    try {
      await saveAdvertisementAdmin(user.uid, user.email, {
        ...(editingAdId ? { id: editingAdId } : {}),
        adSource,
        title: adTitle,
        advertiserName: adSource === 'adsense' ? (adAdvertiser.trim() || 'Google AdSense') : adAdvertiser,
        placement: adPlacement,
        format: adSource === 'adsense' ? 'adsense' : adFormat,
        destinationUrl: adSource === 'direct' ? adDestUrl || undefined : undefined,
        imageUrl: adSource === 'direct' ? adImageUrl || undefined : undefined,
        htmlContent: adSource === 'direct' ? adHtmlContent || undefined : undefined,
        dimensions: adDimensions || undefined,
        adsensePublisherId: adSource === 'adsense' ? adsensePublisherId.trim() || undefined : undefined,
        adsenseSlotId: adSource === 'adsense' ? adsenseSlotId.trim() : undefined,
        adsenseFormat: adSource === 'adsense' ? adsenseFormat : undefined,
        responsive: adSource === 'adsense' ? adResponsive : undefined,
        deviceTarget: adDevice,
        displayFrequency: adDisplayWeight,
        startDate: adStartDate || undefined,
        endDate: adEndDate || undefined,
        active: existingAd ? existingAd.active : true,
        impressions: adSource === 'adsense' ? 0 : existingAd?.impressions || 0,
        clicks: adSource === 'adsense' ? 0 : existingAd?.clicks || 0,
      });
      resetAdForm();
      setFeedback(editingAdId ? 'Advertisement campaign updated.' : 'Advertisement campaign saved.');
    } catch (err) {
      setAdError(err instanceof Error ? err.message : 'Failed to save advertisement.');
    }
  };

  const handleSaveAdsenseSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdError(null);
    const cleanPub =
      settingsForm.adsenseDefaultPublisherId?.trim() ||
      settingsForm.adsenseClientId?.trim() ||
      '';
    if (cleanPub && !isValidAdSensePublisherId(cleanPub)) {
      setAdError('Default AdSense Publisher ID must match format ca-pub-xxxxxxxxxxxxxxxx.');
      return;
    }
    try {
      await saveSiteSettingsAdmin(user.uid, user.email, {
        ...settingsForm,
        adsenseDefaultPublisherId: cleanPub || undefined,
        adsenseClientId: cleanPub || undefined,
      });
      onSiteSettingsChanged();
      setFeedback('Google AdSense configuration saved to site settings.');
    } catch (err) {
      setAdError(err instanceof Error ? err.message : 'Failed to save AdSense settings.');
    }
  };

  const handleTestAdsenseConfig = async () => {
    setTestingAdsense(true);
    setAdsenseTestResult(null);
    const cleanPub =
      adsensePublisherId.trim() ||
      settingsForm.adsenseDefaultPublisherId?.trim() ||
      settingsForm.adsenseClientId?.trim() ||
      '';
    const cleanSlot = adsenseSlotId.trim();

    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/ads/validate-adsense', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          publisherId: cleanPub,
          slotId: cleanSlot || undefined,
          format: adsenseFormat,
          responsive: adResponsive,
          placement: adPlacement,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.publisherValid) {
        setAdsenseTestResult({
          ok: false,
          message: 'Enter a valid Google AdSense Publisher ID (ca-pub-xxxxxxxxxxxxxxxx) before testing.',
          details: data.error,
        });
        return;
      }
      if (!data.slotValid) {
        setAdsenseTestResult({
          ok: false,
          message: 'Ad Unit Slot ID must be 6–20 numeric digits (leave blank to test Publisher ID only).',
        });
        return;
      }

      try {
        await loadAdSenseScript(cleanPub);
        setAdsenseTestResult({
          ok: true,
          message: `Publisher ID validated (${cleanPub}) & official AdSense script loaded cleanly.`,
          details: `${data.placementPolicyNote}${cleanSlot ? ` Slot ${cleanSlot} format valid.` : ''}`,
        });
      } catch (scriptErr) {
        setAdsenseTestResult({
          ok: false,
          message: 'Server validation passed, but the browser blocked or failed loading pagead2.googlesyndication.com.',
          details: scriptErr instanceof Error ? scriptErr.message : data.placementPolicyNote,
        });
      }
    } catch (err) {
      setAdsenseTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Configuration check failed.',
      });
    } finally {
      setTestingAdsense(false);
    }
  };

  const handleDeleteVaultObject = async (storageKey: string) => {
    setActionError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/storage/objects', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ storageKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete storage object.');
      }
      setFeedback(`Deleted storage object: ${storageKey}`);
      loadAnalyticsAndStorage();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete storage object.');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Admin Sidebar */}
        <aside className="lg:w-64 shrink-0 bg-[#151515] border border-white/10 rounded-lg p-3 h-fit">
          <div className="px-3 py-2 mb-2 border-b border-white/10">
            <p className="text-xs font-semibold text-white">LIONCINEMA Admin</p>
            <p className="text-[11px] text-[#A8A8A8] truncate">{user.email}</p>
          </div>
          <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1" aria-label="Admin sidebar">
            {sidebarItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-left transition-colors whitespace-nowrap ${
                  section === item.id
                    ? 'bg-[#E50914] text-white'
                    : 'text-[#A8A8A8] hover:text-white hover:bg-[#1C1C1C]'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Admin Workspace */}
        <main className="flex-1 min-w-0 space-y-6">
          {feedback && (
            <div className="p-3.5 rounded-md bg-[#151515] border border-emerald-500/40 text-xs text-emerald-300 flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {feedback}
              </span>
              <button type="button" onClick={() => setFeedback(null)} className="text-white/70 hover:text-white">
                Dismiss
              </button>
            </div>
          )}

          {actionError && (
            <div className="p-3.5 rounded-md bg-red-950/60 border border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-4">
              <span>{actionError}</span>
              <button type="button" onClick={() => setActionError(null)} className="text-red-200/80 hover:text-white">
                Dismiss
              </button>
            </div>
          )}

          {section === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-display font-bold text-white">
                    Executive Overview
                  </h1>
                  <p className="text-xs text-[#A8A8A8]">
                    Live Firestore catalog, streaming, advertising, and storage telemetry.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedDemo}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1C1C1C] hover:bg-white/10 border border-white/15 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
                >
                  <Database className="w-4 h-4 text-[#E50914]" />
                  {seeding ? 'Syncing Demo Data...' : 'Import Demo Catalog to Firestore'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Movies', val: movies.length },
                  { label: 'Total Web Series', val: seriesList.length },
                  { label: 'Total Users', val: usersList.length },
                  { label: 'Total Views', val: totalViews.toLocaleString() },
                  { label: 'Total Downloads', val: totalDownloads.toLocaleString() },
                  {
                    label: 'Storage Usage',
                    val: storageInfo
                      ? `${(storageInfo.totalBytes / (1024 * 1024)).toFixed(2)} MB`
                      : '0.00 MB',
                  },
                  { label: 'Active Ads', val: ads.filter((a) => a.active).length },
                  { label: 'Ad Impressions / Clicks', val: `${totalImpressions} / ${totalClicks}` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-[#151515] border border-white/10 rounded-lg p-4 space-y-1"
                  >
                    <p className="text-xs text-[#A8A8A8]">{kpi.label}</p>
                    <p className="text-xl font-display font-bold text-white tabular-nums">
                      {kpi.val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'upload' && (
            <ChunkedUploadEngine
              user={user}
              categories={categories}
              genres={genres}
              languages={languages}
              existingMovies={movies}
              onSaved={() => {
                setSection('movies');
                loadAnalyticsAndStorage();
              }}
            />
          )}

          {section === 'movies' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-xl font-display font-bold text-white">Manage Movies</h2>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#A8A8A8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={movieSearch}
                      onChange={(e) => setMovieSearch(e.target.value)}
                      placeholder="Filter movies..."
                      className="pl-8 pr-3 py-1.5 bg-[#151515] border border-white/10 rounded text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('upload')}
                    className="px-3 py-1.5 bg-[#E50914] text-white text-xs font-semibold rounded"
                  >
                    + Upload Movie
                  </button>
                </div>
              </div>

              <div className="bg-[#151515] border border-white/10 rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[#A8A8A8]">
                    <tr>
                      <th className="py-3 px-4">Title</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Year</th>
                      <th className="py-3 px-4">License</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {movies
                      .filter((m) =>
                        m.title.toLowerCase().includes(movieSearch.toLowerCase())
                      )
                      .map((m) => (
                        <tr key={m.id} className="hover:bg-[#1C1C1C]">
                          <td className="py-3 px-4 font-medium text-white">{m.title}</td>
                          <td className="py-3 px-4 text-[#A8A8A8]">{m.category}</td>
                          <td className="py-3 px-4 tabular-nums text-[#A8A8A8]">
                            {m.releaseYear}
                          </td>
                          <td className="py-3 px-4 text-[#A8A8A8]">{m.licenseStatus}</td>
                          <td className="py-3 px-4">
                            <select
                              value={m.publicationStatus}
                              onChange={(e) =>
                                handleMovieStatusChange(
                                  m,
                                  e.target.value as PublicationStatus
                                )
                              }
                              className="bg-[#080808] border border-white/10 rounded px-2 py-1 text-white"
                            >
                              <option value="draft">draft</option>
                              <option value="scheduled">scheduled</option>
                              <option value="published">published</option>
                              <option value="unpublished">unpublished</option>
                              <option value="archived">archived</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                setActionError(null);
                                try {
                                  await deleteMovieAdmin(user.uid, user.email, m.id);
                                  setFeedback(`Deleted movie "${m.title}".`);
                                } catch (err) {
                                  setActionError(err instanceof Error ? err.message : 'Failed to delete movie.');
                                }
                              }}
                              className="text-red-400 hover:text-red-300 p-1"
                              aria-label={`Delete ${m.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'series' && (
            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-white">Manage Web Series</h2>
              <form
                onSubmit={handleCreateSeries}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">Create New Series</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    required
                    value={newSeriesTitle}
                    onChange={(e) => setNewSeriesTitle(e.target.value)}
                    placeholder="Series Title"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="text"
                    required
                    value={newSeriesOwner}
                    onChange={(e) => setNewSeriesOwner(e.target.value)}
                    placeholder="Copyright Owner"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={newSeriesDesc}
                  onChange={(e) => setNewSeriesDesc(e.target.value)}
                  placeholder="Series description..."
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Save Web Series
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {seriesList.map((s) => (
                  <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">{s.title}</p>
                      <p className="text-xs text-[#A8A8A8]">
                        {s.releaseYear} · {s.seasonsCount} Season(s) · {s.publicationStatus}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeriesId(s.id);
                        setSection('episodes');
                      }}
                      className="px-3 py-1.5 bg-[#1C1C1C] border border-white/10 text-xs text-white rounded"
                    >
                      Manage Episodes
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'episodes' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-display font-bold text-white">Manage Episodes</h2>
                <select
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="px-3 py-2 bg-[#151515] border border-white/10 rounded text-sm text-white"
                >
                  {seriesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <form
                onSubmit={handleCreateEpisode}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 gap-4"
              >
                <input
                  type="text"
                  required
                  value={epTitle}
                  onChange={(e) => setEpTitle(e.target.value)}
                  placeholder="Episode Title"
                  className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
                <input
                  type="url"
                  required
                  value={epHls}
                  onChange={(e) => setEpHls(e.target.value)}
                  placeholder="HLS (.m3u8) or MP4 URL"
                  className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
                <div className="flex gap-3">
                  <input
                    type="number"
                    min={1}
                    value={epSeason}
                    onChange={(e) => setEpSeason(Number(e.target.value))}
                    placeholder="Season"
                    className="w-1/3 px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={epNumber}
                    onChange={(e) => setEpNumber(Number(e.target.value))}
                    placeholder="Episode"
                    className="w-1/3 px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={epDuration}
                    onChange={(e) => setEpDuration(Number(e.target.value))}
                    placeholder="Min"
                    className="w-1/3 px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Publish Episode
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {episodesList.map((ep) => (
                  <div key={ep.id} className="p-4 flex items-center justify-between text-xs">
                    <span className="text-white font-medium">
                      S{ep.seasonNumber}E{ep.episodeNumber} · {ep.title} ({ep.durationMinutes} min)
                    </span>
                    <span className="text-[#A8A8A8]">{ep.publicationStatus}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(section === 'categories' || section === 'genres' || section === 'languages') && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white capitalize">
                Manage {section}
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setActionError(null);
                  if (!taxName.trim()) return;
                  const list =
                    section === 'categories'
                      ? categories
                      : section === 'genres'
                      ? genres
                      : languages;
                  try {
                    await saveTaxonomyAdmin(section, {
                      id: `${section}_${taxName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
                      name: taxName.trim(),
                      slug: taxName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                      sortOrder: list.length + 1,
                      active: true,
                    });
                    setTaxName('');
                    setFeedback(`Added to ${section}.`);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : `Failed to add ${section} item.`);
                  }
                }}
                className="flex gap-3"
              >
                <input
                  type="text"
                  value={taxName}
                  onChange={(e) => setTaxName(e.target.value)}
                  placeholder={`New ${section.slice(0, -1)} name...`}
                  className="flex-1 px-3 py-2 bg-[#151515] border border-white/10 rounded text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Add
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {(section === 'categories'
                  ? categories
                  : section === 'genres'
                  ? genres
                  : languages
                ).map((item) => (
                  <div key={item.id} className="p-3.5 flex items-center justify-between text-sm">
                    <span className="text-white">{item.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        setActionError(null);
                        try {
                          await deleteTaxonomyAdmin(section, item.id);
                          setFeedback(`Removed "${item.name}".`);
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Delete failed.');
                        }
                      }}
                      className="text-red-400 hover:text-red-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'ads' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-display font-bold text-white">
                    Advertisement Management
                  </h2>
                  <p className="text-xs text-[#A8A8A8]">
                    Manage Direct Advertiser campaigns and Google AdSense placements across desktop and mobile slots.
                  </p>
                </div>
              </div>

              {/* Google AdSense Global Configuration */}
              <form
                onSubmit={handleSaveAdsenseSettings}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-sm font-semibold text-white">
                        Google AdSense Configuration
                      </h3>
                      {(() => {
                        const effectivePub =
                          settingsForm.adsenseDefaultPublisherId || settingsForm.adsenseClientId;
                        const status = deriveAdSenseVerificationStatus({
                          adsenseEnabled: settingsForm.adsenseEnabled,
                          publisherId: effectivePub,
                        });
                        if (status === 'configured') {
                          return (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-[11px] text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              Configured Locally (Verify Domain in AdSense Console)
                            </span>
                          );
                        }
                        if (status === 'pending_verification') {
                          return (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/30 text-[11px] text-amber-300">
                              ID Saved · AdSense Paused
                            </span>
                          );
                        }
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-[#A8A8A8]">
                            Not Configured
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-xs text-[#A8A8A8] mt-1">
                      Enter your verified Google AdSense Publisher ID. AdSense measures impressions and clicks directly.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 text-xs text-white">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.adsEnabled}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          adsEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#E50914] w-4 h-4"
                    />
                    Enable Advertisements Globally
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.adsenseEnabled ?? true}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          adsenseEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#E50914] w-4 h-4"
                    />
                    Enable Google AdSense
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsForm.adsenseAutoAdsEnabled)}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          adsenseAutoAdsEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#E50914] w-4 h-4"
                    />
                    Enable AdSense Auto Ads Script
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-[#A8A8A8] mb-1">
                      Publisher ID / adsenseClientId (ca-pub-xxxxxxxxxxxxxxxx)
                    </label>
                    <input
                      type="text"
                      value={settingsForm.adsenseDefaultPublisherId || settingsForm.adsenseClientId || ''}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          adsenseDefaultPublisherId: e.target.value,
                          adsenseClientId: e.target.value,
                        })
                      }
                      placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm font-mono text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleTestAdsenseConfig}
                    disabled={testingAdsense}
                    className="px-4 py-2 bg-[#1C1C1C] hover:bg-white/10 border border-white/15 text-white text-xs font-semibold rounded h-[38px] disabled:opacity-60"
                  >
                    {testingAdsense ? 'Testing...' : 'Test Configuration'}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#E50914] hover:bg-[#c80812] text-white text-xs font-semibold rounded h-[38px]"
                  >
                    Save Settings
                  </button>
                </div>

                {adsenseTestResult && (
                  <div
                    className={`p-3 rounded border text-xs space-y-1 ${
                      adsenseTestResult.ok
                        ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                        : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                    }`}
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      {adsenseTestResult.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {adsenseTestResult.message}
                    </p>
                    {adsenseTestResult.details && (
                      <p className="text-[11px] opacity-90">{adsenseTestResult.details}</p>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-[#A8A8A8] leading-relaxed">
                  Where to find IDs: In Google AdSense, open <strong className="text-white">Account → Settings → Account information</strong> for your Publisher ID (<code className="text-white/90">ca-pub-...</code>), and <strong className="text-white">Ads → By ad unit → Display ads</strong> for each numeric <code className="text-white/90">data-ad-slot</code> ID. Domain approval and live ad fill are controlled exclusively inside your Google AdSense dashboard.
                </p>
              </form>

              {/* Create / Edit Campaign Form */}
              <form
                onSubmit={handleCreateAd}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">
                    {editingAdId ? 'Edit Advertisement Campaign' : 'Create Advertisement Campaign'}
                  </h3>

                  {/* Advertising Source Selector */}
                  <div className="inline-flex rounded-md bg-[#080808] p-1 border border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setAdSource('direct');
                        if (adFormat === 'adsense') setAdFormat('direct');
                        setAdError(null);
                      }}
                      className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                        adSource === 'direct'
                          ? 'bg-[#E50914] text-white'
                          : 'text-[#A8A8A8] hover:text-white'
                      }`}
                    >
                      Direct Advertiser
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdSource('adsense');
                        setAdFormat('adsense');
                        if (!adAdvertiser) setAdAdvertiser('Google AdSense');
                        setAdError(null);
                      }}
                      className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                        adSource === 'adsense'
                          ? 'bg-[#E50914] text-white'
                          : 'text-[#A8A8A8] hover:text-white'
                      }`}
                    >
                      Google AdSense
                    </button>
                  </div>
                </div>

                {adError && (
                  <div className="p-3 rounded bg-red-950/60 border border-red-500/40 text-xs text-red-200">
                    {adError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-[#A8A8A8] mb-1">Campaign Title</label>
                    <input
                      type="text"
                      required
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      placeholder={adSource === 'adsense' ? 'e.g. Home Below Nav AdSense' : 'Campaign Title'}
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A8A8A8] mb-1">
                      {adSource === 'adsense' ? 'Network Label' : 'Advertiser Name'}
                    </label>
                    <input
                      type="text"
                      required={adSource === 'direct'}
                      value={adAdvertiser}
                      onChange={(e) => setAdAdvertiser(e.target.value)}
                      placeholder={adSource === 'adsense' ? 'Google AdSense' : 'Advertiser Name'}
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A8A8A8] mb-1">Placement Slot</label>
                    <select
                      value={adPlacement}
                      onChange={(e) => setAdPlacement(e.target.value as AdPlacement)}
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                    >
                      {AD_PLACEMENTS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label} ({p.value})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {adSource === 'direct' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Creative Format</label>
                        <select
                          value={adFormat}
                          onChange={(e) => setAdFormat(e.target.value as AdFormat)}
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        >
                          <option value="direct">Direct Campaign</option>
                          <option value="image_banner">Image Banner</option>
                          <option value="html5_creative">HTML5 Creative</option>
                          <option value="ad_tag">Third-Party Ad Tag</option>
                          <option value="ad_manager">Google Ad Manager</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Device Target</label>
                        <select
                          value={adDevice}
                          onChange={(e) => setAdDevice(e.target.value as 'all' | 'desktop' | 'mobile')}
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        >
                          <option value="all">Desktop & Mobile</option>
                          <option value="desktop">Desktop Only</option>
                          <option value="mobile">Mobile Only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Dimensions</label>
                        <input
                          type="text"
                          value={adDimensions}
                          onChange={(e) => setAdDimensions(e.target.value)}
                          placeholder="e.g. 728x90"
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Destination URL</label>
                        <input
                          type="url"
                          value={adDestUrl}
                          onChange={(e) => setAdDestUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        />
                      </div>
                    </div>

                    {adFormat === 'image_banner' && (
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Banner Image URL</label>
                        <input
                          type="url"
                          value={adImageUrl}
                          onChange={(e) => setAdImageUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        />
                      </div>
                    )}

                    {['html5_creative', 'ad_tag', 'ad_manager'].includes(adFormat) && (
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Creative Snippet</label>
                        <textarea
                          rows={3}
                          value={adHtmlContent}
                          onChange={(e) => setAdHtmlContent(e.target.value)}
                          placeholder="Paste approved ad tag / HTML5 snippet (renders in sandboxed iframe)..."
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-xs font-mono text-white"
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">
                          Publisher ID {settingsForm.adsenseDefaultPublisherId ? '(optional override)' : '(required)'}
                        </label>
                        <input
                          type="text"
                          value={adsensePublisherId}
                          onChange={(e) => setAdsensePublisherId(e.target.value)}
                          placeholder={settingsForm.adsenseDefaultPublisherId || 'ca-pub-xxxxxxxxxxxxxxxx'}
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">
                          Ad Unit Slot ID (required)
                        </label>
                        <input
                          type="text"
                          required
                          value={adsenseSlotId}
                          onChange={(e) => setAdsenseSlotId(e.target.value)}
                          placeholder="e.g. 1234567890"
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">AdSense Format</label>
                        <select
                          value={adsenseFormat}
                          onChange={(e) => setAdsenseFormat(e.target.value as AdSenseFormat)}
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        >
                          <option value="auto">auto (Adaptive)</option>
                          <option value="rectangle">rectangle</option>
                          <option value="horizontal">horizontal</option>
                          <option value="vertical">vertical</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">Device Target</label>
                        <select
                          value={adDevice}
                          onChange={(e) => setAdDevice(e.target.value as 'all' | 'desktop' | 'mobile')}
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        >
                          <option value="all">Desktop & Mobile</option>
                          <option value="desktop">Desktop Only</option>
                          <option value="mobile">Mobile Only</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                      <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={adResponsive}
                          onChange={(e) => setAdResponsive(e.target.checked)}
                          className="accent-[#E50914] w-4 h-4"
                        />
                        Responsive Display Ad (full-width-responsive)
                      </label>
                      <div>
                        <label className="block text-xs text-[#A8A8A8] mb-1">
                          Dimensions Hint (used when non-responsive)
                        </label>
                        <input
                          type="text"
                          value={adDimensions}
                          onChange={(e) => setAdDimensions(e.target.value)}
                          placeholder="e.g. 728x90 or 300x250"
                          className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                        />
                      </div>
                      <p className="text-[11px] text-[#A8A8A8]">
                        Impressions & clicks for AdSense units are measured strictly by Google AdSense.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-[#A8A8A8] mb-1">Start Date (optional)</label>
                    <input
                      type="date"
                      value={adStartDate}
                      onChange={(e) => setAdStartDate(e.target.value)}
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A8A8A8] mb-1">End Date (optional)</label>
                    <input
                      type="date"
                      value={adEndDate}
                      onChange={(e) => setAdEndDate(e.target.value)}
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A8A8A8] mb-1">Rotation Weight (1–10)</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={adDisplayWeight}
                      onChange={(e) => setAdDisplayWeight(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                      className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                    />
                  </div>
                </div>

                {/* Desktop & Mobile Non-Synthetic Layout Preview */}
                <div className="border border-white/10 rounded-lg bg-[#0c0c0c] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-white">
                        Placement Layout Preview (Zero Synthetic Telemetry)
                      </p>
                      <p className="text-[11px] text-[#A8A8A8]">
                        Slot: {adPlacement} · Target: {adDevice}
                        {(adPlacement === 'above_player' || adPlacement === 'below_player') &&
                          ' · Spaced safely away from video player controls'}
                      </p>
                    </div>
                    <div className="inline-flex rounded bg-[#151515] p-0.5 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('desktop')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium ${
                          previewDevice === 'desktop'
                            ? 'bg-[#E50914] text-white'
                            : 'text-[#A8A8A8] hover:text-white'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        Desktop Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('mobile')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium ${
                          previewDevice === 'mobile'
                            ? 'bg-[#E50914] text-white'
                            : 'text-[#A8A8A8] hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        Mobile Preview
                      </button>
                    </div>
                  </div>

                  <div
                    className={`mx-auto rounded-lg border border-dashed border-white/15 bg-[#151515] overflow-hidden transition-all ${
                      previewDevice === 'mobile' ? 'max-w-[375px]' : 'w-full'
                    }`}
                  >
                    {(adDevice === 'desktop' && previewDevice === 'mobile') ||
                    (adDevice === 'mobile' && previewDevice === 'desktop') ? (
                      <div className="p-4 text-center text-xs text-[#A8A8A8]">
                        Hidden on {previewDevice} (Device Target set to <strong>{adDevice}</strong>).
                      </div>
                    ) : adSource === 'adsense' ? (
                      <div className="p-3 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-[#A8A8A8] border-b border-white/5 pb-1">
                          <span>Advertisement · Google AdSense</span>
                          <span>
                            {adResponsive ? `Responsive (${adsenseFormat})` : adDimensions || adsenseFormat}
                          </span>
                        </div>
                        <div className="rounded bg-[#1C1C1C] border border-white/10 px-4 py-5 text-center space-y-1">
                          <p className="text-xs font-mono text-white">
                            data-ad-client: {adsensePublisherId.trim() || settingsForm.adsenseDefaultPublisherId || settingsForm.adsenseClientId || 'Not set'}
                          </p>
                          <p className="text-xs font-mono text-[#A8A8A8]">
                            data-ad-slot: {adsenseSlotId.trim() || 'Not set'} · data-ad-format: {adsenseFormat}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3">
                        {adImageUrl && isSafeDestinationUrl(adImageUrl) ? (
                          <div className="relative">
                            <img
                              src={adImageUrl.trim()}
                              alt={adTitle || 'Direct Campaign Preview'}
                              referrerPolicy="no-referrer"
                              className="w-full max-h-24 object-cover rounded"
                            />
                            <span className="absolute top-2 right-2 text-[10px] bg-black/75 text-[#A8A8A8] px-2 py-0.5 rounded">
                              Sponsored · {adAdvertiser || 'Direct Advertiser'}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3 px-2 py-2">
                            <div className="min-w-0">
                              <p className="text-[11px] text-[#A8A8A8]">
                                Sponsored · {adAdvertiser || 'Direct Advertiser'}
                              </p>
                              <p className="text-sm font-medium text-white truncate">
                                {adTitle || 'Direct Campaign Preview Title'}
                              </p>
                            </div>
                            <span className="px-3 py-1.5 rounded bg-[#1C1C1C] border border-white/10 text-xs text-white shrink-0">
                              Learn More
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                  >
                    {editingAdId ? 'Update Advertisement' : 'Save Advertisement'}
                  </button>
                  {editingAdId && (
                    <button
                      type="button"
                      onClick={resetAdForm}
                      className="px-4 py-2 bg-[#1C1C1C] border border-white/10 text-xs text-white rounded"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {ads.length === 0 ? (
                  <p className="p-6 text-sm text-[#A8A8A8]">No advertisement campaigns configured yet.</p>
                ) : (
                  ads.map((ad) => {
                    const source = resolveAdSource(ad);
                    return (
                      <div key={ad.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-white">{ad.title}</p>
                          <p className="text-[#A8A8A8]">
                            {source === 'adsense' ? 'Google AdSense' : `Direct · ${ad.advertiserName}`} · {ad.placement} · {ad.deviceTarget}
                            {source === 'adsense' && ad.adsenseSlotId ? ` · Slot: ${ad.adsenseSlotId} (${ad.adsenseFormat || 'auto'}${ad.responsive === false ? ', fixed' : ', responsive'})` : ` · ${ad.format}`}
                            {(ad.startDate || ad.endDate) ? ` · ${ad.startDate || 'Now'} → ${ad.endDate || 'Ongoing'}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditAd(ad)}
                            className="p-1.5 text-[#A8A8A8] hover:text-white"
                            aria-label={`Edit ${ad.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError(null);
                              try {
                                await saveAdvertisementAdmin(user.uid, user.email, {
                                  ...ad,
                                  active: !ad.active,
                                });
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Failed to update campaign state.');
                              }
                            }}
                            className={`px-3 py-1 rounded font-medium ${
                              ad.active
                                ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                                : 'bg-[#1C1C1C] text-[#A8A8A8]'
                            }`}
                          >
                            {ad.active ? 'Active' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError(null);
                              try {
                                await deleteAdvertisementAdmin(user.uid, user.email, ad.id);
                                setFeedback(`Deleted ad "${ad.title}".`);
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Failed to delete campaign.');
                              }
                            }}
                            className="text-red-400 hover:text-red-300"
                            aria-label={`Delete ${ad.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {section === 'ad_analytics' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-display font-bold text-white">Ad Analytics & CTR</h2>
                <p className="text-xs text-[#A8A8A8]">
                  Direct advertiser performance tracked atomically in Firestore, separated strictly from Google AdSense reporting.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Direct Impressions</p>
                  <p className="text-2xl font-bold tabular-nums text-white">{totalImpressions}</p>
                </div>
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Direct Clicks</p>
                  <p className="text-2xl font-bold tabular-nums text-white">{totalClicks}</p>
                </div>
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Direct Campaign CTR</p>
                  <p className="text-2xl font-bold tabular-nums text-white">{overallCtr}%</p>
                </div>
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Active AdSense Units</p>
                  <p className="text-2xl font-bold tabular-nums text-white">
                    {adsenseAds.filter((a) => a.active).length}
                  </p>
                </div>
              </div>

              {/* Direct Campaign Performance Breakdown */}
              <div className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Direct Campaign Performance</h3>
                {directCampaignMetrics.length === 0 ? (
                  <p className="text-xs text-[#A8A8A8]">No direct advertiser campaigns configured.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[#A8A8A8] border-b border-white/10">
                        <tr>
                          <th className="py-2 pr-3">Campaign</th>
                          <th className="py-2 pr-3">Placement</th>
                          <th className="py-2 pr-3">Target</th>
                          <th className="py-2 pr-3 text-right">Impressions</th>
                          <th className="py-2 pr-3 text-right">Clicks</th>
                          <th className="py-2 pr-3 text-right">CTR</th>
                          <th className="py-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {directCampaignMetrics.map(({ ad, impressions, clicks, ctr }) => (
                          <tr key={ad.id}>
                            <td className="py-2 pr-3 font-medium text-white">
                              {ad.title}
                              <span className="block text-[11px] text-[#A8A8A8]">{ad.advertiserName}</span>
                            </td>
                            <td className="py-2 pr-3 text-[#A8A8A8] font-mono">{ad.placement}</td>
                            <td className="py-2 pr-3 text-[#A8A8A8]">{ad.deviceTarget}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-white">{impressions}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-white">{clicks}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums text-emerald-300">{ctr}%</td>
                            <td className="py-2 text-right">{ad.active ? 'Active' : 'Paused'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Device & Placement Performance Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-white">Device Performance (Direct Events)</h3>
                  <div className="divide-y divide-white/5 text-xs">
                    {deviceBreakdown.map((row) => (
                      <div key={row.deviceType} className="py-2 flex items-center justify-between">
                        <span className="capitalize text-white font-medium">{row.deviceType}</span>
                        <span className="font-mono tabular-nums text-[#A8A8A8]">
                          {row.impressions} impr · {row.clicks} clicks · {row.ctr}% CTR
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-white">Placement Performance (Direct Events)</h3>
                  {placementBreakdown.length === 0 ? (
                    <p className="text-xs text-[#A8A8A8]">No direct placement events recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-white/5 text-xs">
                      {placementBreakdown.map((row) => (
                        <div key={row.placement} className="py-2 flex items-center justify-between gap-2">
                          <span className="text-white font-medium">{row.label}</span>
                          <span className="font-mono tabular-nums text-[#A8A8A8]">
                            {row.impressions} impr · {row.clicks} clicks · {row.ctr}% CTR
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Separate Google AdSense Reporting Panel */}
              <div className="bg-[#151515] border border-white/10 rounded-lg p-5 text-xs text-[#A8A8A8] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-white font-semibold">Google AdSense Reporting</p>
                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-[#A8A8A8]">
                    Measured by Google AdSense
                  </span>
                </div>
                <p>
                  Google AdSense impressions, clicks, RPM, and earnings are reported directly in your Google AdSense console. Local synthetic counters are intentionally disabled for AdSense slots.
                </p>
                {adsenseAds.length > 0 && (
                  <div className="divide-y divide-white/5 border-t border-white/10 pt-2">
                    {adsenseAds.map((ad) => (
                      <div key={ad.id} className="py-2 flex items-center justify-between">
                        <span className="text-white">
                          {ad.title} <span className="text-[#A8A8A8]">({ad.placement})</span>
                        </span>
                        <span className="font-mono text-[#A8A8A8]">
                          Slot {ad.adsenseSlotId || '—'} · {ad.active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'users' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">User Management</h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {usersList.map((u) => (
                  <div key={u.uid} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="text-sm font-semibold text-white">{u.displayName}</p>
                      <p className="text-[#A8A8A8] font-mono">{u.uid}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          setActionError(null);
                          try {
                            await updateUserRoleOrStatusAdmin(
                              user.uid,
                              user.email,
                              u.uid,
                              e.target.value as 'user' | 'admin',
                              u.status
                            );
                            setFeedback(`Updated role for ${u.displayName}.`);
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : 'Failed to update user role.');
                          }
                        }}
                        className="bg-[#1C1C1C] border border-white/10 rounded px-2 py-1 text-white"
                      >
                        <option value="user">user</option>
                        <option value="admin">admin</option>
                      </select>
                      <select
                        value={u.status}
                        onChange={async (e) => {
                          setActionError(null);
                          try {
                            await updateUserRoleOrStatusAdmin(
                              user.uid,
                              user.email,
                              u.uid,
                              u.role,
                              e.target.value as 'active' | 'suspended'
                            );
                            setFeedback(`Updated status for ${u.displayName}.`);
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : 'Failed to update user status.');
                          }
                        }}
                        className="bg-[#1C1C1C] border border-white/10 rounded px-2 py-1 text-white"
                      >
                        <option value="active">active</option>
                        <option value="suspended">suspended</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'copyright' && (
            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-white">
                Copyright & DMCA Takedown Queue
              </h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {takedowns.length === 0 ? (
                  <p className="p-6 text-sm text-[#A8A8A8]">No copyright complaints or contact requests pending.</p>
                ) : (
                  takedowns.map((t) => (
                    <div key={t.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">
                          [{t.requestType.toUpperCase()}] {t.targetTitle || t.claimantName}
                        </span>
                        <span className="text-[#A8A8A8]">{t.status}</span>
                      </div>
                      <p className="text-[#A8A8A8]">
                        From: {t.claimantName} ({t.claimantEmail})
                      </p>
                      <p className="text-white/90">{t.details}</p>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            setActionError(null);
                            try {
                              await updateTakedownStatusAdmin(
                                user.uid,
                                user.email,
                                t.id,
                                'resolved',
                                t.targetMediaId
                              );
                              loadAnalyticsAndStorage();
                              setFeedback('Copyright request resolved.');
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'Failed to update takedown request.');
                            }
                          }}
                          className="px-3 py-1 bg-[#E50914] text-white rounded"
                        >
                          Resolve & Disable Disputed Content
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setActionError(null);
                            try {
                              await updateTakedownStatusAdmin(user.uid, user.email, t.id, 'rejected');
                              loadAnalyticsAndStorage();
                              setFeedback('Request marked as rejected.');
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'Failed to reject takedown request.');
                            }
                          }}
                          className="px-3 py-1 bg-[#1C1C1C] text-white border border-white/10 rounded"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'reports' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">Platform Reports</h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-3 text-xs">
                <p className="text-sm font-semibold text-white">Most Viewed Movies</p>
                {[...movies]
                  .sort((a, b) => b.viewCount - a.viewCount)
                  .slice(0, 5)
                  .map((m) => (
                    <div key={m.id} className="flex justify-between py-1.5 border-b border-white/5">
                      <span className="text-white">{m.title}</span>
                      <span className="font-mono tabular-nums text-[#A8A8A8]">
                        {m.viewCount.toLocaleString()} views · {m.downloadCount.toLocaleString()} downloads
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {(section === 'seo' || section === 'settings') && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setActionError(null);
                setFeedback(null);
                const cleanPub =
                  settingsForm.adsenseDefaultPublisherId?.trim() ||
                  settingsForm.adsenseClientId?.trim() ||
                  '';
                if (cleanPub && !isValidAdSensePublisherId(cleanPub)) {
                  setActionError('Default AdSense Publisher ID must match format ca-pub-xxxxxxxxxxxxxxxx.');
                  return;
                }
                try {
                  await saveSiteSettingsAdmin(user.uid, user.email, {
                    ...settingsForm,
                    adsenseDefaultPublisherId: cleanPub || undefined,
                    adsenseClientId: cleanPub || undefined,
                  });
                  onSiteSettingsChanged();
                  setFeedback('Site and SEO settings updated.');
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Failed to save site settings.');
                }
              }}
              className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4"
            >
              <h2 className="text-xl font-display font-bold text-white">
                {section === 'seo' ? 'SEO & Indexing Settings' : 'Website Settings'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A8A8A8] mb-1">Site Name</label>
                  <input
                    type="text"
                    value={settingsForm.siteName}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, siteName: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A8A8A8] mb-1">Tagline</label>
                  <input
                    type="text"
                    value={settingsForm.tagline}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, tagline: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#A8A8A8] mb-1">SEO Meta Title</label>
                <input
                  type="text"
                  value={settingsForm.seoTitle}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, seoTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A8A8A8] mb-1">SEO Meta Description</label>
                <textarea
                  rows={2}
                  value={settingsForm.seoDescription}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, seoDescription: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
              </div>
              <div className="flex flex-wrap gap-6 text-xs text-white">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsForm.adsEnabled}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, adsEnabled: e.target.checked })
                    }
                    className="accent-[#E50914]"
                  />
                  Enable Advertisements Globally
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsForm.adsenseEnabled ?? true}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, adsenseEnabled: e.target.checked })
                    }
                    className="accent-[#E50914]"
                  />
                  Enable Google AdSense Placements
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsForm.maintenanceMode}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        maintenanceMode: e.target.checked,
                      })
                    }
                    className="accent-[#E50914]"
                  />
                  Maintenance Mode
                </label>
              </div>
              <div>
                <label className="block text-xs text-[#A8A8A8] mb-1">
                  Default Google AdSense Publisher ID
                </label>
                <input
                  type="text"
                  value={settingsForm.adsenseDefaultPublisherId || settingsForm.adsenseClientId || ''}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      adsenseDefaultPublisherId: e.target.value,
                      adsenseClientId: e.target.value,
                    })
                  }
                  placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm font-mono text-white"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
              >
                Save Settings
              </button>
            </form>
          )}

          {section === 'storage' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">
                Cloud & Vault Storage Management
              </h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg p-5 text-xs space-y-2">
                <p className="text-white font-semibold">
                  Active Storage Provider: {storageInfo?.provider || 'local_vault'}
                </p>
                <p className="text-[#A8A8A8]">
                  Objects: {storageInfo?.objectCount ?? 0} · Used:{' '}
                  {storageInfo
                    ? `${(storageInfo.totalBytes / (1024 * 1024)).toFixed(2)} MB`
                    : '0.00 MB'}
                </p>
                <p className="text-[#A8A8A8]">
                  Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET in environment secrets for Cloudflare R2 production delivery.
                </p>
              </div>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {(storageInfo?.objects || []).map((obj) => (
                  <div key={obj.key} className="p-3.5 flex items-center justify-between text-xs">
                    <span className="font-mono text-white truncate max-w-md">{obj.key}</span>
                    <div className="flex items-center gap-4">
                      <span className="tabular-nums text-[#A8A8A8]">
                        {(obj.size / (1024 * 1024)).toFixed(2)} MB
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteVaultObject(obj.key)}
                        className="text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {uploadJobs.length > 0 && (
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4 space-y-2 text-xs">
                  <p className="font-semibold text-white">Recent Upload Jobs</p>
                  {uploadJobs.map((j) => (
                    <div key={j.id} className="flex justify-between text-[#A8A8A8]">
                      <span>{j.fileName}</span>
                      <span>
                        {j.status} ({j.progressPercent}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'security_logs' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">
                Security & Audit Logs
              </h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {auditLogs.length === 0 ? (
                  <p className="p-6 text-sm text-[#A8A8A8]">No audit entries recorded yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex justify-between text-white font-semibold">
                        <span>{log.action}</span>
                        <span className="font-mono text-[#A8A8A8]">{log.resourceType}</span>
                      </div>
                      <p className="text-[#A8A8A8]">
                        Actor: {log.actorEmail || log.actorUid}{' '}
                        {log.details ? `· ${log.details}` : ''}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'profile' && (
            <div className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4">
              <h2 className="text-xl font-display font-bold text-white">Admin Profile & 2FA</h2>
              <p className="text-sm text-[#A8A8A8]">
                Authenticated Administrator: <strong className="text-white">{user.email}</strong> (Verified Google Identity)
              </p>
              <label className="flex items-center gap-3 text-sm text-white">
                <input
                  type="checkbox"
                  checked={totpEnabled}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setActionError(null);
                    setTotpEnabled(next);
                    try {
                      await updateUserPrivatePreferences(user.uid, { totpEnabled: next });
                      setFeedback(`Admin 2FA preference ${next ? 'enabled' : 'disabled'}.`);
                    } catch (err) {
                      setTotpEnabled(!next);
                      setActionError(err instanceof Error ? err.message : 'Failed to update 2FA preference.');
                    }
                  }}
                  className="accent-[#E50914] w-4 h-4"
                />
                Require hardware/TOTP two-factor verification on sensitive admin actions
              </label>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
