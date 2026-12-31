const covers = (range, code) => range.split(',').some(part => {
  const [from, to = from] = part.trim().slice(2).split('-').map(hex => parseInt(hex, 16));
  return code >= from && code <= to;
});

// fonts.load() fetches every family in a list. Go down the list only while
// some characters are still without a face.
async function faces(style, families, text) {
  let left = [...new Set(text)];
  for (const family of families.split(',')) {
    if (!left.length) return;
    const found = await document.fonts.load(style + family, left.join('')).catch(() => []);
    left = left.filter(ch => !found.some(face => covers(face.unicodeRange, ch.codePointAt(0))));
  }
}

// Draw text off screen and keep only its coverage. The worker turns that into
// feathers, so any font and any language works.
export async function ink(text, font, { size = 340, weight = '', style = '' } = {}) {
  const look = `${style} ${weight} ${size}px `.trimStart(), face = look + font;
  if (document.fonts) await faces(look, font, text);
  const canvas = document.createElement('canvas');
  let c = canvas.getContext('2d');
  c.font = face;
  const m = c.measureText(text), pad = Math.ceil(size * .06);
  const left = Math.ceil(m.actualBoundingBoxLeft), right = Math.ceil(m.actualBoundingBoxRight);
  const up = Math.ceil(m.actualBoundingBoxAscent), down = Math.ceil(m.actualBoundingBoxDescent);
  canvas.width = left + right + pad * 2;
  canvas.height = up + down + pad * 2;
  c = canvas.getContext('2d', { willReadFrequently: true });
  c.font = face;
  c.fillText(text, left + pad, up + pad);
  const pixels = c.getImageData(0, 0, canvas.width, canvas.height).data, data = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4 + 3];
  return { data, width: canvas.width, height: canvas.height, baseline: down + pad };
}
