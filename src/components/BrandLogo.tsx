import React from 'react';

export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16 12L32 5L48 12L54 27L45 39L48 53L32 59L16 53L19 39L10 27L16 12Z"
        fill="#151515"
        stroke="#E50914"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M26 22L42 32L26 42V22Z" fill="#E50914" />
    </svg>
  );
}
