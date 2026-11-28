/**
 * Original SVG infrastructure illustration for the RAJBULL VPS hero section.
 * Uses only the RAJBULL VPS brand palette and contains no external image references.
 */
export function ServerHeroSvg() {
  return (
    <svg
      viewBox="0 0 520 400"
      role="img"
      aria-label="Illustration of virtual private server nodes connected in a cloud infrastructure stack"
      className="h-auto w-full max-w-lg drop-shadow-2xl"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="heroCardGrad" x1="0" y1="0" x2="520" y2="400" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D356D" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#52366F" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#86396E" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id="accentPill" x1="0" y1="0" x2="180" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#86396E" />
          <stop offset="100%" stopColor="#C23E73" />
        </linearGradient>
      </defs>

      {/* Outer subtle frame */}
      <rect x="20" y="24" width="480" height="352" rx="24" fill="url(#heroCardGrad)" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1.5" />

      {/* Top topology bar */}
      <circle cx="54" cy="54" r="6" fill="#C23E73" />
      <circle cx="76" cy="54" r="6" fill="#86396E" />
      <circle cx="98" cy="54" r="6" fill="#CBD5E1" fillOpacity="0.6" />
      <rect x="350" y="44" width="122" height="20" rx="10" fill="url(#accentPill)" />
      <rect x="366" y="51" width="90" height="6" rx="3" fill="#FFFFFF" fillOpacity="0.9" />

      {/* Server Rack Module 1 */}
      <rect x="48" y="88" width="424" height="68" rx="14" fill="#0F172A" fillOpacity="0.55" stroke="#FFFFFF" strokeOpacity="0.16" />
      <rect x="68" y="106" width="32" height="32" rx="8" fill="#1D356D" stroke="#C23E73" strokeWidth="1.5" />
      <circle cx="84" cy="122" r="5" fill="#C23E73" />
      <rect x="116" y="108" width="150" height="10" rx="5" fill="#FFFFFF" fillOpacity="0.9" />
      <rect x="116" y="126" width="210" height="7" rx="3.5" fill="#CBD5E1" fillOpacity="0.5" />
      <rect x="394" y="113" width="58" height="18" rx="9" fill="#52366F" stroke="#FFFFFF" strokeOpacity="0.25" />
      <circle cx="406" cy="122" r="3.5" fill="#4ADE80" />

      {/* Server Rack Module 2 */}
      <rect x="48" y="170" width="424" height="68" rx="14" fill="#0F172A" fillOpacity="0.55" stroke="#FFFFFF" strokeOpacity="0.16" />
      <rect x="68" y="188" width="32" height="32" rx="8" fill="#52366F" stroke="#FFFFFF" strokeOpacity="0.3" />
      <circle cx="84" cy="204" r="5" fill="#FFFFFF" fillOpacity="0.85" />
      <rect x="116" y="190" width="180" height="10" rx="5" fill="#FFFFFF" fillOpacity="0.9" />
      <rect x="116" y="208" width="235" height="7" rx="3.5" fill="#CBD5E1" fillOpacity="0.5" />
      <rect x="394" y="195" width="58" height="18" rx="9" fill="#86396E" stroke="#FFFFFF" strokeOpacity="0.25" />
      <circle cx="406" cy="204" r="3.5" fill="#4ADE80" />

      {/* Resource Allocation Visual Bars */}
      <rect x="48" y="256" width="202" height="92" rx="14" fill="#0F172A" fillOpacity="0.45" stroke="#FFFFFF" strokeOpacity="0.14" />
      <rect x="68" y="276" width="84" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.8" />
      <rect x="68" y="298" width="162" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.15" />
      <rect x="68" y="298" width="118" height="8" rx="4" fill="#C23E73" />
      <rect x="68" y="318" width="162" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.15" />
      <rect x="68" y="318" width="92" height="8" rx="4" fill="#86396E" />

      <rect x="270" y="256" width="202" height="92" rx="14" fill="#0F172A" fillOpacity="0.45" stroke="#FFFFFF" strokeOpacity="0.14" />
      <rect x="290" y="276" width="96" height="8" rx="4" fill="#FFFFFF" fillOpacity="0.8" />
      <rect x="290" y="314" width="20" height="18" rx="4" fill="#1D356D" stroke="#FFFFFF" strokeOpacity="0.3" />
      <rect x="320" y="302" width="20" height="30" rx="4" fill="#52366F" />
      <rect x="350" y="294" width="20" height="38" rx="4" fill="#86396E" />
      <rect x="380" y="286" width="20" height="46" rx="4" fill="#C23E73" />
      <rect x="410" y="298" width="20" height="34" rx="4" fill="#FFFFFF" fillOpacity="0.75" />
    </svg>
  );
}
