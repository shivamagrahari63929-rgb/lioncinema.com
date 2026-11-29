export type PublicationStatus = 'draft' | 'scheduled' | 'published' | 'unpublished' | 'archived';
export type LicenseStatus = 'licensed' | 'public_domain' | 'original' | 'expired' | 'disputed';

export interface DownloadRendition {
  quality: '480p' | '720p' | '1080p';
  fileSizeLabel: string;
  language: string;
  subtitlesIncluded: boolean;
  storageKey?: string;
  externalUrl?: string;
}

export interface SubtitleTrack {
  language: string;
  label: string;
  url: string;
}

export interface Movie {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  posterUrl?: string;
  backdropUrl?: string;
  releaseYear: number;
  durationMinutes: number;
  category: string;
  genres: string[];
  languages: string[];
  director?: string;
  cast?: string[];
  trailerUrl?: string;
  imdbId?: string;
  verifiedRating?: number;
  certification?: string;
  videoSourceKey?: string;
  hlsStreamUrl?: string;
  streamingAvailable: boolean;
  downloadAvailable: boolean;
  downloadRenditions?: DownloadRendition[];
  subtitles?: SubtitleTrack[];
  copyrightOwner: string;
  licenseStatus: LicenseStatus;
  licenseStartDate?: string;
  licenseExpirationDate?: string;
  publicationStatus: PublicationStatus;
  featured: boolean;
  trending: boolean;
  isDemo?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  viewCount: number;
  downloadCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Series {
  id: string;
  slug: string;
  title: string;
  description: string;
  posterUrl?: string;
  backdropUrl?: string;
  releaseYear: number;
  seasonsCount: number;
  genres: string[];
  languages: string[];
  copyrightOwner: string;
  licenseStatus: LicenseStatus;
  publicationStatus: PublicationStatus;
  featured: boolean;
  isDemo?: boolean;
  viewCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Episode {
  id: string;
  seriesId: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  description?: string;
  durationMinutes: number;
  thumbnailUrl?: string;
  videoSourceKey?: string;
  hlsStreamUrl?: string;
  subtitles?: SubtitleTrack[];
  publicationStatus: PublicationStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaxonomyItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
  active: boolean;
  createdAt?: unknown;
}

export type AdPlacement =
  | 'header_banner'
  | 'below_navigation'
  | 'hero_section'
  | 'between_rows'
  | 'sidebar'
  | 'movie_detail'
  | 'above_player'
  | 'below_player'
  | 'footer'
  | 'mobile_banner'
  | 'in_content';

export type AdSource = 'direct' | 'adsense';

export type AdSenseFormat =
  | 'auto'
  | 'horizontal'
  | 'vertical'
  | 'rectangle';

export type AdSenseVerificationStatus =
  | 'unconfigured'
  | 'pending_verification'
  | 'configured';

export type AdSelectionStrategy =
  | 'rotate'
  | 'weighted'
  | 'direct_first'
  | 'adsense_first';

export type AdFormat =
  | 'image_banner'
  | 'html5_creative'
  | 'ad_tag'
  | 'adsense'
  | 'ad_manager'
  | 'direct';

export interface Advertisement {
  id: string;
  adSource?: AdSource;
  title: string;
  advertiserName: string;
  placement: AdPlacement;
  format: AdFormat;
  destinationUrl?: string;
  imageUrl?: string;
  htmlContent?: string;
  dimensions?: string;
  adsensePublisherId?: string;
  adsenseSlotId?: string;
  adsenseFormat?: AdSenseFormat;
  responsive?: boolean;
  deviceTarget: 'all' | 'desktop' | 'mobile';
  displayFrequency?: number;
  active: boolean;
  startDate?: string;
  endDate?: string;
  impressions: number;
  clicks: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdEvent {
  id: string;
  adId: string;
  eventType: 'impression' | 'click';
  placement: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  createdAt?: unknown;
}

export interface DownloadLog {
  id: string;
  userId?: string;
  mediaId: string;
  quality: '480p' | '720p' | '1080p';
  createdAt?: unknown;
}

export interface UploadJob {
  id: string;
  adminUid: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  sha256?: string;
  storageKey: string;
  storageProvider: 'r2' | 's3' | 'local_vault';
  status: 'uploading' | 'paused' | 'processing' | 'ready' | 'failed' | 'cancelled';
  progressPercent: number;
  movieId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TakedownRequest {
  id: string;
  requestType: 'dmca' | 'contact' | 'grievance';
  claimantName: string;
  claimantEmail: string;
  targetMediaId?: string;
  targetTitle?: string;
  details: string;
  status: 'pending' | 'reviewing' | 'resolved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: string;
  createdAt?: unknown;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  seoTitle: string;
  seoDescription: string;
  adsEnabled: boolean;
  adsenseEnabled?: boolean;
  adsenseAutoAdsEnabled?: boolean;
  adsensePublisherVerificationStatus?: AdSenseVerificationStatus;
  adsenseDefaultPublisherId?: string;
  adsenseClientId?: string;
  maintenanceMode: boolean;
  grievanceOfficerEmail?: string;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  totpEnabled: boolean;
  consentAnalytics: boolean;
  consentAds: boolean;
  updatedAt?: unknown;
}

export interface WatchlistItem {
  id: string;
  userId: string;
  mediaId: string;
  mediaType: 'movie' | 'series';
  isFavorite: boolean;
  addedAt?: unknown;
}

export interface WatchHistoryItem {
  id: string;
  userId: string;
  mediaId: string;
  mediaType: 'movie' | 'series';
  episodeId?: string;
  progressSeconds: number;
  durationSeconds: number;
  completed: boolean;
  updatedAt?: unknown;
}
