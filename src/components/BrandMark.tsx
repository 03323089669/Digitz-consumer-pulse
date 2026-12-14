import { BRAND } from "@/lib/brand";

/** Agency logo: the uploaded file if configured, otherwise a monogram. */
export function BrandMark({ size = 34, className = "" }: { size?: number; className?: string }) {
  if (BRAND.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={BRAND.logo} alt={BRAND.agency} width={size} height={size} className={`object-contain ${className}`} style={{ height: size, width: "auto" }} />;
  }
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} role="img" aria-label={BRAND.agency}>
      <rect width="40" height="40" rx="10" fill="#0f766e" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" fill="none" stroke="#5eead4" strokeOpacity="0.45" />
      <text x="20" y="27.5" textAnchor="middle" fontFamily="var(--font-plex), 'IBM Plex Sans', sans-serif" fontWeight="700" fontSize="21" fill="#ffffff">
        {BRAND.agency.trim().charAt(0).toUpperCase()}
      </text>
      <circle cx="30.5" cy="11" r="3" fill="#5eead4" />
    </svg>
  );
}
