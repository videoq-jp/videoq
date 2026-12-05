'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
export function LibraryThumbnail({ src, children }: { src: string; children: ReactNode }) {
  const target = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!target.current || visible) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setVisible(true); }, { rootMargin: '200px' });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    const row = target.current?.closest('[data-video-card]') ?? target.current;
    if (!row) return;
    const enter = () => { void video.current?.play().catch(() => {}); };
    const leave = () => { if (video.current) { video.current.pause(); video.current.currentTime = 0; } };
    row.addEventListener('mouseenter', enter); row.addEventListener('mouseleave', leave);
    return () => { row.removeEventListener('mouseenter', enter); row.removeEventListener('mouseleave', leave); };
  }, []);
  return <div ref={target} className="relative h-full w-full overflow-hidden bg-solid-gray-100">
    {visible ? <video ref={video} src={src} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} className="absolute inset-0 h-full w-full object-cover" /> : children}
  </div>;
}
