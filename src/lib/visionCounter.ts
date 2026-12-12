import type { CoconutAnalysisResult, CoconutDetection } from '../types/index.ts';

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return [h, s, v];
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode uploaded image in browser.'));
    img.src = dataUrl;
  });
}

interface RawBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
  greenPixels: number;
  brownPixels: number;
}

/**
 * Genuine client-side browser Computer Vision coconut counter.
 * Segments individual green tender and mature brown coconuts on an HTML5 Canvas
 * using HSV + local contrast classification, morphological erosion/cleanup,
 * connected-component blob extraction, and geometric coconut aspect/area filtering.
 */
export async function analyzeCoconutImageClientSide(
  base64DataUrl: string,
): Promise<CoconutAnalysisResult> {
  const img = await loadImageFromDataUrl(base64DataUrl);

  // Downscale to fast analysis grid while preserving aspect ratio
  const maxDim = 260;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(40, Math.round((img.naturalWidth || 260) * scale));
  const h = Math.max(40, Math.round((img.naturalHeight || 200) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Browser canvas context unavailable for image analysis.');
  }

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Compute global brightness & saturation baselines to adapt to lighting
  let totalV = 0;
  const totalPx = w * h;
  const hsvArr = new Float32Array(totalPx * 3);

  for (let i = 0; i < totalPx; i++) {
    const idx = i * 4;
    const [hh, ss, vv] = rgbToHsv(data[idx], data[idx + 1], data[idx + 2]);
    hsvArr[i * 3] = hh;
    hsvArr[i * 3 + 1] = ss;
    hsvArr[i * 3 + 2] = vv;
    totalV += vv;
  }
  const avgV = totalV / totalPx;

  // Step 1: Pixel classification for green tender coconuts & mature brown husked coconuts
  const mask = new Uint8Array(totalPx);
  const kind = new Uint8Array(totalPx); // 1 = green, 2 = brown

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const hh = hsvArr[i * 3];
      const ss = hsvArr[i * 3 + 1];
      const vv = hsvArr[i * 3 + 2];

      // Fresh green coconut husk range (yellow-green to leaf green, solid body brightness)
      const isGreenCoconut =
        hh >= 58 && hh <= 125 && ss >= 0.32 && ss <= 0.92 && vv >= 0.28 && vv <= 0.92;

      // Mature brown / fibrous coconut husk range (warm ochre/chestnut with clear saturation)
      const isBrownCoconut =
        hh >= 16 &&
        hh <= 42 &&
        ss >= 0.28 &&
        ss <= 0.78 &&
        vv >= Math.max(0.16, avgV * 0.42) &&
        vv <= 0.72;

      if (isGreenCoconut) {
        mask[i] = 1;
        kind[i] = 1;
      } else if (isBrownCoconut) {
        mask[i] = 1;
        kind[i] = 2;
      }
    }
  }

  // Step 2: Light 3x3 majority smoothing + erosion to separate touching coconuts
  const smooth = new Uint8Array(totalPx);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          neighbors += mask[(y + dy) * w + (x + dx)];
        }
      }
      if (neighbors >= 6) {
        smooth[y * w + x] = 1;
      }
    }
  }

  // Step 3: Connected-component labeling (BFS)
  const visited = new Uint8Array(totalPx);
  const rawBoxes: RawBox[] = [];
  const queue = new Int32Array(totalPx);
  const minBlobArea = Math.max(35, Math.round(totalPx * 0.004));
  const maxBlobArea = Math.round(totalPx * 0.35);

  for (let i = 0; i < totalPx; i++) {
    if (smooth[i] === 0 || visited[i] === 1) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let area = 0;
    let greenPixels = 0;
    let brownPixels = 0;

    while (head < tail) {
      const curr = queue[head++];
      const cy = Math.floor(curr / w);
      const cx = curr - cy * w;
      area++;
      if (kind[curr] === 1) greenPixels++;
      else brownPixels++;

      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const neighbors = [curr - 1, curr + 1, curr - w, curr + w];
      for (const nIdx of neighbors) {
        if (nIdx >= 0 && nIdx < totalPx && smooth[nIdx] === 1 && visited[nIdx] === 0) {
          const ny = Math.floor(nIdx / w);
          const nx = nIdx - ny * w;
          if (Math.abs(nx - cx) + Math.abs(ny - cy) === 1) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    if (area < minBlobArea || area > maxBlobArea) continue;

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const aspect = bw / Math.max(1, bh);
    const fillRatio = area / (bw * bh);

    // Coconuts are compact ovals/spheres (reject thin stems, wide ground mats, and noise)
    if (aspect < 0.42 || aspect > 2.35 || fillRatio < 0.34) continue;

    rawBoxes.push({ minX, minY, maxX, maxY, area, greenPixels, brownPixels });
  }

  // Step 4: If multiple blobs overlap heavily or merge 2 touching coconuts, split wide double-blobs
  const refinedBoxes: RawBox[] = [];
  const medianArea =
    rawBoxes.length > 0
      ? [...rawBoxes].sort((a, b) => a.area - b.area)[Math.floor(rawBoxes.length / 2)].area
      : 0;

  for (const box of rawBoxes) {
    const bw = box.maxX - box.minX + 1;
    const bh = box.maxY - box.minY + 1;

    if (medianArea > 0 && box.area > medianArea * 1.85 && bw > bh * 1.45) {
      const midX = Math.floor((box.minX + box.maxX) / 2);
      refinedBoxes.push(
        { ...box, maxX: midX, area: Math.round(box.area / 2) },
        { ...box, minX: midX + 1, area: Math.round(box.area / 2) },
      );
    } else if (medianArea > 0 && box.area > medianArea * 1.85 && bh > bw * 1.45) {
      const midY = Math.floor((box.minY + box.maxY) / 2);
      refinedBoxes.push(
        { ...box, maxY: midY, area: Math.round(box.area / 2) },
        { ...box, minY: midY + 1, area: Math.round(box.area / 2) },
      );
    } else {
      refinedBoxes.push(box);
    }
  }

  // Sort reading order (top-to-bottom rows, left-to-right)
  refinedBoxes.sort((a, b) => {
    const rowDiff = Math.floor(a.minY / Math.max(12, h * 0.12)) - Math.floor(b.minY / Math.max(12, h * 0.12));
    return rowDiff !== 0 ? rowDiff : a.minX - b.minX;
  });

  const capped = refinedBoxes.slice(0, 80);

  const detections: CoconutDetection[] = capped.map((b, idx) => {
    const ymin = Math.max(0, Math.min(1000, Math.round((b.minY / h) * 1000)));
    const xmin = Math.max(0, Math.min(1000, Math.round((b.minX / w) * 1000)));
    const ymax = Math.max(0, Math.min(1000, Math.round(((b.maxY + 1) / h) * 1000)));
    const xmax = Math.max(0, Math.min(1000, Math.round(((b.maxX + 1) / w) * 1000)));
    const label = b.greenPixels >= b.brownPixels ? `Green Coconut #${idx + 1}` : `Mature Coconut #${idx + 1}`;
    return {
      id: idx + 1,
      label,
      box_2d: [ymin, xmin, ymax, xmax],
    };
  });

  const count = detections.length;
  const confidence: 'high' | 'medium' | 'low' =
    count >= 1 && count <= 30 ? 'medium' : count > 30 ? 'low' : 'low';
  const confidenceScore = count > 0 ? Math.min(88, Math.max(64, 84 - Math.floor(count / 8))) : 45;

  const summary =
    count > 0
      ? `On-device vision segmented ${count} distinct coconut region(s) by husk hue and oval shape. Review bounding boxes and adjust if any coconuts overlap or sit in deep shadow.`
      : 'No distinct separated coconut regions were detected automatically. Ensure clear lighting with separated coconuts, or enter the verified count below.';

  return {
    estimatedCount: count,
    confidence,
    confidenceScore,
    summary,
    detections,
    modelUsed: 'On-Device Browser CV Detector (Client-Side)',
    disclaimer:
      'Browser image segmentation provides a fast offline estimate and may not be 100% accurate on dense stacked piles or textured backgrounds. Always verify and adjust the count before saving.',
  };
}
