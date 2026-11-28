import { cn } from "@/lib/utils";

/**
 * Claudette's logo: a woman's profile silhouette. Same artwork as src/app/icon.svg (the favicon);
 * keep the two in sync. Uses currentColor so it follows the light/dark theme.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true" className={cn("shrink-0", className)}>
      <circle cx="15" cy="21" r="6.5" />
      <path d="M25 49C25 45 24.5 42 23 39.5C17 37 13.5 31 14 24.5C14.8 14 22 8 30.5 8C37.5 8 42 12 42.8 17.5C43.1 20 42.7 21.6 43.2 23C44.2 25.8 47 28.4 48.2 30.2C48.7 31 48 31.8 45.6 32.2C46.3 33.4 46.7 34.4 46.1 35.1C45.4 35.5 45 35.8 45.5 36.3C46.2 37 46 38.1 44.9 38.7C44.1 39.2 44 40 44.4 40.8C44.9 42.6 43.3 44.2 40.5 44.3C38 44.4 36.4 45.4 36.3 47.6C36.2 50.5 37.4 53.5 43 56.5C49 59.5 52.5 61.5 53.5 64L9 64C10 58.5 14.5 54.5 21.5 53C24 52.4 25 51.2 25 49Z" />
    </svg>
  );
}
