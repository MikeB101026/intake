const assert = require('assert');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
const has = (s, label) => assert(html.includes(s), `missing ${label}`);

// Keep the primary card action before camera/print and group the secondary actions under More.
const card = html.slice(html.indexOf('function cardHtml(b)'), html.indexOf('const sig = new Map()'));
assert(card.indexOf('card-primary') < card.indexOf('card-pair'));
assert(card.indexOf('card-pair') < card.indexOf('card-more'));
assert(card.indexOf('card-more') < card.indexOf('card-delete'));
has('<!-- ROWS job: put Undo update here. -->', 'Undo update slot');
has('data-act="printn"', 'numbered print action in More');
has("const notePhrases = ['Damaged box', 'Count by colour', 'Opened by customs']", 'note phrase chips');
has('data-act="lineqty-input"', 'editable proof count');
has('inputmode="numeric" data-act="lineqty-input"', 'numeric proof count keyboard');
has('setProof(card.dataset.id', 'proof count persistence');

// Main-screen controls and filters stay local to the selected day's cards.
has('id="phoneCamBtn"', 'bottom phone camera button');
has("$('#phoneCamBtn').addEventListener('click', () => $('#nativeCam').click())", 'bottom phone camera handler');
has("new ResizeObserver(sizeBottomBar).observe(bottomBar)", 'measured bottom bar');
has("style.setProperty('--bar-gap'", 'dynamic page bottom gap');
assert(css.includes('.bar-in{max-width:760px;margin:0 auto;display:flex;gap:10px;align-items:stretch;flex-wrap:wrap}'));
assert(css.includes('@media (max-width:360px){.bar .btn.primary{min-width:140px'));
has("id=" + '"dayChips"', 'day status chips');
has("id=" + '"daySearch"', 'day search field');
has('b.row.customer, b.row.tracking, b.row.shipper', 'customer, tracking and shipper search');
has("label: 'not in sheet', matches: ['wrong']", 'not-in-sheet status count');
has('list.slice(-30)', 'waiting thumbnails capped consistently');
has('data-photo="${esc(p.id)}"', 'waiting photo viewer action');
has('list.length - 30', 'waiting photo overflow marker');
has("b.lastPrintTotal", 'per-box numbered print default');
has('x.lastPrintTotal = n', 'per-box numbered print save');

// Settings, camera, and small controls preserve the agreed touch targets.
has('id="settingsEveryday"', 'everyday settings group');
has('id="settingsPrinting"', 'printing settings group');
has('id="devicesHeading"', 'devices settings heading');
has('id="settingsAdvanced"', 'folded advanced settings');
has("$('#settingsAdvanced').open = !S.cfg.token", 'connected advanced settings behavior');
assert(css.includes('.btn.small{min-height:44px'));
assert(css.includes('.card-actions .card-primary{min-height:52px'));
assert(css.includes('.note-phrases .btn{min-height:44px'));
assert(css.includes('.cam-bottom .side{min-height:48px'));
assert(css.includes('.cam-msg{position:relative;flex:none;background:#B3261E'));
assert(css.includes('.dev-row select,.tab-pick select{font:inherit;font-size:16px'));
assert(css.includes('.lb-bar button,.lb-tools button{min-height:44px'));
assert(css.includes('.lb-tools select{min-height:44px;font-size:16px'));

console.log('PASS v40_ui_controls');
