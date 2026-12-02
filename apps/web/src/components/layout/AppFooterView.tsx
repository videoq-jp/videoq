import type { ReactNode } from 'react';
import { BrandLogo } from './BrandLogo';
import { APP_CONTAINER_CLASS } from './layoutTokens';

export function AppFooterView({ tagline, links, year = new Date().getFullYear() }: {
  tagline: string; links: ReactNode; year?: number;
}) {
  return (
    <footer className="site-footer mt-auto w-full">
      <div className={`mx-auto w-full pt-12 ${APP_CONTAINER_CLASS}`}>
        <div className="site-footer-content">
          <div className="site-footer-brand">
            <p className="text-std-18B-160 text-solid-gray-800"><BrandLogo /></p>
            <p className="mt-2 text-std-17N-170 text-solid-gray-700">
              {tagline}
            </p>
          </div>
          <nav><ul className="site-footer-nav">{links}</ul></nav>
          {/* The prerendered year can predate the visit. */}
          <p className="site-footer-copyright" suppressHydrationWarning>
            © {year} VideoQ
          </p>
        </div>
      </div>
    </footer>
  );
}
