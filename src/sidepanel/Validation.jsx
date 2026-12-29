import { CircleCheck, CircleHelp, Wrench } from 'lucide-react';
import { formatSize, validate } from '../services/validation.js';

const statuses = {
  Passed: { Icon: CircleCheck, color: 'text-emerald-800' },
  Failed: { Icon: Wrench, color: 'text-amber-800' },
  Unknown: { Icon: CircleHelp, color: 'text-slate-600' }
};

export function fileSummary(file) {
  return [formatSize(file.size), file.pages && (file.pages + (file.pages === 1 ? ' page' : ' pages')), file.width && file.height && (file.width + ' × ' + file.height + ' px')]
    .filter(Boolean).join(' · ');
}

export function Validation({ file, requirements }) {
  return (
    <ul className="space-y-2">
      {validate(file, requirements).map(({ label, state, detail }) => {
        const { Icon, color } = statuses[state];
        return (
          <li className="flex items-start gap-2" key={label}>
            <Icon className={color + ' mt-0.5 shrink-0'} size={15} aria-hidden="true" />
            <div>
              <p className="text-xs font-medium">{state === 'Failed' ? {
                Filename: 'Review filename', Format: 'Review file format', Dimensions: 'Resize required',
                'Aspect ratio': 'Resize required', 'Page count': 'Review page count', 'File size': 'Adjust file size'
              }[label] : label} <span className={color}>· {state === 'Failed' ? 'Needs attention' : state}</span></p>
              <p className="muted">{detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
