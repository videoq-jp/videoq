// Static icon geometry from lucide-react (ISC); appearance matches the existing controls.
import { ButtonView } from '../components/ui/button-view';
import { LibraryActionButton } from './LibraryActions';

export function ServerLibraryAction({ kind, label, className, secondary = false }: { kind: 'upload' | 'tags'; label: string; className?: string; secondary?: boolean }) {
  return <LibraryActionButton kind={kind}><ButtonView type="button" variant={kind === 'upload' ? secondary ? 'outline' : 'solid' : 'text'} size={kind === 'upload' ? 'md' : 'sm'} className={className}>
    {kind === 'upload' ? <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-plus w-5 h-5 mr-2" aria-hidden="true"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
      : <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-tag w-3.5 h-3.5 mr-1" aria-hidden="true"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" /><circle cx="7.5" cy="7.5" r=".5" fill="currentColor" /></svg>}
    {label}
  </ButtonView></LibraryActionButton>;
}
