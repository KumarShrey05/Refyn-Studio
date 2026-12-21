import { imageLimits } from '../services/constraints.js';

export function diagnoseFile(file) {
  let problem = file.issue || (!file.size ? 'The selected file is empty.' : '');
  if (!problem && file.width > 0 && (file.width > imageLimits.edge || file.height > imageLimits.edge ||
      file.width * file.height > imageLimits.pixels)) {
    problem = 'The image exceeds the supported processing dimensions.';
  }
  if (!problem && !file.width && file.type?.startsWith('image/')) problem = 'This image could not be decoded.';
  return { problem };
}
