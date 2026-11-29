import React, { useEffect, useState } from 'react';
import { Film } from 'lucide-react';

interface PosterArtworkProps {
  src?: string;
  title: string;
  subtitle?: string;
  category?: string;
  aspect?: 'poster' | 'backdrop';
  className?: string;
}

const PALETTES = [
  'from-[#240a0d] via-[#151515] to-[#080808]',
  'from-[#111927] via-[#151515] to-[#080808]',
  'from-[#22170a] via-[#151515] to-[#080808]',
  'from-[#13201b] via-[#151515] to-[#080808]',
];

export function PosterArtwork({
  src,
  title,
  subtitle,
  category,
  aspect = 'poster',
  className = '',
}: PosterArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const hash = title.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const gradient = PALETTES[hash % PALETTES.length];

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full bg-gradient-to-br ${gradient} flex flex-col justify-between p-4 select-none relative overflow-hidden ${className}`}
      role="img"
      aria-label={title}
    >
      <div className="flex items-center justify-between text-[11px] text-[#A8A8A8] tracking-wide">
        <span className="truncate">{category || 'LIONCINEMA'}</span>
        <Film className="w-3.5 h-3.5 text-[#E50914] shrink-0" />
      </div>
      <div className={aspect === 'backdrop' ? 'max-w-md space-y-1.5' : 'space-y-1.5'}>
        <div className="w-6 h-0.5 bg-[#E50914]" />
        <p className="font-display font-bold text-white leading-tight line-clamp-3 text-base sm:text-lg">
          {title}
        </p>
        {subtitle && (
          <p className="text-xs text-[#A8A8A8] truncate">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
