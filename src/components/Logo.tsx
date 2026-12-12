interface LogoProps {
  compact?: boolean;
  inverted?: boolean;
}

export function CocoCountLogo({ compact = false, inverted = false }: LogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="36"
          height="36"
          rx="10"
          fill={inverted ? '#1B4D3E' : '#143D2B'}
        />
        {/* Outer coconut shell contour */}
        <circle cx="18" cy="19.5" r="9.5" fill="#2E7D32" />
        <circle cx="18" cy="19.5" r="7" fill="#FFFFFF" />
        <circle cx="18" cy="19.5" r="4.3" fill="#143D2B" />
        {/* Palm leaf accent + smart vision crosshair tick */}
        <path
          d="M18 6C21.5 6 24.5 7.7 26.2 10.2C23.5 10.6 20.6 10.1 18 8.7C15.4 10.1 12.5 10.6 9.8 10.2C11.5 7.7 14.5 6 18 6Z"
          fill="#84CC16"
        />
        <circle cx="18" cy="19.5" r="1.6" fill="#84CC16" />
      </svg>
      {!compact && (
        <span
          className={`font-display text-lg font-extrabold tracking-tight ${
            inverted ? 'text-white' : 'text-[#143D2B] dark:text-[#ECF2EE]'
          }`}
        >
          COCO<span className="text-[#2E7D32] dark:text-[#84CC16]">PULSE</span>
        </span>
      )}
    </div>
  );
}
