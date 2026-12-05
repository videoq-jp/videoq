import type { ReactNode, Ref } from 'react';
import { APP_HEADER_CONTAINER_CLASS } from './layoutTokens';

/** Shared masthead structure; callers supply data and interactive controls. */
export function AppHeaderView({ headerRef, browse = false, brand, navigation, language, session, menuButton, children }: {
  headerRef?: Ref<HTMLElement>; browse?: boolean; brand: ReactNode; navigation: ReactNode;
  language: ReactNode; session: ReactNode; menuButton: ReactNode; children?: ReactNode;
}) {
  return <header ref={headerRef} className={`site-header w-full${browse ? ' site-header-browse' : ''}`}>
    <div className={`mx-auto w-full ${APP_HEADER_CONTAINER_CLASS}`}>
      <div className="site-header-content">
        {brand}
        <div className="site-header-nav">
          {navigation}{language}{session}{menuButton}
        </div>
      </div>
    </div>
    {children}
  </header>;
}
