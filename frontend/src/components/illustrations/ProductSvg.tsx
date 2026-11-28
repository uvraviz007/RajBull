import type { VpsCategory } from "@/types/vps";

/**
 * Original SVG illustration for Linux VPS and Windows VPS category cards.
 */
export function ProductSvg({ category }: { category: VpsCategory }) {
  const isLinux = category === "linux";

  return (
    <svg
      viewBox="0 0 320 140"
      role="img"
      aria-label={isLinux ? "Linux VPS terminal and container stack illustration" : "Windows VPS desktop and enterprise application illustration"}
      className="h-32 w-full rounded-[var(--radius-lg)]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect
        width="320"
        height="140"
        rx="12"
        fill={isLinux ? "#1D356D" : "#52366F"}
      />
      <rect
        x="18"
        y="18"
        width="284"
        height="104"
        rx="8"
        fill="#0F172A"
        fillOpacity="0.45"
        stroke="#FFFFFF"
        strokeOpacity="0.18"
      />
      {isLinux ? (
        <>
          <circle cx="34" cy="34" r="4" fill="#C23E73" />
          <circle cx="48" cy="34" r="4" fill="#86396E" />
          <circle cx="62" cy="34" r="4" fill="#CBD5E1" fillOpacity="0.6" />
          <rect x="34" y="54" width="120" height="8" rx="4" fill="#C23E73" />
          <rect x="34" y="72" width="210" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.75" />
          <rect x="34" y="88" width="165" height="7" rx="3.5" fill="#CBD5E1" fillOpacity="0.45" />
          <rect x="234" y="48" width="52" height="52" rx="10" fill="#1D356D" stroke="#C23E73" strokeWidth="1.5" />
          <path d="M250 66L258 74L250 82" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="262" y1="82" x2="272" y2="82" stroke="#C23E73" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <rect x="34" y="34" width="142" height="72" rx="6" fill="#FFFFFF" fillOpacity="0.08" stroke="#FFFFFF" strokeOpacity="0.2" />
          <rect x="44" y="44" width="24" height="22" rx="3" fill="#C23E73" />
          <rect x="72" y="44" width="24" height="22" rx="3" fill="#86396E" />
          <rect x="44" y="70" width="24" height="22" rx="3" fill="#52366F" stroke="#FFFFFF" strokeOpacity="0.4" />
          <rect x="72" y="70" width="24" height="22" rx="3" fill="#1D356D" stroke="#FFFFFF" strokeOpacity="0.4" />
          <rect x="110" y="48" width="52" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.85" />
          <rect x="110" y="64" width="44" height="6" rx="3" fill="#CBD5E1" fillOpacity="0.55" />
          <rect x="110" y="78" width="48" height="6" rx="3" fill="#CBD5E1" fillOpacity="0.4" />
          <rect x="192" y="38" width="94" height="64" rx="8" fill="#86396E" fillOpacity="0.45" stroke="#FFFFFF" strokeOpacity="0.22" />
          <rect x="206" y="54" width="66" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.9" />
          <rect x="206" y="70" width="48" height="7" rx="3.5" fill="#FDE68A" fillOpacity="0.8" />
        </>
      )}
    </svg>
  );
}
