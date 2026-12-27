export type LocalGraphicFormat = 'logo' | 'poster' | 'banner' | 'icon' | 'general';

export type LocalGraphic = {
  svg: string;
  filename: string;
  format: LocalGraphicFormat;
  width: number;
  height: number;
};

const PALETTES = [
  { background: '#101827', primary: '#f8fafc', accent: '#38bdf8', muted: '#94a3b8' },
  { background: '#171322', primary: '#fff7ed', accent: '#fb7185', muted: '#c4b5fd' },
  { background: '#10231f', primary: '#f0fdf4', accent: '#34d399', muted: '#a7f3d0' },
  { background: '#211b12', primary: '#fffbeb', accent: '#fbbf24', muted: '#d6d3d1' },
];

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function inferFormat(prompt: string): LocalGraphicFormat {
  if (/\b(logo|brand mark|wordmark|monogram)\b/i.test(prompt)) return 'logo';
  if (/\b(poster|flyer|event graphic)\b/i.test(prompt)) return 'poster';
  if (/\b(banner|cover|header|thumbnail)\b/i.test(prompt)) return 'banner';
  if (/\b(app icon|icon)\b/i.test(prompt)) return 'icon';
  return 'general';
}

function extractBrand(prompt: string): string {
  const quoted = prompt.match(/["“]([^"”]{1,42})["”]/);
  if (quoted?.[1]) return quoted[1].trim();
  const named = prompt.match(/\b(?:logo|brand mark|wordmark|icon)\s+(?:for|of|named)\s+([\p{L}\p{N}][\p{L}\p{N} .&'-]{0,35})/iu);
  if (named?.[1]) return named[1].trim().replace(/[.!?,;:]+$/, '');
  const cleaned = prompt.replace(/\b(create|generate|make|design|draw|a|an|the|logo|brand|mark|wordmark|icon|for|of|showing|with|please)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 32) || 'NEPGPT';
}

export function createLocalGraphic(prompt: string): LocalGraphic {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  if (clean.length < 3) throw new Error('Describe the graphic you want to create.');
  if (clean.length > 1200) throw new Error('Graphic prompts must be 1,200 characters or fewer.');
  const format = inferFormat(clean);
  const palette = PALETTES[stableHash(clean) % PALETTES.length];
  const brand = escapeXml(extractBrand(clean));
  const description = escapeXml(clean.slice(0, 180));
  const width = format === 'poster' ? 768 : format === 'banner' ? 1024 : 1024;
  const height = format === 'poster' ? 1280 : format === 'banner' ? 576 : 1024;
  const center = width / 2;
  const emblem = format === 'icon'
    ? '<rect x="352" y="300" width="320" height="320" rx="86" fill="none" stroke="' + palette.accent + '" stroke-width="28"/><path d="M430 500 L500 570 L610 420" fill="none" stroke="' + palette.primary + '" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<circle cx="' + center + '" cy="390" r="142" fill="none" stroke="' + palette.accent + '" stroke-width="22"/><path d="M' + (center - 72) + ' 398 L' + (center - 12) + ' 458 L' + (center + 96) + ' 326" fill="none" stroke="' + palette.primary + '" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>';
  const titleY = format === 'poster' ? 820 : format === 'banner' ? 420 : 720;
  const subtitle = format === 'logo' || format === 'icon' ? 'IDENTITY • DESIGN • IDEAS' : description;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
    '<title>' + brand + ' — NepGPT offline vector design</title>' +
    '<desc>Locally generated vector graphic from prompt: ' + description + '</desc>' +
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + palette.background + '"/><stop offset="1" stop-color="#334155"/></linearGradient><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="' + palette.muted + '" stroke-opacity=".10"/></pattern></defs>' +
    '<rect width="100%" height="100%" fill="url(#bg)"/><rect width="100%" height="100%" fill="url(#grid)"/>' +
    '<circle cx="90%" cy="12%" r="180" fill="' + palette.accent + '" opacity=".10"/><circle cx="8%" cy="88%" r="210" fill="' + palette.accent + '" opacity=".08"/>' +
    emblem +
    '<text x="' + center + '" y="' + titleY + '" text-anchor="middle" fill="' + palette.primary + '" font-family="Arial, sans-serif" font-size="' + (brand.length > 18 ? 48 : 66) + '" font-weight="700" letter-spacing="2">' + brand + '</text>' +
    '<text x="' + center + '" y="' + (titleY + 58) + '" text-anchor="middle" fill="' + palette.muted + '" font-family="Arial, sans-serif" font-size="22" letter-spacing="4">' + subtitle + '</text>' +
    '<path d="M' + (center - 90) + ' ' + (height - 100) + ' H' + (center + 90) + '" stroke="' + palette.accent + '" stroke-width="5" stroke-linecap="round"/>' +
    '<text x="' + center + '" y="' + (height - 52) + '" text-anchor="middle" fill="' + palette.muted + '" font-family="Arial, sans-serif" font-size="15" letter-spacing="3">CREATED OFFLINE WITH NEPGPT</text></svg>';
  const slug = brand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'graphic';
  return { svg, filename: 'nepgpt-' + slug + '.svg', format, width, height };
}
