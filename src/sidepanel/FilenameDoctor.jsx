import { pdfType } from '../services/pdfFormat.js';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { encoders } from '../services/fixImage.js';
import { requiredExtension } from '../services/validation.js';
import { cleanBaseName, filenameIssue, resolvedFilename, splitName } from '../services/filenames.js';

export function FilenameDoctor({ file, detected, requirements, value, save, saving }) {
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(false);
  const outputs = file?.type === pdfType ? [{ type: pdfType, extension: 'pdf' }] : file ? encoders(requirements, file.name) : [];
  const suffix = requiredExtension(detected);
  const current = outputs.find(({ type }) => type === file?.type) || outputs[0];
  const extension = current?.extension;
  const originalBase = extension
    ? splitName(resolvedFilename(file.name, extension, null, requirements.filename)).base
    : splitName(file?.name || '').base;
  const savedBase = value ?? originalBase;
  const input = draft ?? savedBase;
  const base = cleanBaseName(input);
  const issues = outputs.map(({ extension }) =>
    filenameIssue(resolvedFilename(file.name, extension, base, requirements.filename), requirements.filename));
  const issue = issues.length && issues.every(Boolean) ? issues[0] : '';
  const canRename = Boolean(file && extension);

  return (
    <details id="filename-doctor" className="card group" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
        Rename File <ChevronDown size={16} className="group-open:rotate-180" aria-hidden="true" />
      </summary>
      {open && (
        <>
          <p className="muted break-all">Original: <strong>{file?.name || '—'}</strong></p>
          <div className="flex items-center gap-1">
            <input className="field flex-1" id="refyn-output-base" aria-label="File name without extension"
              value={input} maxLength={255} disabled={saving || !canRename}
              onChange={(event) => setDraft(event.target.value)} />
            {suffix && <span className="muted shrink-0" aria-label="Required file extension">{suffix}</span>}
          </div>
          {issue && <p className="feedback" role="status">{issue}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="secondary flex-1" disabled={!canRename || Boolean(issue) || saving || input === savedBase}
              onClick={() => {
                setDraft(base);
                save(base);
              }}>Save filename</button>
            <button type="button" className="secondary flex-1" disabled={!canRename || saving || (value == null && input === originalBase)}
              onClick={() => {
                setDraft(null);
                if (value != null) save(null);
              }}>Reset</button>
          </div>
          {file && !canRename && <p className="feedback">No supported output format matches the current criteria.</p>}
        </>
      )}
    </details>
  );
}
