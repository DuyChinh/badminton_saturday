import { bleedFlatLay, cutOutBackground } from './artPixels.js';

// Gear artwork clean-up off the main thread, so opening a match or the shop does not freeze.
// Browsers without OffscreenCanvas in workers do the same work here instead.

const lanes = {}; // one worker per kind: a shop full of pictures never holds up the players' kits
let nextId = 1;

function canUseWorker() {
  try {
    return typeof Worker !== 'undefined' && typeof createImageBitmap === 'function' && !!new OffscreenCanvas(1, 1).getContext('2d')?.getImageData;
  } catch {
    return false;
  }
}

function lane(kind) {
  if (kind in lanes) return lanes[kind];
  lanes[kind] = null;
  if (!canUseWorker()) return null;
  try {
    const worker = new Worker(new URL('./artWorker.js', import.meta.url), { type: 'module' });
    const jobs = new Map();
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      jobs.delete(data.id);
      if (data.error) job?.reject(new Error(data.error));
      else job?.resolve(data.out);
    };
    worker.onerror = () => {
      lanes[kind] = null; // could not start: everything falls back to the main thread
      for (const job of jobs.values()) job.reject(new Error('worker failed'));
      jobs.clear();
    };
    lanes[kind] = { worker, jobs };
  } catch {
    /* stays null */
  }
  return lanes[kind];
}

function inWorker(kind, url, extra) {
  const l = lane(kind);
  if (!l) return Promise.reject(new Error('no worker'));
  return new Promise((resolve, reject) => {
    const id = nextId++;
    l.jobs.set(id, { resolve, reject });
    l.worker.postMessage({ id, kind, url: new URL(url, window.location.href).href, ...extra });
  });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`cannot load ${url}`));
    img.src = url;
  });
}

function pixels(img, S) {
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, S, S);
  return { c, g, im: g.getImageData(0, 0, S, S) };
}

// Product photo without its white backdrop, as a URL for <img>.
export async function cutOutArt(url, isRacket = false) {
  try {
    return URL.createObjectURL(await inWorker('cutout', url, { isRacket }));
  } catch {
    const img = await loadImage(url);
    const { c, g, im } = pixels(img, Math.min(1024, img.naturalWidth || 1024));
    cutOutBackground(im.data, c.width, isRacket);
    g.putImageData(im, 0, 0);
    return c.toDataURL('image/png');
  }
}

// Garment artwork ready for the 3D kit: a 1024px canvas, plus 256px pixels of the original to
// measure the fabric on.
export async function flatLayArt(url) {
  let out;
  try {
    out = await inWorker('flatlay', url);
  } catch {
    const img = await loadImage(url);
    const small = pixels(img, 256).im;
    const art = pixels(img, 1024).im;
    bleedFlatLay(art.data, 1024);
    out = { small, art };
  }
  const canvas = document.createElement('canvas');
  canvas.width = out.art.width;
  canvas.height = out.art.height;
  canvas.getContext('2d').putImageData(out.art, 0, 0);
  return { canvas, small: out.small.data };
}
