/** The public digital.go.jp masthead uses thinner icons than the registry button. */
export function SiteMenuIcon({ open = false }: { open?: boolean }) {
  return (
    <span className="site-header-toggle-icon" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d={open
          ? 'm18.029 5.07-5.87 5.87-5.797-5.8-1.06 1.06 5.797 5.8-5.798 5.798 1.06 1.06 5.799-5.797 5.869 5.869 1.06-1.061L13.22 12l5.87-5.869-1.061-1.06Z'
          : 'M3 6v1h18V6Zm0 5v1h18v-1Zm0 5v1h18v-1Z'} />
      </svg>
    </span>
  );
}

export function SiteLanguageArrowIcon({ className }: { className?: string }) {
  return (
    <svg data-slot="language-selector-arrow-icon" className={className} aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
      <path d="M5 8.67L5.67 8L12 14.33L18.33 8L19 8.67L12 15.67L5 8.67Z" />
    </svg>
  );
}
