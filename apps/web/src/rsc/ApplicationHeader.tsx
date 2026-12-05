'use client';
import { cloneElement, createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { rememberLocale } from './ApplicationLink';

type Kind = 'menu' | 'language';
type HeaderState = {
  open: Record<Kind, boolean>; ids: Record<Kind, string>; toggle: (kind: Kind) => void; close: (kind: Kind) => void;
  registerButton: (kind: Kind, button: HTMLButtonElement | null) => void; registerLanguageRoot: (element: HTMLDivElement | null) => void;
  switchLocale: (code: 'ja' | 'en') => void;
};
const HeaderContext = createContext<HeaderState | null>(null);
function useHeader() { const header = useContext(HeaderContext); if (!header) throw new Error('Missing header controls'); return header; }

/** Controls Server-rendered masthead elements without shipping its UI/style factories. */
export function ApplicationHeader({ localeHrefs, children, browse = false }: { browse?: boolean; localeHrefs: Record<'ja' | 'en', string>; children: ReactNode }) {
  const location = useLocation(), navigate = useNavigate();
  const [open, setOpen] = useState({ menu: false, language: false });
  const menuLocation = location.pathname + (browse ? location.search : '');
  const [pathname, setPathname] = useState(menuLocation);
  if (pathname !== menuLocation) { setPathname(menuLocation); setOpen({ menu: false, language: false }); }
  const languageId = useId(), menuId = useId();
  const root = useRef<HTMLDivElement>(null), languageRoot = useRef<HTMLDivElement>(null);
  const buttons = useRef<Partial<Record<Kind, HTMLButtonElement | null>>>({});
  useEffect(() => {
    if (!open.language && !open.menu) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen({ menu: false, language: false });
      buttons.current[open.menu ? 'menu' : 'language']?.focus();
    };
    const pointer = (event: MouseEvent) => { if (!languageRoot.current?.contains(event.target as Node)) setOpen(current => ({ ...current, language: false })); };
    const focus = (event: FocusEvent) => {
      const header = root.current?.querySelector('header.site-header-browse');
      if (open.menu && header && !header.contains(event.target as Node)) setOpen(current => ({ ...current, menu: false }));
      if (open.language && header && !languageRoot.current?.contains(event.target as Node)) setOpen(current => ({ ...current, language: false }));
    };
    document.addEventListener('keydown', key); document.addEventListener('mousedown', pointer); document.addEventListener('focusin', focus);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', pointer); document.removeEventListener('focusin', focus); };
  }, [open.language, open.menu]);
  useEffect(() => {
    const element = root.current?.querySelector('header');
    if (!element) return;
    const resize = () => document.documentElement.style.setProperty('--app-header-offset', `${Math.ceil(element.getBoundingClientRect().height)}px`);
    resize(); window.addEventListener('resize', resize);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(element);
    return () => { observer?.disconnect(); window.removeEventListener('resize', resize); document.documentElement.style.removeProperty('--app-header-offset'); };
  }, []);
  const close = (kind: Kind) => { setOpen(current => ({ ...current, [kind]: false })); buttons.current[kind]?.focus(); };
  return <HeaderContext value={{ open, ids: { menu: menuId, language: languageId }, registerButton: (kind, button) => { buttons.current[kind] = button; }, registerLanguageRoot: element => { languageRoot.current = element; },
    toggle: kind => setOpen(current => ({ ...current, [kind]: !current[kind] })), close,
    switchLocale: code => { rememberLocale(code); void navigate(localeHrefs[code] + location.hash); setOpen({ menu: false, language: false }); buttons.current.language?.focus(); },
  }}><div ref={root} className="contents">{children}</div></HeaderContext>;
}
export function HeaderLanguageRoot({ children }: { children: ReactNode }) {
  const header = useHeader();
  return <div ref={element => header.registerLanguageRoot(element)} className="site-header-desktop relative">{children}</div>;
}
export function HeaderToggle({ kind, children, openContent }: { kind: Kind; children: ReactElement<ComponentProps<'button'>>; openContent?: ReactNode }) {
  const header = useHeader();
  return cloneElement(children, { ref: button => header.registerButton(kind, button), 'aria-expanded': header.open[kind], 'aria-controls': header.ids[kind], onClick: () => header.toggle(kind), children: header.open[kind] && openContent ? openContent : children.props.children });
}
export function HeaderLanguageArrow({ children }: { children: ReactElement<ComponentProps<'svg'>> }) {
  const header = useHeader();
  return cloneElement(children, { className: `${children.props.className ?? ''}${header.open.language ? ' rotate-180' : ''}` });
}
export function HeaderPanel({ kind, children }: { kind: Kind; children: ReactElement<ComponentProps<'div'>> }) {
  const header = useHeader();
  return header.open[kind] ? cloneElement(children, { id: header.ids[kind], onClick: event => { if ((event.target as Element).closest('a')) header.close(kind); } }) : null;
}
export function HeaderBackdrop({ label }: { label: string }) {
  const header = useHeader();
  return header.open.menu ? <button type="button" tabIndex={-1} className="site-header-backdrop fixed top-[var(--app-header-offset,5rem)] inset-x-0 bottom-0 z-40 cursor-default bg-black/20" aria-label={label} onClick={() => header.close('menu')} /> : null;
}
export function HeaderLocaleItem({ locale, children }: { locale: 'ja' | 'en'; children: ReactElement<ComponentProps<'li'>> }) {
  const header = useHeader();
  return cloneElement(children, { onClick: event => {
    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); header.switchLocale(locale); }
  } });
}
