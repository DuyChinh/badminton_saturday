// Pixel clean-up of the gear artwork. Pure functions on RGBA data (S x S), run in a worker when
// possible (see artJobs.js) because each one walks a million pixels.

// Makes the white backdrop of a product photo transparent, for the shop and the pickers.
export function cutOutBackground(d, S, isRacket = false) {
  const visited = new Uint8Array(S * S);
  const queue = new Int32Array(S * S);
  let head = 0;
  let tail = 0;

  const isOuterWhite = (idx) => {
    const o = idx * 4;
    if (d[o + 3] < 30) return true;
    const r = d[o];
    const gr = d[o + 1];
    const b = d[o + 2];
    const maxC = Math.max(r, gr, b);
    const minC = Math.min(r, gr, b);
    return minC > 224 && maxC - minC < 24;
  };

  const pushIfBg = (x, y) => {
    const idx = y * S + x;
    if (visited[idx] || !isOuterWhite(idx)) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < S; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, S - 1);
  }
  for (let y = 0; y < S; y++) {
    pushIfBg(0, y);
    pushIfBg(S - 1, y);
  }

  // BFS flood-fill exterior white background from all 4 borders only (preserves internal white stitching & logos!)
  while (head < tail) {
    const idx = queue[head++];
    d[idx * 4 + 3] = 0;
    const x = idx % S;
    const y = (idx - x) / S;
    if (x > 0) pushIfBg(x - 1, y);
    if (x < S - 1) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y < S - 1) pushIfBg(x, y + 1);
  }

  // For diagonal rackets (head top-right, white grip bottom-left): make pure white stringbed cells
  // see-through inside the upper-right head zone while preserving the solid white overgrip at bottom-left!
  if (isRacket) {
    const minHeadX = Math.floor(S * 0.44);
    const maxHeadY = Math.floor(S * 0.56);
    for (let y = 0; y < maxHeadY; y++) {
      for (let x = minHeadX; x < S; x++) {
        const idx = y * S + x;
        if (visited[idx]) continue;
        const o = idx * 4;
        const r = d[o];
        const gr = d[o + 1];
        const b = d[o + 2];
        const minC = Math.min(r, gr, b);
        const maxC = Math.max(r, gr, b);
        if (minC > 226 && maxC - minC < 18) {
          d[o + 3] = 0;
          visited[idx] = 1;
        } else if (minC > 195 && maxC - minC < 18) {
          d[o + 3] = Math.round(((235 - minC) / 40) * 255);
        }
      }
    }
  }

  // Erode / defringe 1px inward along exterior boundary so dark shorts & jerseys never show white speckles/halos
  const borderIdx = [];
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const idx = y * S + x;
      if (visited[idx]) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - S] || visited[idx + S]) {
        borderIdx.push(idx);
      }
    }
  }
  for (let i = 0; i < borderIdx.length; i++) {
    const idx = borderIdx[i];
    const o = idx * 4;
    const minC = Math.min(d[o], d[o + 1], d[o + 2]);
    const maxC = Math.max(d[o], d[o + 1], d[o + 2]);
    // Fully clear 1px anti-aliased bright fringe and feather remaining edge cleanly
    if (minC > 185 && maxC - minC < 30) {
      d[o + 3] = 0;
      visited[idx] = 1;
    } else {
      d[o + 3] = Math.min(d[o + 3], 180);
    }
  }
  // Second 1px feather pass on the newly exposed interior edge for smooth anti-aliasing
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const idx = y * S + x;
      if (visited[idx]) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - S] || visited[idx + S]) {
        const o = idx * 4;
        const minC = Math.min(d[o], d[o + 1], d[o + 2]);
        const maxC = Math.max(d[o], d[o + 1], d[o + 2]);
        if (minC > 210 && maxC - minC < 24) {
          d[o + 3] = Math.round(((255 - minC) / 45) * 200);
        }
      }
    }
  }
}

// Strips the white surroundings of a flat-lay garment and bleeds its fabric colour outward, so
// mipmaps near hems and edges never mix with white.
export function bleedFlatLay(d, S) {
  const total = S * S;
  const bg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isOuterBg = (idx) => {
    const o = idx * 4;
    if (d[o + 3] < 32) return true;
    const r = d[o];
    const gr = d[o + 1];
    const b = d[o + 2];
    const minC = Math.min(r, gr, b);
    const maxC = Math.max(r, gr, b);
    return minC > 224 && maxC - minC < 24;
  };

  const pushBg = (x, y) => {
    const idx = y * S + x;
    if (bg[idx] || !isOuterBg(idx)) return;
    bg[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < S; x++) {
    pushBg(x, 0);
    pushBg(x, S - 1);
  }
  for (let y = 0; y < S; y++) {
    pushBg(0, y);
    pushBg(S - 1, y);
  }

  // 1) BFS flood-fill exterior white background only (stops cleanly at the garment outline)
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % S;
    const y = (idx - x) / S;
    if (x > 0) pushBg(x - 1, y);
    if (x < S - 1) pushBg(x + 1, y);
    if (y > 0) pushBg(x, y - 1);
    if (y < S - 1) pushBg(x, y + 1);
  }

  // 2) Erode / defringe 1px inward along the exterior boundary to strip white anti-aliasing halos
  const erodeList = [];
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const idx = y * S + x;
      if (bg[idx]) continue;
      if (bg[idx - 1] || bg[idx + 1] || bg[idx - S] || bg[idx + S]) {
        erodeList.push(idx);
      }
    }
  }
  for (let i = 0; i < erodeList.length; i++) bg[erodeList[i]] = 1;

  // 3) Outward BFS color bleed: fill exterior bg pixels with nearest clean interior fabric color
  //    so bilinear/trilinear mipmap taps near hems or between shorts legs never mix with white!
  head = 0;
  tail = 0;
  const filled = new Uint8Array(total);
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const idx = y * S + x;
      if (bg[idx]) continue;
      filled[idx] = 1;
      if (bg[idx - 1] || bg[idx + 1] || bg[idx - S] || bg[idx + S]) {
        queue[tail++] = idx;
      }
    }
  }
  while (head < tail) {
    const srcIdx = queue[head++];
    const so = srcIdx * 4;
    const sr = d[so];
    const sg = d[so + 1];
    const sb = d[so + 2];
    const x = srcIdx % S;
    const y = (srcIdx - x) / S;
    const spread = (nx, ny) => {
      const ni = ny * S + nx;
      if (filled[ni]) return;
      filled[ni] = 1;
      const no = ni * 4;
      d[no] = sr;
      d[no + 1] = sg;
      d[no + 2] = sb;
      d[no + 3] = 255;
      queue[tail++] = ni;
    };
    if (x > 0) spread(x - 1, y);
    if (x < S - 1) spread(x + 1, y);
    if (y > 0) spread(x, y - 1);
    if (y < S - 1) spread(x, y + 1);
  }
}
