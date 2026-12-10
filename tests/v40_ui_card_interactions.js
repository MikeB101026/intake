const assert = require('assert');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cardCss = html.match(/\.card-actions \.btn\{[^}]+\}[\s\S]*?\.card-primary\{[^}]+\}/);
assert(cardCss, 'card action styles must define the main action target');
assert(/\.card-primary\{[^}]*min-height:52px/.test(cardCss[0]), 'main card action must be at least 52px tall');

const countChange = html.match(/const qty = e\.target\.closest\('\[data-act="lineqty-input"\]'\);([\s\S]*?)\n  const f = e\.target\.closest\('\[data-field\]'\)/);
assert(countChange, 'typed proof count change handler must exist');
assert(/qty\.blur\(\)/.test(countChange[1]), 'finish editing before the card rerenders');
assert(/setProof\(card\.dataset\.id/.test(countChange[1]), 'typed count must update proof through setProof');
assert(/contentsLine\(\{ item: p\[i\]\.line, qty: n \}\)/.test(countChange[1]), 'typed count must update the displayed line and total');
assert(/inputmode="numeric" data-act="lineqty-input"/.test(html), 'count field must use the numeric keyboard');

console.log('PASS v40_ui_card_interactions');
