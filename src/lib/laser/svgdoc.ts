import { f } from './geom';

/**
 * Laser-ready SVG document in millimetres.
 * Layer convention (matches common LightBurn / fiber-laser setups; confirm with the shop):
 *   cut      red   #FF0000, hairline (0.01 mm), closed paths
 *   engrave  black #000000, vector lines and filled dots
 *   emboss   blue  #0000FF, outlines for the embossing die / relief
 */
export interface Layer {
  id: 'cut' | 'engrave' | 'emboss' | 'guide';
  elements: string[];
}

const STYLE: Record<Layer['id'], string> = {
  cut: 'fill="none" stroke="#FF0000" stroke-width="0.01"',
  engrave: 'fill="none" stroke="#000000" stroke-width="0.12" stroke-linecap="round" stroke-linejoin="round"',
  emboss: 'fill="none" stroke="#0000FF" stroke-width="0.2"',
  guide: 'fill="none" stroke="#999999" stroke-width="0.05" stroke-dasharray="0.5 0.5"',
};

export function svgDocument(widthMm: number, heightMm: number, layers: Layer[], title = 'Invisible Thread'): string {
  const body = layers
    .filter((l) => l.elements.length)
    .map((l) => `  <g id="${l.id}" inkscape:groupmode="layer" inkscape:label="${l.id}" ${STYLE[l.id]}>\n    ${l.elements.join('\n    ')}\n  </g>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${f(widthMm)}mm" height="${f(heightMm)}mm" viewBox="0 0 ${f(widthMm)} ${f(heightMm)}">
  <title>${title}</title>
${body}
</svg>
`;
}

export function downloadSvg(svg: string, filename: string) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
