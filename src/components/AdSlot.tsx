import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { AdPlacement, AdSelectionStrategy, Advertisement } from '../types/lioncinema';
import {
  isAdSenseCampaign,
  isSafeDestinationUrl,
  resolveAdSource,
  sanitizeHtmlCreative,
  selectAdForPlacement,
} from '../lib/adsense';
import { recordAdEvent } from '../lib/firestoreService';
import { GoogleAdSense } from './GoogleAdSense';

interface AdSlotProps {
  placement: AdPlacement;
  ads: Advertisement[];
  adsEnabled: boolean;
  adsenseEnabled?: boolean;
  defaultAdsensePublisherId?: string;
  adConsentGranted: boolean;
  strategy?: AdSelectionStrategy;
  className?: string;
}

// Per-placement round-robin cursor so multiple active campaigns rotate fairly across views
const placementRotationCursor = new Map<AdPlacement, number>();

function nextRotationIndex(placement: AdPlacement): number {
  const current = placementRotationCursor.get(placement) ?? 0;
  placementRotationCursor.set(placement, current + 1);
  return current;
}

export function AdSlot({
  placement,
  ads,
  adsEnabled,
  adsenseEnabled = true,
  defaultAdsensePublisherId,
  adConsentGranted,
  strategy = 'rotate',
  className = '',
}: AdSlotProps) {
  const impressionSentRef = useRef<string | null>(null);
  const [rotationCursor] = useState<number>(() => nextRotationIndex(placement));
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const matchingAd = useMemo(
    () =>
      selectAdForPlacement(ads, {
        placement,
        isMobile,
        adsenseEnabled,
        defaultAdsensePublisherId,
        strategy,
        rotationCursor,
        requireValidAdSenseConfig: true,
      }),
    [ads, placement, isMobile, adsenseEnabled, defaultAdsensePublisherId, strategy, rotationCursor]
  );

  const isAdSense = matchingAd ? isAdSenseCampaign(matchingAd) : false;

  // Record impressions ONLY for direct advertiser campaigns.
  // Google AdSense handles its own impression and click measurement.
  useEffect(() => {
    if (!adsEnabled || !adConsentGranted || !matchingAd || isAdSense) return;
    if (impressionSentRef.current === matchingAd.id) return;
    impressionSentRef.current = matchingAd.id;
    recordAdEvent({
      adId: matchingAd.id,
      eventType: 'impression',
      placement,
    }).catch(() => {});
  }, [adsEnabled, adConsentGranted, matchingAd, isAdSense, placement]);

  if (!adsEnabled || !adConsentGranted || !matchingAd) {
    return null;
  }

  const effectiveSource = resolveAdSource(matchingAd);

  // Render Google AdSense unit when configured with valid Publisher ID & Slot ID
  if (effectiveSource === 'adsense') {
    const effectivePublisherId =
      matchingAd.adsensePublisherId?.trim() || defaultAdsensePublisherId?.trim() || '';

    return (
      <GoogleAdSense
        publisherId={effectivePublisherId}
        slotId={matchingAd.adsenseSlotId}
        format={matchingAd.adsenseFormat || 'auto'}
        responsive={matchingAd.responsive ?? true}
        placement={placement}
        dimensions={matchingAd.dimensions}
        title={matchingAd.title}
        className={className}
      />
    );
  }

  // Record clicks ONLY for direct advertiser campaigns
  const handleDirectClick = () => {
    if (isAdSense) return;
    recordAdEvent({
      adId: matchingAd.id,
      eventType: 'click',
      placement,
    }).catch(() => {});
  };

  if (
    (matchingAd.format === 'html5_creative' ||
      matchingAd.format === 'ad_tag' ||
      matchingAd.format === 'ad_manager') &&
    matchingAd.htmlContent
  ) {
    const safeMarkup = sanitizeHtmlCreative(matchingAd.htmlContent);
    if (!safeMarkup.trim()) {
      return null;
    }
    return (
      <div className={`w-full overflow-hidden rounded-lg border border-white/10 bg-[#151515] ${className}`}>
        <div className="flex items-center justify-between px-3 py-1 border-b border-white/5 text-[11px] text-[#A8A8A8]">
          <span>Sponsored · {matchingAd.advertiserName}</span>
          <span>{matchingAd.dimensions || 'Responsive'}</span>
        </div>
        <iframe
          title={matchingAd.title}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<!doctype html><html><body style="margin:0;background:#151515;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:80px;">${safeMarkup}</body></html>`}
          className="w-full h-24 border-0"
        />
      </div>
    );
  }

  const targetHref = isSafeDestinationUrl(matchingAd.destinationUrl)
    ? matchingAd.destinationUrl!.trim()
    : '#/legal/licensing';
  const isInternalHash = targetHref.startsWith('#') || targetHref.startsWith('/');

  return (
    <a
      href={targetHref}
      target={isInternalHash ? undefined : '_blank'}
      rel={isInternalHash ? undefined : 'noopener noreferrer sponsored'}
      onClick={handleDirectClick}
      className={`group block w-full rounded-lg border border-white/10 bg-[#151515] hover:border-white/25 transition-colors overflow-hidden ${className}`}
    >
      {matchingAd.imageUrl && isSafeDestinationUrl(matchingAd.imageUrl) ? (
        <div className="relative">
          <img
            src={matchingAd.imageUrl.trim()}
            alt={matchingAd.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-28 object-cover"
          />
          <span className="absolute top-2 right-2 text-[11px] bg-black/75 text-[#A8A8A8] px-2 py-0.5 rounded">
            Sponsored · {matchingAd.advertiserName}
          </span>
        </div>
      ) : (
        <div className="px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#A8A8A8]">
              Sponsored · {matchingAd.advertiserName}
            </p>
            <p className="text-sm font-medium text-white truncate group-hover:text-[#E50914] transition-colors">
              {matchingAd.title}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#1C1C1C] border border-white/10 px-3 py-1.5 rounded-md whitespace-nowrap shrink-0">
            Learn More <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </div>
      )}
    </a>
  );
}

