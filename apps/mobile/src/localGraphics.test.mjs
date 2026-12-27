import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalGraphic } from './localGraphics.ts';

describe('offline local vector graphic generation', () => {
  it('creates a real SVG logo without network dependencies', () => {
    const result = createLocalGraphic('Generate a logo for NepGPT');
    assert.equal(result.format, 'logo');
    assert.match(result.filename, /nepgpt-nepgpt\.svg/);
    assert.match(result.svg, /^<svg /);
    assert.match(result.svg, /NepGPT/);
    assert.match(result.svg, /<path/);
  });

  it('creates poster and banner canvases with the right aspect ratios', () => {
    const poster = createLocalGraphic('Design a poster for science fair');
    const banner = createLocalGraphic('Make a banner for school');
    assert.equal(poster.format, 'poster');
    assert.deepEqual([poster.width, poster.height], [768, 1280]);
    assert.equal(banner.format, 'banner');
    assert.deepEqual([banner.width, banner.height], [1024, 576]);
  });

  it('escapes user text before inserting it into SVG markup', () => {
    const result = createLocalGraphic('Create a logo for "A&B <Labs>"');
    assert.match(result.svg, /A&amp;B &lt;Labs&gt;/);
    assert.doesNotMatch(result.svg, /<Labs>/);
  });

  it('is deterministic and rejects invalid prompts', () => {
    assert.equal(createLocalGraphic('Make an icon for study').svg, createLocalGraphic('Make an icon for study').svg);
    assert.throws(() => createLocalGraphic('  '), /Describe/);
    assert.throws(() => createLocalGraphic('x'.repeat(1201)), /1,200/);
  });
});
