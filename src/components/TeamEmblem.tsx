import { useState } from 'react';

interface TeamEmblemProps {
  tag: string;
  name: string;
  color: string;
  logoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'dark' | 'light';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-4 h-4 text-[7px]',
  sm: 'w-6 h-6 text-[9px]',
  md: 'w-8 h-8 text-[11px]',
  lg: 'w-12 h-12 text-sm',
  xl: 'w-16 h-16 text-lg',
};

export function TeamEmblem({
  tag,
  name,
  color,
  logoUrl,
  size = 'sm',
  variant = 'dark',
  className = '',
}: TeamEmblemProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = SIZE_MAP[size];
  const shortText = (tag || name || 'XR').slice(0, 3).toUpperCase();

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden flex items-center justify-center ${
          variant === 'dark' ? 'rounded bg-[#071238]' : 'bg-transparent'
        } ${sizeClass} ${className}`}
      >
        <img
          src={logoUrl}
          alt={`${name} emblem`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  // Transparent-background esports shield crest for white broadcast surfaces
  if (variant === 'light') {
    return (
      <div
        aria-label={`${name} emblem`}
        className={`relative shrink-0 flex items-center justify-center font-condensed font-extrabold tracking-tight select-none ${sizeClass} ${className}`}
      >
        <svg
          viewBox="0 0 36 36"
          className="w-full h-full"
          aria-hidden="true"
        >
          <polygon
            points="18,2 33,8 29,28 18,34 7,28 3,8"
            fill={color}
            stroke="#0b1526"
            strokeWidth="2"
          />
          <polygon
            points="18,5 30,10 27,26 18,31 9,26 6,10"
            fill="#0b1526"
            fillOpacity="0.18"
          />
          <text
            x="18"
            y="22.5"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="11.5"
            fontWeight="800"
            fontFamily="Barlow Condensed, sans-serif"
            letterSpacing="0.02em"
          >
            {shortText}
          </text>
        </svg>
      </div>
    );
  }

  return (
    <div
      aria-label={`${name} emblem`}
      className={`relative shrink-0 rounded flex items-center justify-center font-condensed font-extrabold tracking-tight select-none overflow-hidden ${sizeClass} ${className}`}
      style={{
        backgroundColor: '#0a194d',
        border: `1.5px solid ${color}`,
        color: '#ffffff',
      }}
    >
      <svg
        viewBox="0 0 32 32"
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        aria-hidden="true"
      >
        <polygon points="16,2 30,9 26,28 16,31 6,28 2,9" fill={color} />
      </svg>
      <span className="relative z-10 leading-none">{shortText}</span>
    </div>
  );
}
