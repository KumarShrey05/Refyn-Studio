import { imageLimits } from '../services/constraints.js';
import { preparationIssue } from '../services/fixImage.js';
import { blockingChecks, formatGroups } from '../services/validation.js';

export function UploadDoctor({ file, requirements }) {
  const issue = preparationIssue(requirements);
  const failed = blockingChecks(file, requirements);
  let processingProblem = file.issue || (!file.width ? 'Automatic correction requires a readable image.' : '');
  if (file.width > imageLimits.edge || file.height > imageLimits.edge || file.width * file.height > imageLimits.pixels) {
    processingProblem = 'This image exceeds the local processing limits of 8,192 pixels per side or 24 megapixels.';
  }
  const steps = [];
  if (failed.some(({ label }) => label === 'Dimensions' || label === 'Aspect ratio')) steps.push('resize with Fit + Padding');
  if (failed.some(({ label }) => label === 'Format')) steps.push('convert to a supported format');
  if (failed.some(({ label }) => label === 'File size')) {
    steps.push(file.size < requirements.minBytes ? 'try different dimensions or encoding settings' : 'reduce the file size');
  }
  const jpegOnly = formatGroups(requirements).some((group) => group.every((token) => /^(?:image\/jpeg|\.jpe?g|\.jfif)$/.test(token)));
  return (
    <section className="card" aria-labelledby="upload-doctor">
      <h2 id="upload-doctor" className="font-semibold">Upload Doctor</h2>
      {issue && <p className="feedback"><strong>{issue.title}.</strong> {issue.detail}</p>}
      {processingProblem && <p className="feedback">{processingProblem}</p>}
      {failed.length > 0 && (
        <ul className="space-y-1 text-xs">
          {failed.map(({ label, state, detail }) => <li key={label}>
            <strong>{label} · {state === 'Failed' ? 'Error' : 'Could not verify'}</strong> {detail}
          </li>)}
        </ul>
      )}
      {!issue && !processingProblem && steps.length > 0 && (
        <>
          <p className="muted">Try to {steps.join(', ')}. Refyn Studio checks all requirements together.</p>
          <a className="link-button text-xs" href="#fix-upload">Go to Fix &amp; Apply</a>
        </>
      )}
      {jpegOnly && file.type !== 'image/jpeg' && <p className="muted">Warning. JPEG fills transparent areas with white.</p>}
      {requirements.maxBytes != null && file.size > requirements.maxBytes && <p className="muted">Warning. A tight size limit may reduce image quality.</p>}
      {requirements.forbidPadding && <p className="muted">Warning. The website instructions prohibit padding.</p>}
      {!issue && !processingProblem && !failed.length && <p className="muted">No problem was found in the requirements Refyn Studio could check.</p>}
    </section>
  );
}
