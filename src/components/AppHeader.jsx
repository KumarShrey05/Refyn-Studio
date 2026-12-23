import { ThemeControl } from './ThemeControl.jsx';
import { ScanLine } from 'lucide-react';

export function AppHeader({ actions }) {
  return (
    <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-3">
      <span className="rounded-lg bg-teal-50 p-2 text-teal-800"><ScanLine size={19} aria-hidden="true" /></span>
      <h1 className="text-base font-semibold tracking-tight">Refyn Studio</h1>
      <div className="ml-auto flex items-center gap-1.5"><ThemeControl />{actions}</div>
    </header>
  );
}

export function WebsiteStatus({ website }) {
  if (website.status === 'loading') return <p role="status">Checking the current page…</p>;
  if (website.status === 'disabled') return <p>Refyn Studio is disabled on this website.</p>;
  if (website.status === 'unavailable') return <p>Upload detection is unavailable on this page. If you just installed Refyn Studio, reload the website.</p>;
  return (
    <>
      <p className="break-all font-medium text-slate-900">{website.host}</p>
      <p>{website.fields.length === 1 ? '1 upload field detected' : website.fields.length + ' upload fields detected'}</p>
    </>
  );
}
