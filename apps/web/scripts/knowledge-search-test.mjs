import assert from 'node:assert/strict';
import { searchKnowledge } from '../lib/knowledge.ts';

// Retrieval regression checks use the real knowledge index and require no API keys.
const cases = [
  { query: 'Nepali matra and Devanagari vowels', expected: 'nepali-script-and-vowels' },
  { query: '日本語の文法と助詞を学びたい', expected: 'japanese-language-foundations' },
  { query: 'ひらがな カタカナ 漢字', expected: 'japanese-language-foundations' },
  { query: 'Japanese polite speech and keigo', expected: 'japanese-language-foundations' },
  { query: 'हिंदी व्याकरण और देवनागरी', expected: 'hindi-language-foundations' },
  { query: 'বাংলা ভাষা ও ব্যাকরণ', expected: 'bengali-language-foundations' },
  { query: '中文语法和汉字', expected: 'chinese-language-foundations' },
  { query: 'Mandarin tones and pinyin', expected: 'chinese-language-foundations' },
  { query: 'देवनागरी स्वर र मात्रा', expected: 'nepali-script-and-vowels' },
  { query: 'binary search algorithm complexity', expected: 'algorithms-and-data-structures' },
  { query: 'protect passwords and API keys', expected: 'cybersecurity-and-privacy-basics' },
  { query: 'English grammar and punctuation', expected: 'english-grammar-and-writing' },
  { query: 'debugging and regression testing', expected: 'software-testing-and-debugging' },
  { query: 'nepali matra vowel', expected: 'nepali-script-and-vowels' },
  { query: 'Nepali swor ra matra', expected: 'nepali-script-and-vowels' },
  { query: 'byanjan barakhari akshar', expected: 'nepali-script-and-vowels' },
  { query: 'solve a quadratic equation and explain algebra', expected: 'algebra-and-functions' },
  { query: 'Pythagorean theorem and trigonometry sine cosine', expected: 'geometry-and-trigonometry' },
  { query: 'mean median probability and sample bias', expected: 'statistics-and-probability' },
  { query: 'Newton second law force acceleration momentum', expected: 'physics-mechanics-and-energy' },
  { query: 'Ohms law voltage current parallel circuit', expected: 'electricity-and-waves' },
  { query: 'atoms ions covalent bonding balance reaction', expected: 'chemistry-atoms-bonds-and-reactions' },
  { query: 'moles molarity acid base pH stoichiometry', expected: 'chemistry-moles-and-acids' },
  { query: 'DNA genes cells natural selection evolution', expected: 'biology-cells-and-genetics' },
  { query: 'ecosystem food web photosynthesis biodiversity', expected: 'biology-ecology-and-human-systems' },
  { query: 'machine learning neural network overfitting training data', expected: 'computer-science-and-ai-foundations' },
  { query: 'primary source chronology historical interpretation', expected: 'history-method-and-civilizations' },
  { query: 'climate weather latitude longitude tectonic plates', expected: 'geography-earth-and-climate' },
  { query: 'economics supply demand opportunity cost GDP', expected: 'economics-supply-demand-and-markets' },
  { query: 'literary analysis metaphor theme essay evidence', expected: 'literature-reading-and-argument' },
  { query: 'engineering prototype constraints trade offs SI units', expected: 'engineering-design-and-units' },
];

for (const testCase of cases) {
  const results = searchKnowledge(testCase.query);
  assert.ok(results.length > 0, `Expected results for: ${testCase.query}`);
  assert.equal(
    results[0].id,
    testCase.expected,
    `Most relevant result for "${testCase.query}" should be ${testCase.expected}; got ${results[0].id}`,
  );
}

assert.ok(searchKnowledge('日本語の助詞は何ですか').some((doc) => doc.id === 'japanese-language-foundations'), 'Japanese sentence queries should retrieve Japanese language notes');
assert.ok(searchKnowledge('हिंदी में संज्ञा और क्रिया').some((doc) => doc.id === 'hindi-language-foundations'), 'Hindi queries should retrieve Hindi language notes');
assert.ok(searchKnowledge('বাংলা ব্যাকরণ কী').some((doc) => doc.id === 'bengali-language-foundations'), 'Bengali queries should retrieve Bengali language notes');
assert.ok(searchKnowledge('汉字和拼音').some((doc) => doc.id === 'chinese-language-foundations'), 'Chinese queries should retrieve Chinese language notes');
assert.deepEqual(searchKnowledge('   '), []);
assert.deepEqual(searchKnowledge('a'), [], 'single-letter Latin noise should not match every document');
assert.ok(searchKnowledge('अ').some((doc) => doc.id === 'nepali-script-and-vowels'), 'single-character Devanagari queries must remain searchable');
assert.equal(searchKnowledge('Nepali matra', 1).length, 1);
assert.equal(searchKnowledge('Nepali matra', 0).length, 0);

console.log(`PASS knowledge search ranking for ${cases.length} multilingual and technical queries`);
