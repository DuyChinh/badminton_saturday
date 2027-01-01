import { bleedFlatLay, cutOutBackground } from './artPixels.js';

const pixels = (img, S) => {
  const c = new OffscreenCanvas(S, S);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, S, S);
  return { c, g, im: g.getImageData(0, 0, S, S) };
};

self.onmessage = async ({ data: { id, kind, url, isRacket } }) => {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const img = await createImageBitmap(await res.blob());
    if (kind === 'cutout') {
      const { c, g, im } = pixels(img, Math.min(1024, img.width));
      cutOutBackground(im.data, c.width, isRacket);
      g.putImageData(im, 0, 0);
      self.postMessage({ id, out: await c.convertToBlob({ type: 'image/png' }) });
    } else {
      const small = pixels(img, 256).im;
      const { im } = pixels(img, 1024);
      bleedFlatLay(im.data, 1024);
      self.postMessage({ id, out: { small, art: im } }, [small.data.buffer, im.data.buffer]);
    }
    img.close();
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
