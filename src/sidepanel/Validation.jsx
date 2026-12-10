import { CircleCheck, CircleHelp, CircleX } from 'lucide-react';
import { formatSize, validate } from '../services/validation.js';

const statuses = {
  Passed: { Icon: CircleCheck, color: 'text-emerald-800' },
  Failed: { Icon: CircleX, color: 'text-red-800' },
  Unknown: { Icon: CircleHelp, color: 'text-slate-600' }
};

export function fileSummary(file) {
  return [formatSize(file.size), file.width && file.height && (file.width + ' × ' + file.height + ' px')]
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
              <p className="text-xs font-medium">{label} <span className={color}>· {state}</span></p>
              <p className="muted">{detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
