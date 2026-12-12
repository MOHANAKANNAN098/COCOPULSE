interface LogoProps {
  compact?: boolean;
  inverted?: boolean;
}

export function CocoCountLogo({ compact = false, inverted = false }: LogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_4px_10px_rgba(132,204,22,0.22)]"
      >
        <defs>
          <linearGradient id="cocoLogoBg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={inverted ? '#1E543C' : '#194A35'} />
            <stop offset="100%" stopColor={inverted ? '#0D2B1E' : '#0C281C'} />
          </linearGradient>
          <linearGradient id="cocoLogoLeaf" x1="9" y1="6" x2="27" y2="12" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#BEF264" />
            <stop offset="100%" stopColor="#65A30D" />
          </linearGradient>
        </defs>
        <rect
          width="36"
          height="36"
          rx="11"
          fill="url(#cocoLogoBg)"
          stroke={inverted ? 'rgba(190,242,100,0.32)' : 'rgba(132,204,22,0.28)'}
          strokeWidth="1"
        />
        {/* Outer coconut shell contour */}
        <circle cx="18" cy="19.8" r="9.2" fill="#2E7D32" />
        <circle cx="18" cy="19.8" r="6.7" fill="#FFFFFF" />
        <circle cx="18" cy="19.8" r="4.1" fill="#0D2B1E" />
        {/* Palm crown accent + optical center reticle */}
        <path
          d="M18 5.8C21.5 5.8 24.5 7.5 26.2 10C23.5 10.4 20.6 9.9 18 8.5C15.4 9.9 12.5 10.4 9.8 10C11.5 7.5 14.5 5.8 18 5.8Z"
          fill="url(#cocoLogoLeaf)"
        />
        <circle cx="18" cy="19.8" r="1.7" fill="#BEF264" />
      </svg>
      {!compact && (
        <span
          className={`font-display text-lg font-extrabold tracking-tight ${
            inverted ? 'text-white' : 'text-[#0F2C1F] dark:text-[#ECF2EE]'
          }`}
        >
          COCO<span className={inverted ? 'text-[#BEF264]' : 'text-[#2E7D32] dark:text-[#84CC16]'}>PULSE</span>
        </span>
      )}
    </div>
  );
}
