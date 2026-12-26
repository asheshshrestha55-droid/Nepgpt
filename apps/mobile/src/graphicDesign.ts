export type GraphicCanvas = { width: number; height: number; format: 'square' | 'portrait' | 'landscape' };

const NEGATIVE_PROMPT = 'blurry, low resolution, pixelated, distorted layout, clutter, poor composition, unreadable text, misspelled words, gibberish letters, duplicated objects, watermark, signature, logo watermark, cropped subject, bad alignment';

const DESIGN_TYPES: Array<{ pattern: RegExp; label: string; direction: string; format: GraphicCanvas['format'] }> = [
  { pattern: /\b(logo|brand mark|brand identity|wordmark|monogram)\b/i, label: 'brand logo', direction: 'Create a memorable, scalable brand identity mark with a clean silhouette, balanced negative space, precise geometry, and a restrained professional palette. Present one centered primary logo, not a mockup sheet.', format: 'square' },
  { pattern: /\b(poster|event poster|concert poster|movie poster)\b/i, label: 'poster', direction: 'Design a striking editorial poster with a clear visual hierarchy, one dominant focal image, deliberate headline placement, supporting information zones, and print-ready margins.', format: 'portrait' },
  { pattern: /\b(flyer|leaflet|brochure|menu)\b/i, label: 'flyer or brochure', direction: 'Create a polished information layout with a strong headline, clear content blocks, readable hierarchy, aligned margins, and purposeful whitespace.', format: 'portrait' },
  { pattern: /\b(instagram story|story post|reel cover|phone wallpaper|mobile wallpaper)\b/i, label: 'vertical social graphic', direction: 'Create a vertical, mobile-first composition with a strong central focal point, large legible headline area, safe margins, and high contrast.', format: 'portrait' },
  { pattern: /\b(youtube thumbnail|thumbnail|channel banner|web banner|cover photo|header banner)\b/i, label: 'digital banner or thumbnail', direction: 'Create a landscape composition optimized for small-screen viewing, with one instantly readable focal subject, bold hierarchy, strong contrast, and safe text placement.', format: 'landscape' },
  { pattern: /\b(business card|visiting card)\b/i, label: 'business card', direction: 'Design a refined business-card layout with a clear name hierarchy, contact-detail zones, consistent alignment, restrained decoration, and generous safe margins.', format: 'landscape' },
  { pattern: /\b(infographic|data visual|information graphic)\b/i, label: 'infographic', direction: 'Build an easy-to-scan infographic with a clear title, grouped information, consistent iconography, simple visual comparisons, and an orderly reading path.', format: 'portrait' },
  { pattern: /\b(app icon|icon set|app logo)\b/i, label: 'app icon', direction: 'Create a distinctive app icon with a simple recognizable symbol, crisp edges, balanced padding, and strong contrast at small sizes. No device mockup.', format: 'square' },
  { pattern: /\b(t-shirt|shirt print|merch|sticker)\b/i, label: 'merchandise graphic', direction: 'Create a bold, clean, print-friendly graphic with a distinct silhouette, limited colors, and no product mockup unless requested.', format: 'square' },
];

export function getGraphicCanvas(prompt: string): GraphicCanvas {
  const type = DESIGN_TYPES.find(item => item.pattern.test(prompt));
  const format = type?.format ?? 'square';
  if (format === 'portrait') return { width: 512, height: 768, format };
  if (format === 'landscape') return { width: 768, height: 512, format };
  return { width: 512, height: 512, format };
}

export function enhanceGraphicPrompt(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  if (clean.length < 3) throw new Error('Describe the graphic you want in a little more detail.');
  if (clean.length > 1200) throw new Error('Graphic prompts must be 1,200 characters or fewer.');

  const type = DESIGN_TYPES.find(item => item.pattern.test(clean));
  const designDirection = type?.direction ?? 'Create a professionally art-directed graphic with a clear focal point, intentional composition, balanced spacing, coherent color palette, refined lighting or illustration style, and polished visual hierarchy.';
  const exactText = clean.match(/(?:text|headline|title|words|slogan|caption)\s*[:=]\s*["“]([^"”]{1,100})["”]/i);
  const textDirection = exactText
    ? ' Render this exact requested text prominently and spell it exactly: "' + exactText[1] + '". Do not add other words.'
    : ' Avoid decorative pseudo-text. Only include lettering if it is clearly requested; keep any lettering minimal and clean.';
  return [
    'Professional graphic design brief (' + (type?.label ?? 'custom graphic') + ').',
    designDirection,
    'User brief: ' + clean + '.',
    'Art direction: professional designer quality, intentional grid and alignment, clear hierarchy, balanced negative space, cohesive color theory, crisp edges, high detail, production-ready finish.',
    textDirection,
    'Composition should feel deliberate and finished, not like a random collage.',
    '### ' + NEGATIVE_PROMPT,
  ].join(' ');
}

export function isGraphicGenerationPrompt(prompt: string): boolean {
  const value = prompt.trim();
  if (!value) return false;
  return /\b(generate|create|make|draw|design|illustrate|produce|render)\b.{0,70}\b(logo|graphic|poster|flyer|banner|thumbnail|infographic|icon|illustration|wallpaper|sticker|cover art|social media post|business card|instagram story|story post|reel cover|social graphic)\b/i.test(value)
    || /\b(logo|poster|flyer|banner|thumbnail|infographic|app icon|illustration|wallpaper|sticker|cover art)\b.{0,50}\b(for|of|with|showing)\b/i.test(value);
}
