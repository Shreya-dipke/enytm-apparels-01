/**
 * Real Garment Color Engine for ENYTM Customization Studio
 * 
 * Provides authentic garment fabric color rendering with:
 * - Direct authentic photographic asset routing for all official colorways:
 *   off White, Dark charcoal olive green, Dark carob brown, Black, Sand beige
 * - True textile dye response for multi-angle studio rotation (back, left, right)
 * - Zero-latency instant cache
 */

const STATIC_COLORWAYS = {
  offwhite: true,
  'charcoal-olive': true,
  'carob-brown': true,
  black: true,
  'sand-beige': true,
  olive: true,
  charcoal: true,
  coffee: true,
  brown: true,
  beige: true,
  forest: true,
  navy: true,
  terracotta: true,
  burgundy: true,
  sage: true,
  grey: true,
  lavender: true,
  powderblue: true,
};

/**
 * Normalizes color ID across legacy and current names
 */
export function normalizeColorId(colorId = 'offwhite') {
  const c = (colorId || 'offwhite').toLowerCase().trim();
  if (c === 'charcoal_olive' || c === 'dark-charcoal-olive-green' || c === 'olive' || c === 'charcoal') {
    return 'charcoal-olive';
  }
  if (c === 'carob_brown' || c === 'dark-carob-brown' || c === 'coffee' || c === 'brown') {
    return 'carob-brown';
  }
  if (c === 'sand_beige' || c === 'sand-beige' || c === 'beige' || c === 'warm beige') {
    return 'sand-beige';
  }
  if (c === 'black' || c === 'jet black') {
    return 'black';
  }
  if (c === 'offwhite' || c === 'off white' || c === 'white') {
    return 'offwhite';
  }
  return c;
}

/**
 * Returns the exact real photographic asset path for a garment side and colorway.
 * @param {'front' | 'back' | 'left' | 'right'} side 
 * @param {string} colorId
 * @returns {string} URL to the real garment photo
 */
export function getStageTeeImage(side = 'front', colorId = 'offwhite') {
  const cleanSide = ['front', 'back', 'left', 'right'].includes(side) ? side : 'front';
  const cleanColor = normalizeColorId(colorId);

  if (cleanColor === 'charcoal-olive') {
    return `/customize/tee-${cleanSide}-charcoal-olive.jpg?v=13`;
  }
  if (cleanColor === 'carob-brown') {
    return `/customize/tee-${cleanSide}-carob-brown.jpg?v=13`;
  }

  if (cleanSide === 'front') {
    if (cleanColor === 'black') return `/customize/tee-front-black.jpg?v=13`;
    if (cleanColor === 'sand-beige') return `/customize/tee-front-sand-beige.jpg?v=13`;
    return `/customize/tee-front-offwhite.jpg?v=13`;
  }

  return `/customize/tee-${cleanSide}.jpg?v=13`;
}

// In-memory cache for dynamic colorization
const canvasColorCache = new Map();

/**
 * Parses hex into [r, g, b]
 */
function hexToRgb(hex) {
  if (!hex) return [128, 128, 128];
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map(x => x + x).join('');
  const num = parseInt(c, 16);
  if (isNaN(num)) return [128, 128, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Look-up table generator for authentic textile color transitions
 */
function createColorLUT(colorId, customHex) {
  const lutR = new Uint8Array(256);
  const lutG = new Uint8Array(256);
  const lutB = new Uint8Array(256);
  const lutW = new Float32Array(256);

  const cleanColor = normalizeColorId(colorId);

  for (let L = 0; L < 256; L++) {
    if (L <= 28) {
      lutW[L] = 0;
      continue;
    }

    const rawW = Math.min(1, Math.max(0, (L - 28) / (52 - 28)));
    lutW[L] = rawW * rawW * (3 - 2 * rawW);

    const t = Math.min(1, Math.max(0, (L - 40) / (240 - 40)));
    const factor = Math.pow(t, 1.15);
    const sheen = 45 * Math.pow(t, 3.0);
    let nr = 0, ng = 0, nb = 0;

    if (cleanColor === 'black') {
      const base = 15 + 16 * Math.pow(t, 1.2);
      const sh = 32 * Math.pow(t, 3.2);
      nr = base + sh;
      ng = base + sh;
      nb = base + 2 + sh * 1.05;
    } else if (cleanColor === 'charcoal-olive') {
      // Dark charcoal with subtle olive tone (#22241e)
      nr = 18 + 26 * factor + sheen * 0.65;
      ng = 20 + 29 * factor + sheen * 0.72;
      nb = 14 + 18 * factor + sheen * 0.45;
    } else if (cleanColor === 'carob-brown') {
      // Dark carob brown (#2b201a)
      nr = 24 + 40 * factor + sheen * 0.95;
      ng = 16 + 26 * factor + sheen * 0.65;
      nb = 12 + 18 * factor + sheen * 0.45;
    } else if (cleanColor === 'sand-beige') {
      // Sand beige (#c8b79d)
      const bFactor = Math.pow(t, 0.95);
      const bSheen = 40 * Math.pow(t, 2.5);
      nr = 62 + 138 * bFactor + bSheen;
      ng = 54 + 125 * bFactor + bSheen * 0.95;
      nb = 44 + 105 * bFactor + bSheen * 0.9;
    } else if (cleanColor === 'offwhite') {
      nr = 80 + 155 * factor + sheen;
      ng = 74 + 148 * factor + sheen * 0.98;
      nb = 68 + 140 * factor + sheen * 0.95;
    } else if (cleanColor === 'forest') {
      nr = 12 + 22 * factor + sheen * 0.75;
      ng = 22 + 45 * factor + sheen * 1.1;
      nb = 15 + 26 * factor + sheen * 0.8;
    } else if (cleanColor === 'navy') {
      nr = 12 + 20 * factor + sheen * 0.7;
      ng = 16 + 28 * factor + sheen * 0.85;
      nb = 24 + 48 * factor + sheen * 1.15;
    } else if (customHex) {
      const [cr, cg, cb] = hexToRgb(customHex);
      nr = cr * 0.25 + cr * 0.85 * factor + sheen * 0.9;
      ng = cg * 0.25 + cg * 0.85 * factor + sheen * 0.9;
      nb = cb * 0.25 + cb * 0.85 * factor + sheen * 0.9;
    }

    lutR[L] = Math.min(255, Math.max(0, Math.round(nr)));
    lutG[L] = Math.min(255, Math.max(0, Math.round(ng)));
    lutB[L] = Math.min(255, Math.max(0, Math.round(nb)));
  }

  return { lutR, lutG, lutB, lutW };
}

/**
 * Dynamically dyes an image via offscreen canvas with caching.
 */
export async function getDynamicGarmentImage(imageSrc, colorId, customHex) {
  const cleanColor = normalizeColorId(colorId);

  // If authentic photo assets exist for charcoal-olive or carob-brown for ANY side:
  for (const s of ['front', 'back', 'left', 'right']) {
    if (imageSrc && imageSrc.includes(`tee-${s}`)) {
      if (cleanColor === 'charcoal-olive' || cleanColor === 'carob-brown') {
        return getStageTeeImage(s, cleanColor);
      }
    }
  }

  // If front view, return authentic photographic asset directly
  if (imageSrc && imageSrc.includes('tee-front')) {
    return getStageTeeImage('front', cleanColor);
  }

  if (!colorId || cleanColor === 'offwhite') return imageSrc;

  const cacheKey = `${imageSrc}__${cleanColor}__${customHex || ''}`;
  if (canvasColorCache.has(cacheKey)) {
    return canvasColorCache.get(cacheKey);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 819;
        canvas.height = img.naturalHeight || 1024;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        const len = data.length;

        const { lutR, lutG, lutB, lutW } = createColorLUT(cleanColor, customHex);

        for (let i = 0; i < len; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const L = (r * 77 + g * 150 + b * 29) >> 8;
          const w = lutW[L];
          if (w > 0) {
            if (w >= 1) {
              data[i] = lutR[L];
              data[i + 1] = lutG[L];
              data[i + 2] = lutB[L];
            } else {
              data[i] = (r * (1 - w) + lutR[L] * w) | 0;
              data[i + 1] = (g * (1 - w) + lutG[L] * w) | 0;
              data[i + 2] = (b * (1 - w) + lutB[L] * w) | 0;
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
        canvasColorCache.set(cacheKey, dataUrl);
        resolve(dataUrl);
      } catch (err) {
        console.warn('Canvas dynamic tint fallback failed, using original', err);
        resolve(imageSrc);
      }
    };
    img.onerror = () => resolve(imageSrc);
    img.src = imageSrc;
  });
}
