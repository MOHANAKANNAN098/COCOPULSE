export function WorkspaceBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 no-print"
      aria-hidden="true"
    >
      {/* Base Atmospheric Gradient Field */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#EEF5F0] via-[#F4F8F5] to-[#E6F1E9] dark:from-[#06110C] dark:via-[#091811] dark:to-[#0C2117]" />

      {/* Volumetric Botanical Light Blooms */}
      <div
        className="absolute -top-40 right-[-8%] w-[640px] h-[640px] rounded-full opacity-55 dark:opacity-35"
        style={{
          background:
            'radial-gradient(circle, rgba(132, 204, 22, 0.24) 0%, rgba(46, 125, 50, 0.12) 42%, rgba(20, 61, 43, 0) 72%)',
        }}
      />
      <div
        className="absolute bottom-[-18%] left-[12%] w-[580px] h-[580px] rounded-full opacity-50 dark:opacity-30"
        style={{
          background:
            'radial-gradient(circle, rgba(36, 99, 77, 0.22) 0%, rgba(20, 61, 43, 0.08) 48%, rgba(11, 38, 27, 0) 74%)',
        }}
      />
      <div
        className="absolute top-[36%] left-[44%] w-[460px] h-[460px] rounded-full opacity-30 dark:opacity-20"
        style={{
          background:
            'radial-gradient(circle, rgba(190, 242, 100, 0.16) 0%, rgba(46, 125, 50, 0) 70%)',
        }}
      />

      {/* Precision Plantation Topographic Contour Lines & Architectural Micro-Grid */}
      <svg
        className="absolute inset-0 w-full h-full opacity-[0.42] dark:opacity-[0.22]"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1440 900"
      >
        <defs>
          <pattern id="coco-dot-grid" width="36" height="36" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" className="fill-[#1B4D3E]/18 dark:fill-[#84CC16]/22" />
          </pattern>
          <linearGradient id="coco-topo-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1B4D3E" stopOpacity="0.22" />
            <stop offset="50%" stopColor="#2E7D32" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#65A30D" stopOpacity="0.24" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#coco-dot-grid)" />

        {/* Flowing Grove Elevation Contours */}
        <g fill="none" stroke="url(#coco-topo-stroke)" strokeWidth="1.25">
          <path d="M-80 180 C 210 90, 420 260, 740 165 C 1020 82, 1240 215, 1520 110" />
          <path d="M-80 245 C 240 155, 450 325, 760 225 C 1050 132, 1255 270, 1520 175" />
          <path d="M-80 315 C 265 225, 480 390, 785 288 C 1080 190, 1270 330, 1520 242" />
          <path d="M-60 660 C 280 570, 520 740, 860 620 C 1110 532, 1280 660, 1520 565" />
          <path d="M-60 735 C 310 645, 560 805, 895 690 C 1140 605, 1300 725, 1520 635" />
          <path d="M-60 815 C 335 725, 595 875, 925 765 C 1170 682, 1320 795, 1520 708" />
        </g>

        {/* Subtle Botanical Palm Frond Corner Silhouettes */}
        <g className="fill-[#143D2B]/[0.045] dark:fill-[#84CC16]/[0.045]">
          <path d="M1440 0 C 1345 45, 1275 110, 1220 205 C 1300 150, 1375 105, 1440 75 Z" />
          <path d="M1440 28 C 1330 98, 1250 182, 1185 292 C 1275 220, 1365 158, 1440 122 Z" />
          <path d="M1440 72 C 1340 155, 1265 255, 1218 368 C 1298 282, 1378 215, 1440 175 Z" />
          <path d="M0 900 C 105 845, 195 775, 265 675 C 175 735, 88 785, 0 820 Z" />
          <path d="M0 860 C 120 785, 222 695, 295 582 C 195 660, 95 725, 0 765 Z" />
        </g>
      </svg>
    </div>
  );
}
