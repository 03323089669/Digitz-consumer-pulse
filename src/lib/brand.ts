/**
 * Agency branding shown in the header, page titles and PDF report.
 * Override without code changes via environment variables (rebuild after changing):
 *   NEXT_PUBLIC_AGENCY_NAME=Digitz
 *   NEXT_PUBLIC_AGENCY_LOGO=/brand/logo.png   (file in public/brand/; replaces the monogram)
 */
export const BRAND = {
  agency: process.env.NEXT_PUBLIC_AGENCY_NAME || "Digitz",
  product: "Consumer Pulse",
  tagline: "Pakistan · Video Intelligence",
  logo: process.env.NEXT_PUBLIC_AGENCY_LOGO || "",
};
