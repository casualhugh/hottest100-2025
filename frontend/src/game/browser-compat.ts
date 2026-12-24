// CSS.supports('gap', ...) is not sufficient: older engines support grid gap
// but silently ignore gap on flex containers. Measure the actual layout.
export function installLayoutFallbacks() {
  const flex = document.createElement('div');
  flex.style.cssText = 'position:absolute;visibility:hidden;display:flex;flex-direction:column;row-gap:1px;padding:0;border:0';
  for (let i = 0; i < 2; i++) {
    const child = document.createElement('div');
    child.style.cssText = 'height:1px;min-height:1px;padding:0;margin:0;border:0';
    flex.appendChild(child);
  }
  document.body.appendChild(flex);
  const supportsFlexGap = flex.scrollHeight === 3;
  document.body.removeChild(flex);
  if (!supportsFlexGap) document.documentElement.classList.add('no-flex-gap');
  if (!window.CSS || !CSS.supports('display', 'grid')) document.documentElement.classList.add('no-grid');
}

type LegacyDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitCurrentFullScreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void | Promise<void>;
  webkitCancelFullScreen?: () => void | Promise<void>;
};
type LegacyElement = HTMLElement & {
  webkitRequestFullscreen?: () => void | Promise<void>;
  webkitRequestFullScreen?: () => void | Promise<void>;
};

export function fullscreenElement(doc: LegacyDocument = document) {
  return doc.fullscreenElement || doc.webkitFullscreenElement || doc.webkitCurrentFullScreenElement || null;
}

export function canFullscreen(doc: LegacyDocument = document) {
  const root = doc.documentElement as LegacyElement;
  return (typeof root.requestFullscreen === 'function' && doc.fullscreenEnabled !== false)
    || (typeof (root.webkitRequestFullscreen || root.webkitRequestFullScreen) === 'function' && doc.webkitFullscreenEnabled !== false);
}

export async function toggleFullscreen(doc: LegacyDocument = document) {
  if (fullscreenElement(doc)) {
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.webkitCancelFullScreen;
    if (!exit) throw new Error('Fullscreen exit unavailable');
    await exit.call(doc);
  } else {
    const root = doc.documentElement as LegacyElement;
    const request = (doc.fullscreenEnabled !== false && root.requestFullscreen) ||
      (doc.webkitFullscreenEnabled !== false && (root.webkitRequestFullscreen || root.webkitRequestFullScreen));
    if (!request) throw new Error('Fullscreen unavailable');
    await request.call(root);
  }
}
