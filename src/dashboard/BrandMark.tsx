export function EtzanLeafMark({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left tilted sage leaf */}
      <path
        d="M23.5 39C14.8 36.2 8.5 29.3 8 19.6C16.2 19.2 22.8 24.4 24.5 33.4"
        fill="#66B274"
      />
      <path
        d="M11.6 22.8C16.2 25.8 20.1 30.2 23.2 37.6"
        stroke="#124837"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.55"
      />
      {/* Right upright bright botanical leaf */}
      <path
        d="M24 39.5C22.2 27.6 26.8 14.8 38.2 9.5C40.4 20.8 35.6 33.4 24 39.5Z"
        fill="#A4D78C"
      />
      <path
        d="M34.6 14.4C30.2 20.2 26.7 28.4 24.4 38.4"
        stroke="#16533E"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  )
}

export function SidebarHorizonArt() {
  return (
    <svg
      viewBox="0 0 260 150"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="pointer-events-none select-none w-full h-36 opacity-80"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="etzanSunGlow" cx="50%" cy="62%" r="48%">
          <stop offset="0%" stopColor="#F5D99D" stopOpacity="0.55" />
          <stop offset="48%" stopColor="#D6A969" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0E3A2C" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="260" height="150" fill="url(#etzanSunGlow)" />
      <circle cx="132" cy="86" r="14" fill="#FBE8BE" opacity="0.45" />
      <path
        d="M0 112C34 94 74 90 112 103C152 116 198 86 260 100V150H0V112Z"
        fill="#164A39"
        opacity="0.65"
      />
      <path
        d="M0 124C52 110 92 126 148 112C196 100 228 114 260 122V150H0V124Z"
        fill="#0D3125"
        opacity="0.88"
      />
    </svg>
  )
}
