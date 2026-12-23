export const initialPreparation = { rotation: 0, crop: null, ratio: 'free', custom: ['3', '4'] };
const limit = (value, min, max) => Math.max(min, Math.min(max, Math.round(value)));

export function orientedSize(source, rotation = 0) {
  return rotation % 2 ? { width: source.height, height: source.width }
    : { width: source.width, height: source.height };
}

export function cropBounds(source, crop) {
  const { width, height } = source;
  const w = limit(crop?.width ?? width, 1, width);
  const h = limit(crop?.height ?? height, 1, height);
  return { x: limit(crop?.x ?? 0, 0, width - w), y: limit(crop?.y ?? 0, 0, height - h), width: w, height: h };
}

export function preparationSize(source, preparation = initialPreparation) {
  return cropBounds(orientedSize(source, preparation.rotation), preparation.crop);
}

export function rotatePreparation(state, source, direction) {
  const { width, height } = orientedSize(source, state.rotation);
  const crop = state.crop && (direction === 1
    ? { x: height - state.crop.y - state.crop.height, y: state.crop.x, width: state.crop.height, height: state.crop.width }
    : { x: state.crop.y, y: width - state.crop.x - state.crop.width, width: state.crop.height, height: state.crop.width });
  return { ...state, crop, rotation: (state.rotation + direction + 4) % 4, ratio: 'free' };
}

export function changePreparation(history, action, value) {
  const { past = [], present = initialPreparation, future = [] } = history || {};
  if (action === 'undo') return past.length
    ? { past: past.slice(0, -1), present: past.at(-1), future: [present, ...future] } : history;
  if (action === 'redo') return future.length
    ? { past: [...past, present], present: future[0], future: future.slice(1) } : history;
  return JSON.stringify(present) === JSON.stringify(value) ? history
    : { past: [...past.slice(-19), present], present: value, future: [] };
}

export function ratioPair(width, height) {
  if (![width, height].every((value) => Number.isSafeInteger(value) && value > 0)) return null;
  let a = width;
  let b = height;
  while (b) [a, b] = [b, a % b];
  return [width / a, height / a];
}

export function resizeCrop(bounds, rect, width, height, ratio, anchor = 'se', axis = 'width') {
  const fixedX = anchor.includes('w') ? rect.x + rect.width : rect.x;
  const fixedY = anchor.includes('n') ? rect.y + rect.height : rect.y;
  const maxW = anchor.includes('w') ? fixedX : bounds.width - fixedX;
  const maxH = anchor.includes('n') ? fixedY : bounds.height - fixedY;
  if (ratio) {
    const [rw, rh] = ratio;
    const max = Math.floor(Math.min(maxW / rw, maxH / rh));
    if (max < 1) return rect;
    const step = limit(axis === 'height' ? height / rh : width / rw, 1, max);
    width = step * rw;
    height = step * rh;
  }
  width = limit(width, 1, maxW);
  height = limit(height, 1, maxH);
  return { x: anchor.includes('w') ? fixedX - width : fixedX,
    y: anchor.includes('n') ? fixedY - height : fixedY, width, height };
}

export function drawOrientation(context, source, rotation) {
  if (rotation === 1) context.transform(0, 1, -1, 0, source.height, 0);
  if (rotation === 2) context.transform(-1, 0, 0, -1, source.width, source.height);
  if (rotation === 3) context.transform(0, -1, 1, 0, 0, source.width);
}
