import type { AdSource, Advertisement } from '../types/lioncinema';

export const ADSENSE_PUBLISHER_ID_REGEX = /^ca-pub-\d{10,20}$/;
export const ADSENSE_SLOT_ID_REGEX = /^\d{6,20}$/;

export function isValidAdSensePublisherId(value?: string | null): boolean {
  if (!value) return false;
  return ADSENSE_PUBLISHER_ID_REGEX.test(value.trim());
}

export function isValidAdSenseSlotId(value?: string | null): boolean {
  if (!value) return false;
  return ADSENSE_SLOT_ID_REGEX.test(value.trim());
}

export function resolveAdSource(
  ad: Pick<Advertisement, 'adSource' | 'format' | 'adsensePublisherId' | 'adsenseSlotId'>
): AdSource {
  if (ad.adSource === 'adsense' || ad.adSource === 'direct') {
    return ad.adSource;
  }
  if (ad.format === 'adsense' && (ad.adsenseSlotId || ad.adsensePublisherId)) {
    return 'adsense';
  }
  return 'direct';
}

export function isAdSenseCampaign(
  ad: Pick<Advertisement, 'adSource' | 'format' | 'adsensePublisherId' | 'adsenseSlotId'>
): boolean {
  return resolveAdSource(ad) === 'adsense' || ad.format === 'adsense';
}

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

let scriptLoadPromise: Promise<void> | null = null;
let loadedPublisherId: string | null = null;

/**
 * Loads the official Google AdSense script at most once per page session.
 */
export function loadAdSenseScript(publisherId: string): Promise<void> {
  const cleanId = publisherId.trim();
  if (!isValidAdSensePublisherId(cleanId)) {
    return Promise.reject(
      new Error('Invalid Google AdSense Publisher ID. Expected format: ca-pub-xxxxxxxxxxxxxxxx.')
    );
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google AdSense can only load in a browser environment.'));
  }

  if (scriptLoadPromise && loadedPublisherId === cleanId) {
    return scriptLoadPromise;
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[data-lioncinema-adsense="true"], script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  );

  if (existingScript) {
    if (existingScript.dataset.loaded === 'true' || Array.isArray(window.adsbygoogle)) {
      loadedPublisherId = cleanId;
      scriptLoadPromise = Promise.resolve();
      return scriptLoadPromise;
    }
    if (existingScript.dataset.failed === 'true') {
      return Promise.reject(
        new Error('Google AdSense script failed to load (blocked by browser or network).')
      );
    }
    scriptLoadPromise = new Promise<void>((resolve, reject) => {
      existingScript.addEventListener('load', () => {
        existingScript.dataset.loaded = 'true';
        resolve();
      }, { once: true });
      existingScript.addEventListener('error', () => {
        existingScript.dataset.failed = 'true';
        reject(new Error('Google AdSense script failed to load (blocked by browser or network).'));
      }, { once: true });
    });
    loadedPublisherId = cleanId;
    return scriptLoadPromise;
  }

  loadedPublisherId = cleanId;
  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.lioncinemaAdsense = 'true';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cleanId)}`;

    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => {
      script.dataset.failed = 'true';
      scriptLoadPromise = null;
      reject(
        new Error(
          'Unable to load Google AdSense script. An ad blocker or network policy may be blocking pagead2.googlesyndication.com.'
        )
      );
    };

    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * Parses dimension strings such as "728x90" or "300x250" into pixel styles for fixed-size AdSense units.
 */
export function parseAdDimensions(dimensions?: string): { width?: number; height?: number } {
  if (!dimensions) return {};
  const match = dimensions.trim().match(/^(\d{2,4})\s*x\s*(\d{2,4})$/i);
  if (!match) return {};
  return {
    width: Number(match[1]),
    height: Number(match[2]),
  };
}

/**
 * Allows only safe http/https URLs or internal app-relative paths/hash routes.
 */
export function isSafeDestinationUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#/') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Strips script tags, executable frames/objects, inline event handlers, and unsafe URI schemes
 * from HTML5 creative markup so no arbitrary JavaScript can execute.
 */
export function sanitizeHtmlCreative(rawHtml?: string | null): string {
  if (!rawHtml) return '';
  return rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?(?:iframe|object|embed|applet|base|meta|link|form)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*')/gi, '$1="#"');
}

export function isAdWithinSchedule(ad: Pick<Advertisement, 'startDate' | 'endDate'>, todayIso?: string): boolean {
  const today = todayIso || new Date().toISOString().slice(0, 10);
  if (ad.startDate && today < ad.startDate) return false;
  if (ad.endDate && today > ad.endDate) return false;
  return true;
}

export function hasValidAdSenseConfig(
  ad: Pick<Advertisement, 'adsensePublisherId' | 'adsenseSlotId'>,
  defaultPublisherId?: string
): boolean {
  const pubId = ad.adsensePublisherId?.trim() || defaultPublisherId?.trim() || '';
  const slotId = ad.adsenseSlotId?.trim() || '';
  return isValidAdSensePublisherId(pubId) && isValidAdSenseSlotId(slotId);
}

export function deriveAdSenseVerificationStatus(params: {
  adsenseEnabled?: boolean;
  publisherId?: string | null;
}): 'unconfigured' | 'pending_verification' | 'configured' {
  const cleanPub = params.publisherId?.trim() || '';
  if (!cleanPub || !isValidAdSensePublisherId(cleanPub)) {
    return 'unconfigured';
  }
  if (params.adsenseEnabled === false) {
    return 'pending_verification';
  }
  return 'configured';
}

export function selectAdForPlacement(
  ads: Advertisement[],
  options: {
    placement: Advertisement['placement'];
    isMobile: boolean;
    adsenseEnabled: boolean;
    defaultAdsensePublisherId?: string;
    strategy?: 'rotate' | 'weighted' | 'direct_first' | 'adsense_first';
    rotationCursor?: number;
    todayIso?: string;
    requireValidAdSenseConfig?: boolean;
  }
): Advertisement | undefined {
  const {
    placement,
    isMobile,
    adsenseEnabled,
    defaultAdsensePublisherId,
    strategy = 'rotate',
    rotationCursor = 0,
    todayIso,
    requireValidAdSenseConfig = true,
  } = options;

  const eligible = ads.filter((ad) => {
    if (!ad.active || ad.placement !== placement) return false;
    if (!isAdWithinSchedule(ad, todayIso)) return false;
    if (ad.deviceTarget === 'desktop' && isMobile) return false;
    if (ad.deviceTarget === 'mobile' && !isMobile) return false;
    if (isAdSenseCampaign(ad)) {
      if (!adsenseEnabled) return false;
      if (requireValidAdSenseConfig && !hasValidAdSenseConfig(ad, defaultAdsensePublisherId)) {
        return false;
      }
    }
    return true;
  });

  if (eligible.length === 0) return undefined;
  if (eligible.length === 1) return eligible[0];

  const directPool = eligible.filter((ad) => !isAdSenseCampaign(ad));
  const adsensePool = eligible.filter((ad) => isAdSenseCampaign(ad));

  let candidatePool = eligible;
  if (strategy === 'direct_first' && directPool.length > 0) {
    candidatePool = directPool;
  } else if (strategy === 'adsense_first' && adsensePool.length > 0) {
    candidatePool = adsensePool;
  }

  if (strategy === 'weighted') {
    const weightedList: Advertisement[] = [];
    for (const ad of candidatePool) {
      const weight = Math.max(1, Math.min(10, Math.round(ad.displayFrequency || 1)));
      for (let i = 0; i < weight; i += 1) {
        weightedList.push(ad);
      }
    }
    return weightedList[Math.abs(rotationCursor) % weightedList.length];
  }

  return candidatePool[Math.abs(rotationCursor) % candidatePool.length];
}

