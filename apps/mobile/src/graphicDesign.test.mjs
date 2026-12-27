import test from 'node:test';
import assert from 'node:assert/strict';
import { enhanceGraphicPrompt, getGraphicCanvas, isGraphicGenerationPrompt } from './graphicDesign.ts';

test('natural logo and graphic requests route to image generation from normal chat', () => {
  for (const prompt of ['generate a logo for NepGPT', 'create a poster for a music festival', 'design an Instagram story for a sale', 'draw an app icon']) {
    assert.equal(isGraphicGenerationPrompt(prompt), true, prompt);
  }
  assert.equal(isGraphicGenerationPrompt('explain how logos are designed'), false);
  assert.equal(isGraphicGenerationPrompt('write a business plan'), false);
});

test('graphic prompts receive professional art direction and requested canvas proportions', () => {
  const logo = enhanceGraphicPrompt('generate a logo for NepGPT');
  assert.match(logo, /brand identity mark/);
  assert.match(logo, /negative space/);
  assert.equal(getGraphicCanvas('generate a logo for NepGPT').format, 'square');
  assert.equal(getGraphicCanvas('create a poster for a festival').format, 'portrait');
  assert.equal(getGraphicCanvas('make a YouTube thumbnail').format, 'landscape');
});

test('explicitly requested text is preserved as exact design copy', () => {
  const prompt = enhanceGraphicPrompt('Create a poster, text: "NepGPT"');
  assert.match(prompt, /spell it exactly: "NepGPT"/);
});

test('graphic prompt enhancer rejects empty and oversized prompts', () => {
  assert.throws(() => enhanceGraphicPrompt('  '), /little more detail/);
  assert.throws(() => enhanceGraphicPrompt('x'.repeat(1201)), /1,200 characters/);
});
