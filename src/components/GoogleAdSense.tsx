import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { AdPlacement, AdSenseFormat } from '../types/lioncinema';
import {
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  loadAdSenseScript,
  parseAdDimensions,
} from '../lib/adsense';

export interface GoogleAdSenseProps {
  publisherId?: string;
  slotId?: string;
  format?: AdSenseFormat;
  responsive?: boolean;
  placement: AdPlacement;
  dimensions?: string;
  title?: string;
  className?: string;
}

type LoadStatus = 'loading' | 'ready' | 'error';

function getPlacementMinHeight(placement: AdPlacement, responsive: boolean, dimensions?: string): string {
  if (!responsive) {
    const parsed = parseAdDimensions(dimensions);
    if (parsed.height) return `${parsed.height}px`;
  }
  switch (placement) {
    case 'sidebar':
      return '250px';
    case 'mobile_banner':
      return '60px';
    case 'header_banner':
    case 'below_navigation':
    case 'footer':
      return '90px';
    default:
      return '100px';
  }
}

export function GoogleAdSense({
  publisherId,
  slotId,
  format = 'auto',
  responsive = true,
  placement,
  dimensions,
  title,
  className = '',
}: GoogleAdSenseProps) {
  const cleanPublisherId = publisherId?.trim() || '';
  const cleanSlotId = slotId?.trim() || '';

  const hasValidPublisher = isValidAdSensePublisherId(cleanPublisherId);
  const hasValidSlot = isValidAdSenseSlotId(cleanSlotId);
  const configValid = hasValidPublisher && hasValidSlot;

  const [status, setStatus] = useState<LoadStatus>(configValid ? 'loading' : 'error');
  const [errorMessage, setErrorMessage] = useState<string | null>(
    configValid
      ? null
      : !hasValidPublisher
      ? 'Google AdSense Publisher ID is missing or invalid. Configure it in Admin Dashboard → Advertisements.'
      : 'Google AdSense Ad Unit Slot ID is missing or invalid. Configure it in Admin Dashboard → Advertisements.'
  );

  const pushedSlotKeyRef = useRef<string | null>(null);
  const insRef = useRef<HTMLModElement | null>(null);

  const slotInstanceKey = `${cleanPublisherId}:${cleanSlotId}:${format}:${String(responsive)}:${placement}`;

  useEffect(() => {
    let active = true;

    if (!configValid) {
      setStatus('error');
      setErrorMessage(
        !hasValidPublisher
          ? 'Google AdSense Publisher ID is missing or invalid. Configure it in Admin Dashboard → Advertisements.'
          : 'Google AdSense Ad Unit Slot ID is missing or invalid. Configure it in Admin Dashboard → Advertisements.'
      );
      return () => {
        active = false;
      };
    }

    setStatus('loading');
    setErrorMessage(null);

    loadAdSenseScript(cleanPublisherId)
      .then(() => {
        if (!active) return;
        setStatus('ready');
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to initialize Google AdSense unit.'
        );
      });

    return () => {
      active = false;
    };
  }, [cleanPublisherId, configValid, hasValidPublisher, slotInstanceKey]);

  useEffect(() => {
    if (status !== 'ready' || !configValid) return;
    if (!insRef.current) return;
    if (pushedSlotKeyRef.current === slotInstanceKey) return;
    if (insRef.current.dataset.adsbygoogleStatus) return;

    try {
      pushedSlotKeyRef.current = slotInstanceKey;
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to initialize AdSense slot.'
      );
    }
  }, [status, configValid, slotInstanceKey]);

  const parsedDims = parseAdDimensions(dimensions);
  const minHeight = getPlacementMinHeight(placement, responsive, dimensions);

  const insStyle: React.CSSProperties = responsive
    ? { display: 'block', width: '100%', minHeight }
    : {
        display: 'inline-block',
        width: parsedDims.width ? `${parsedDims.width}px` : '100%',
        height: parsedDims.height ? `${parsedDims.height}px` : minHeight,
        maxWidth: '100%',
      };

  return (
    <div
      className={`w-full overflow-hidden rounded-lg border border-white/10 bg-[#151515] ${className}`}
      aria-label={title ? `Advertisement: ${title}` : 'Google AdSense Advertisement'}
    >
      <div className="flex items-center justify-between px-3 py-1 border-b border-white/5 text-[11px] text-[#A8A8A8]">
        <span>Advertisement · Google AdSense</span>
        <span>{responsive ? 'Responsive' : dimensions || format}</span>
      </div>

      {status === 'error' ? (
        <div
          className="px-4 py-4 flex items-center justify-center gap-2 text-xs text-[#A8A8A8]"
          style={{ minHeight }}
        >
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-center">{errorMessage || 'Ad unit currently unavailable.'}</span>
        </div>
      ) : (
        <div className="relative w-full flex items-center justify-center p-2" style={{ minHeight }}>
          {status === 'loading' && (
            <div
              className="absolute inset-2 rounded bg-[#1C1C1C] animate-pulse flex items-center justify-center gap-2 text-xs text-[#A8A8A8]"
              aria-live="polite"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading sponsored placement...</span>
            </div>
          )}

          {status === 'ready' && (
            <ins
              ref={insRef}
              key={slotInstanceKey}
              className="adsbygoogle"
              style={insStyle}
              data-ad-client={cleanPublisherId}
              data-ad-slot={cleanSlotId}
              data-ad-format={format}
              data-full-width-responsive={responsive ? 'true' : 'false'}
            />
          )}
        </div>
      )}
    </div>
  );
}
