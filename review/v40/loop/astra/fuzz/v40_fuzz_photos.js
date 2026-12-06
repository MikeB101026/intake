// INVARIANT FUZZER "PHOTO DURABILITY AND LINKS" (key: photos), round 8 (box codes). Finds bugs by RUNNING the app, not by
// reading it. Each seed (mulberry32) builds a random sequence of operator, office, other-phone and failure operations,
// runs it on the REAL app (index.html in Chromium) against the REAL backend code — backend/Code.gs v11 with box codes on
// (the main case), v11 deployed without setup() (WAIT) or the live v10 of git 258f790 (WAIT), and switches between them
// mid-run — over a fake sheet and a fake Drive, and checks every invariant after every step (and every backend write the
// moment it happens) against an oracle the harness keeps itself (lib_fuzz_photos.js): which photo (told by its picture
// size) it gave which box, what Drive really holds, which rows the sheet really has, who owns each and what each links.
// The oracle never looks at how the app binds a box to its row (box codes, cells): only at what it did and what is there.
//
// OPERATIONS  box (1-17 photos by QUICK CAM, PHONE CAMERA or gallery into the box in progress), finish, send (Looks good +
//   Send to sheet), camCard (+ Camera on a card, DONE or Close), lbRemove / lbMove / lbKind (the viewer), del (Delete box /
//   card), purge (8 days later; 1 or 2 taps), resend (Send as a new row), plan (repeat bar: mark as sent / Skip / Cancel),
//   decide (the operator answers a card that asks: Still this box / Not this box (also wrongly) / Keep row N / Attach to
//   row N / This is its row… / Send as a new row — as the box really is), barTap, expand, reload, kill (app killed mid
//   photo save or mid row write), race (a photo save held at the backend's door while more happens), moveRace (a row
//   inserted by hand inside the backend's write: MOVED), sync, wait (minutes pass; the WAIT ping), offline, net, drive,
//   loseAppend, idb, idbDrop,
//   the office: officeDelete (NO_ROW), officeInsert, officeEdit (CHECK on a weak box), officeRedate, officeClear (whole
//   row or A:G: CLEARED), officeClearLinks (link cells cleared after a save), officeMove (drag), officeCutRow, officeCutCells
//   (A:H moved, code left behind: CLEARED + hint), officeCopy (TWO_ROWS), officeSort, officeRetype (deleted by mistake and
//   typed in again), officeOverwrite (another package typed over it), officeBK (the hidden code typed over: BAD_STAMP /
//   NO_ROW), officeType,
//   the other phone (its own device code): otherAppend (v40 or v39; look-alikes too), otherLink (photosId on v11 with codes,
//   or v39's whole-set save), otherClaim (its typed card attaches a row with no code: maybe this phone's WAIT-era row),
//   deploy (v10 / v11 without setup / setup() run: WAIT -> codes on with photos waiting, rollback and back), legacy (a box
//   the old app v39 left on this phone), heal.
//   Added by the audit (round 8): purge with a sheet change between its two taps (split: the office deletes, overwrites,
//   empties, retypes, cuts or moves the row of a saved box and the sheet check sees it before the second tap), claimRace
//   (a claim — a typed card's first photo, Not this box, Keep row N, Attach — with a row inserted, or the one above deleted,
//   by hand inside the backend's write), moveRace also with a row deleted above, officeRefill (another package typed into
//   a row the office emptied, the box's code and links still on it), officeOverwrite of another phone's row while photos
//   shot here for its card still wait, a lost send answer followed by the office typing over / emptying that row, and a
//   card answered from what it showed at the last sheet check (decide stale: its [Attach to row N] hint after rows moved).
// INVARIANTS  see INVARIANTS in lib_fuzz_photos.js (printed with their counts). Every write is judged when it happens —
//   also one with a hand edit inside it: answered as done it is judged on the sheet as the edit left it (MOVED must be
//   said), answered MOVED it is still judged for code-taken (another box's code never comes off a row).
// ENV  FUZZ_SEEDS=1,2,3  FUZZ_STEPS=n  FUZZ_BACKEND=v11|v11off|v10|all (all, the default: by seed — seed%4 0: v10, 1: v11
//      deployed without setup, 2-3: v11 with codes; WAIT starts switch to codes on mid-run, every third v11 seed rolls back)
//      FUZZ_SWAP=0|1 (switches off / on)  FUZZ_REPLAY=<file> (run a saved list exactly; FUZZ_REPLAY_BACKEND overrides its
//      backend)  FUZZ_SHRINK_MS (time for shrinking; 0: none)  FUZZ_KEEP_GOING=1 (all seeds, then exit 1)
//      FUZZ_SKIP=inv,inv (mute invariants)  FUZZ_EXTRA=stale-link,drive-dup,v39-replace  FUZZ_OPS_OFF=op,op
//      FUZZ_NO_TWINS=1  FUZZ_NO_OWN_DELETE=1  FUZZ_TRACE=1  FUZZ_DEBUG=1  FUZZ_MAX_MS (a cap on the whole run)
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./lib_fuzz_photos.js');
const NAME = F.NAME, env = process.env;
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
// the default run: one seed per backend start — v11 with codes (a purge, NO_ROW, Still this box), v10 then setup() run
// (codes on with photos waiting, Attach), v11 without setup then setup() run
const DEFAULT_SEEDS = [7118, 7112, 7109], DEFAULT_STEPS = 24;
const CUSTOMERS = ['ACME CO', 'BAKER LTD', 'CORAL INC'];

/* ---------- the generator: weighted operations, chosen from what the oracle and the screen show now ---------- */
function makeGen(seed, cfg) {
  const R = F.mulberry32(seed), st = { photoN: 0, entN: 0, forN: 0, failAge: 0, last: '', legacyN: 0, shifted: [], trap: null, offN: 0, bulk: 0 };
  // a third of the seeds: the office has a long backlog typed in (many "typed in sheet" cards: the sheet check takes long)
  const bulky = seed % 3 === 1;
  const int = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[Math.floor(R() * a.length)];
  const spec = (kind, label) => { const n = st.photoN++; return Object.assign({ n, w: 200 + (n % 150) * 2, h: 150 + Math.floor(n / 150) * 2, kind }, label ? { label } : {}); };
  const tba = k => 'TBA' + String(700000000000 + (seed % 100000) * 1000 + k);
  // a box's label: a real number (Amazon), a vendor delivery with no number, or a freight pallet with its BOL
  const newLabel = no => { const x = R(), kind = x < 0.45 ? 'num' : x < 0.75 ? 'vendor' : 'bol';
    return { customer: pick(CUSTOMERS), tracking: kind === 'num' ? tba(no) : kind === 'vendor' ? 'DELIVERED BY XPO' : 'DELIVERED BY XPO BOL: ' + (55440000 + (seed % 1000) * 100 + no), weight: String(10 + no), shipper: kind === 'num' ? 'AMAZON' : 'XPO' }; };
  return async function gen(W) {
    const v = await W.view(), L = W.last, sheet = L.sheet, ids = W.ids;
    const all = [...W.ents.values()], rowsOf = e => W.rowsOf(e.key, sheet);
    const own = all.filter(e => e.kind === 'own' && !e.deleted && e.appId && v.cards[e.appId]);
    const curKey = v.cur ? W.appToEnt.get(v.cur) : null;
    const fin = own.filter(e => e.key !== curKey), sent = own.filter(e => rowsOf(e).length), unsent = fin.filter(e => !rowsOf(e).length);
    // (another phone's card whose row the office typed another package over shows that package now: never shot on again)
    const foreign = all.filter(e => e.kind === 'foreign'), fCards = foreign.filter(e => e.appId && v.cards[e.appId] && e.overwrittenAt == null), fRows = foreign.filter(e => rowsOf(e).length);
    const photosOf = e => W.entPhotos(e.key, ['kept', 'drive']).filter(P => L.onPhone.has(P.dims));
    const lbEnts = [...own, ...fCards].filter(e => photosOf(e).length);
    const linkedIds = e => rowsOf(e).flatMap(x => sheet.get(x.r).links.map(l => W.dimsOfFile(l.id)));
    const unlinked = sent.filter(e => { const ds = linkedIds(e); return W.entPhotos(e.key).some(P => !ds.includes(P.dims)); });
    const linkedSent = sent.filter(e => linkedIds(e).length);
    const lost = all.filter(e => e.kind === 'own' && !e.deleted && !rowsOf(e).length && e.appId && v.cards[e.appId] && v.cards[e.appId].st === 'wrong' && !e.twinned);
    const rowEnts = all.filter(e => rowsOf(e).length), wrong = own.filter(e => v.cards[e.appId].st === 'wrong');
    const asking = [...own, ...fCards].filter(e => (v.cards[e.appId].bad || []).length);
    const labelOf = e => W.labelOf(e);
    const failing = W.offline || W.net !== 'ok' || W.drive !== 'ok' || W.idb !== '';
    st.failAge = failing ? st.failAge + 1 : 0;
    const fix = st.failAge > 3 ? 3 : 1, afterSheet = /^(office|other)/.test(st.last);
    const c = [], add = (w, f) => { if (w > 0) c.push([w, f]); };
    const boxOp = () => {
      if (curKey) return { op: 'box', via: pick(['gallery', 'quick', 'phone']), ent: curKey, photos: Array.from({ length: int(1, 3) }, () => spec('item')), end: pick(['finish', 'finish', 'none']) };
      const no = st.entN++, via = pick(['gallery', 'gallery', 'quick', 'quick', 'phone']);
      const n = via === 'phone' ? int(1, 3) : R() < 0.5 ? int(1, 4) : R() < 0.5 ? int(5, 9) : int(14, 17);
      const photos = [spec('label', newLabel(no))]; for (let i = 1; i < n; i++) photos.push(spec(i === 1 && R() < 0.08 ? 'label' : 'item'));
      if (photos[1] && photos[1].kind === 'label') photos[1].label = photos[0].label;
      return { op: 'box', via, ent: 'E' + no, photos, end: via === 'quick' ? pick(['done', 'done', 'done', 'close', 'next']) : (R() < 0.7 ? 'finish' : 'none') };
    };
    const camOp = e => ({ op: 'camCard', ent: e.key, photos: Array.from({ length: R() < 0.85 ? int(1, 3) : int(4, 6) }, () => spec('item')), end: R() < 0.7 ? 'done' : 'close' });
    const otherCells = (k, L0) => { const t0 = L0 ? L0.tracking : '', bol = /BOL/.test(t0), weak = L0 ? /^DELIVERED/.test(t0) : R() < 0.4;
      return { bol, cells: [L0 ? L0.customer : pick(CUSTOMERS), bol ? t0 : weak ? 'DELIVERED BY XPO' : tba(900 + k), '1', String(200 + k * 7), weak ? 'XPO' : 'AMAZON', 'NO INVOICE', `CHAIRS ${k} (1 TOTAL)`] }; };
    // another phone's row, or one typed at the desk: often a look-alike of one of this phone's boxes (same customer;
    // the same vendor text; for a pallet the same BOL, which only the office can type in: the backend refuses a repeat)
    const otherAppend = twin => {
      const k = st.forN++, { bol, cells } = otherCells(k, twin && labelOf(twin));
      if (twin) twin.twinned = true;
      return Object.assign({ op: bol || R() < 0.2 ? 'officeType' : 'otherAppend', ent: 'F' + k, cells, style: R() < 0.8 ? 'v40' : 'v39' }, twin ? { twinOf: twin.key } : {});
    };
    add(v.plan ? 40 : 0, () => ({ op: 'plan', choice: pick(['adopt', 'adopt', 'skip', 'cancel']) }));
    add(curKey ? 5 : own.length ? 15 : 90, boxOp);                       // (an empty phone: mostly a first box)
    add(curKey ? 9 : 0, () => ({ op: 'finish' }));
    const waiting = unsent.filter(e => W.hasLabel(e.key) && ['check', 'ready', 'error', 'unread'].includes(v.cards[e.appId].st));      // (a vendor delivery with no number always waits on Check)
    add(waiting.length ? 12 : 0, () => ({ op: 'send', ent: pick(waiting).key }));
    add(sent.length ? 9 : 0, () => camOp(pick(sent)));
    add(unsent.length ? 2 : 0, () => camOp(pick(unsent)));
    add(fCards.length ? 4 : 0, () => camOp(pick(fCards)));
    add(lbEnts.length ? 5 : 0, () => ({ op: 'lbRemove', photo: pick(photosOf(pick(lbEnts))).n, taps: R() < 0.8 ? 2 : 1 }));
    add(lbEnts.length ? 3 : 0, () => { const e = pick(lbEnts), P = pick(photosOf(e)), to = unsent.filter(x => x.key !== e.key); return { op: 'lbMove', photo: P.n, to: to.length && R() < 0.6 ? pick(to).key : 'new', newEnt: 'M' + st.entN++ }; });
    add(lbEnts.length ? 2 : 0, () => ({ op: 'lbKind', photo: pick(photosOf(pick(lbEnts))).n }));
    add(fin.length + fCards.length ? 3 : 0, () => ({ op: 'del', ent: pick([...fin, ...fCards]).key, taps: R() < 0.75 ? 2 : 1 }));
    // the purge: more often right after something that may leave a photo unlinked (an answer on a card, links cleared)
    const purgeW = (/^(resend|decide|officeClearLinks|officeRetype|officeCutCells|officeCopy|officeDelete|officeClear|cardEdit|moveRace)$/.test(st.last) ? 2 : 1) * (linkedSent.length ? 9 : 3);
    add(sent.length ? purgeW : 0, () => ({ op: 'purge', taps: R() < 0.85 ? 2 : 1, fresh: R() < 0.5 }));
    // ... and with the office changing a saved box's row between its two taps, the app's sheet check seeing it before the
    // second tap (the second tap deletes only what is safe then)
    add(linkedSent.length ? 4 : 0, () => { const e = pick(linkedSent), k = st.forN++, how = pick(['officeDelete', 'officeOverwrite', 'officeClear', 'officeRetype', 'officeCutCells', 'officeInsert', 'officeEdit']);
      return { op: 'purge', taps: 2, fresh: R() < 0.5, split: [{ op: how, ent: e.key, newEnt: 'O' + k, cells: otherCells(k, null).cells, cols: R() < 0.5 ? 'AG' : 'all', weight: int(100, 900) }, { op: 'sync' }] }; });
    add(wrong.length ? 6 : 0, () => ({ op: 'resend', ent: pick(wrong).key }));
    add(asking.length ? 16 : 0, () => ({ op: 'decide', ent: pick(asking).key, how: pick(['keep', 'office']), wrong: R() < 0.12, resend: R() < 0.4 }));
    // a card read before rows were moved by hand, answered with no sheet check in between (its hint names a row number)
    add(asking.length && /^office(Insert|Delete|Move|Sort)$/.test(st.last) ? 10 : 0, () => ({ op: 'decide', ent: pick(asking).key, how: 'keep', stale: true, wrong: false, resend: false }));
    add(4, () => ({ op: 'reload' }));
    // the operator fixes the weight on a card (a gone card then shows its buttons: Attach, Send as a new row)
    add(sent.length ? (wrong.length ? 6 : 2) : 0, () => ({ op: 'cardEdit', ent: pick(wrong.length && R() < 0.7 ? wrong : sent).key, weight: int(20, 99) }));
    add(sent.length ? 3 : 0, () => ({ op: 'kill', what: 'photos', ent: pick(sent).key, photos: [spec('item')], processed: R() < 0.5 }));
    // while a photo save of a box is on its way: more shots on it, a photo of it removed or moved, its row moved or
    // changed by hand and seen by the sheet check, a purge, the box deleted
    add(sent.length ? 5 : 0, () => { const e = pick(sent), ph = photosOf(e), x = R();
      const then = x < 0.25 || !ph.length ? [camOp(e)] : x < 0.42 ? [{ op: 'lbRemove', photo: pick(ph).n, taps: 2 }] : x < 0.52 ? [{ op: 'lbMove', photo: pick(ph).n, to: 'new', newEnt: 'M' + st.entN++ }]
        : x < 0.62 ? [Object.assign({ op: pick(['officeInsert', 'officeEdit', 'officeCopy', 'officeCutCells', 'officeMove', 'officeOverwrite']), ent: e.key, weight: int(100, 900), to: 'end' }, (k => ({ newEnt: 'O' + k, cells: otherCells(k, null).cells }))(st.forN++)), { op: 'sync' }]
        : x < 0.72 ? [{ op: 'officeClearLinks', ent: e.key, all: true }, { op: 'purge', taps: 2 }] : x < 0.9 ? [{ op: 'purge', taps: 2 }] : [{ op: 'del', ent: e.key, taps: 2 }];
      return { op: 'race', ent: e.key, photos: [spec('item')], then }; });
    add(sent.length && ids ? 2 : 0, () => ({ op: 'moveRace', ent: pick(sent).key, photos: [spec('item')], edit: pick(['insert', 'insert', 'deleteAbove', 'insertAbove']) }));
    add(waiting.length ? 2 : 0, () => ({ op: 'kill', what: 'append', ent: pick(waiting).key, processed: R() < 0.6 }));
    add(afterSheet ? 22 : 8, () => ({ op: 'sync' }));
    add(ids ? 4 : 7, () => ({ op: 'wait', min: pick([3, 5, 20, 70]) }));
    add(W.offline ? 8 * fix : 2, () => ({ op: 'offline', on: !W.offline }));
    add(W.net !== 'ok' ? 6 * fix : 3, () => ({ op: 'net', mode: W.net !== 'ok' ? 'ok' : pick(['drop', 'lost']) }));
    add(W.drive !== 'ok' ? 6 * fix : 2, () => (W.drive !== 'ok' ? { op: 'drive', mode: 'ok' } : R() < 0.5 ? { op: 'drive', mode: 'down' } : { op: 'drive', mode: 'failAt', k: int(1, 4) }));
    add(W.idb ? 8 * fix : 2, () => (W.idb ? { op: 'idb', mode: '' } : { op: 'idb', mode: pick(['photos', 'photos', 'all']), style: pick(['throw', 'abort']) }));
    add(1, () => ({ op: 'idbDrop', n: pick([1, 1, 2]) }));
    add(1, () => ({ op: 'loseAppend' }));
    add(v.bar ? 4 : 0, () => ({ op: 'barTap' }));
    add(fCards.length + fin.length ? 2 : 0, () => ({ op: 'expand', ent: pick([...fCards, ...fCards, ...fin]).key }));
    /* ----- the office ----- */
    const rowNo = e => { const r = rowsOf(e); return r.length ? r[r.length - 1].r : 0; }, below = (e, incl) => sent.filter(x => x.key !== e.key || incl).filter(x => rowNo(x) >= rowNo(e) + (incl ? 0 : 1)).map(x => x.key);
    const shifted = st.shifted.map(k => W.ent(k)).filter(e => e && sent.includes(e));
    add(/^office(Insert|Delete|Move|Sort|Copy)$/.test(st.last) && shifted.length ? 16 : 0, () => camOp(pick(shifted)));       // (before any sheet check)
    const delEnts = cfg.noOwnDelete ? rowEnts.filter(e => e.kind === 'foreign') : rowEnts, delUn = cfg.noOwnDelete ? [] : unlinked;
    add(delEnts.length ? 3 + (delUn.length ? 4 : 0) : 0, () => { const e = delUn.length && R() < 0.7 ? pick(delUn) : pick(delEnts); st.shifted = below(e, false); return { op: 'officeDelete', ent: e.key }; });
    add(rowEnts.length ? 3 : 0, () => { const e = pick(rowEnts); st.shifted = below(e, true); return { op: 'officeInsert', ent: e.key }; });
    add(rowEnts.length ? 2 : 0, () => { const e = pick(rowEnts); st.shifted = sent.map(x => x.key); return { op: 'officeMove', ent: e.key, to: pick(['top', 'end', 'down']), by: int(1, 3) }; });
    add(sent.length ? 1 : 0, () => ({ op: 'officeCutRow', ent: pick(sent).key }));
    add(sent.length ? (ids ? 3 : 1) : 0, () => ({ op: 'officeCutCells', ent: pick(sent).key }));
    add(sent.length ? (ids ? 3 : 1) : 0, () => { const e = pick(sent); st.shifted = below(e, false); return { op: 'officeCopy', ent: e.key }; });
    add(rowEnts.length > 1 ? 2 : 0, () => { st.shifted = sent.map(x => x.key); return Object.assign({ op: 'officeSort' }, R() < 0.35 ? { cols: 8 } : {}); });
    add(sent.length ? (ids ? 3 : 1) : 0, () => ({ op: 'officeRetype', ent: pick(linkedSent.length && R() < 0.7 ? linkedSent : sent).key }));
    add(sent.length ? 3 : 0, () => { const k = st.forN++, e = pick(sent), { cells } = otherCells(k, null); st.over = e.key; return { op: 'officeOverwrite', ent: e.key, newEnt: 'O' + k, cells }; });
    // another phone's row typed over while photos shot here for its card still wait to be saved (no signal, Drive down):
    // they must not go to the package that row holds now
    const fWait = fCards.filter(e => rowsOf(e).length && W.entPhotos(e.key).some(P => !P.foreign && !linkedIds(e).includes(P.dims)));
    add(fWait.length ? (failing ? 8 : 3) : 0, () => { const k = st.forN++, e = pick(fWait), { cells } = otherCells(k, null); st.over = e.key; return { op: 'officeOverwrite', ent: e.key, newEnt: 'O' + k, cells }; });
    // (a photo shot on that box before any sheet check: does it go to the row another package now holds?)
    const over = st.last === 'officeOverwrite' && st.over ? W.ent(st.over) : null;
    add(over && own.includes(over) ? 30 : 0, () => camOp(over));
    // a box whose send's answer was lost (the phone doesn't know its row yet): the office types another package over that
    // row, or empties it (and then types one into it), before the phone hears of it (stage-1 again_no_gate)
    const lostE = [...W.lostEnts].map(k => W.ent(k)).filter(e => e && !e.lostDone && rowsOf(e).length);
    add(lostE.length ? 10 : 0, () => { const e = pick(lostE), k = st.forN++, { cells } = otherCells(k, null); e.lostDone = true; st.over = e.key; return R() < 0.5 ? { op: 'officeOverwrite', ent: e.key, newEnt: 'O' + k, cells } : { op: 'officeClear', ent: e.key, cols: 'AG' }; });
    // another package typed into a row the office emptied (the box's code, maybe its links, still on it)
    const husks = all.filter(e => e.kind === 'own' && [...W.rowTag.entries()].some(([r, t]) => t.husk && t.ent === e.key && !(sheet.get(r) && sheet.get(r).cells.slice(0, 7).some(Boolean))));
    add(husks.length ? (/^office(Clear|CutCells)$/.test(st.last) ? 14 : 2) : 0, () => { const k = st.forN++, { cells } = otherCells(k, null); return { op: 'officeRefill', ent: pick(husks).key, newEnt: 'O' + k, cells }; });
    add(linkedSent.length ? 4 : 0, () => ({ op: 'officeClearLinks', ent: pick(linkedSent).key, all: R() < 0.6, k: int(0, 14) }));
    add(sent.length ? 1 : 0, () => ({ op: 'officeBK', ent: pick(sent).key, style: R() < 0.75 ? 'cut' : 'own' }));
    // A box whose tracking can't tell its row (a vendor's name, a BOL) right below a row with the same tracking text: a
    // blank row inserted above the pair moves both down one, and a photo save before the next sheet check.
    const atRow = new Map(rowEnts.map(e => [rowNo(e), e])), trk = e => (e.kind === 'foreign' ? (e.cells || [])[1] : (labelOf(e) || {}).tracking) || '';
    const same = (a, b) => !!a && !!b && a.key !== b.key && !!trk(a) && !/^TBA/.test(trk(a)) && trk(a) === trk(b);
    const traps = sent.filter(e => same(e, atRow.get(rowNo(e) - 1))), others = e => rowEnts.filter(x => x.kind === 'foreign' && rowNo(x) < rowNo(e));
    const trapsDown = sent.filter(e => same(e, atRow.get(rowNo(e) + 1)) && others(e).length);
    add(traps.length ? 8 : 0, () => { const a = pick(traps), up = atRow.get(rowNo(a) - 1); st.trap = a.key; st.shifted = below(up, true); return { op: 'officeInsert', ent: up.key }; });
    add(trapsDown.length ? 8 : 0, () => { const a = pick(trapsDown), gone = pick(others(a)); st.trap = a.key; st.shifted = below(gone, false); return { op: 'officeDelete', ent: gone.key }; });
    const trapped = /^office(Insert|Delete)$/.test(st.last) && st.trap ? W.ent(st.trap) : null; if (!/^office(Insert|Delete)$/.test(st.last)) st.trap = null;
    add(trapped && sent.includes(trapped) ? 200 : 0, () => { st.trap = null; return camOp(trapped); });
    const firstRow = rowEnts.slice().sort((a, b) => rowNo(a) - rowNo(b))[0], firstOwn = firstRow && sent.includes(firstRow) ? firstRow : null;
    add(firstOwn ? 2 : 0, () => ({ op: 'officeRedate', ent: firstOwn.key }));
    add(rowEnts.length ? 3 : 0, () => ({ op: 'officeEdit', ent: pick(rowEnts).key, weight: int(100, 900) }));
    add(sent.length ? 1 : 0, () => ({ op: 'officeRedate', ent: pick(sent).key }));
    add(rowEnts.length ? 2 : 0, () => ({ op: 'officeClear', ent: (firstOwn && R() < 0.5 ? firstOwn : pick(rowEnts)).key, cols: R() < 0.5 ? 'AG' : 'all' }));
    const twins = !cfg.noTwins;                                    // FUZZ_NO_TWINS=1: no look-alike rows of this phone's boxes
    add(3 + (twins && lost.length ? 8 : 0), () => otherAppend(!twins ? null : lost.length && R() < 0.85 ? pick(lost) : own.length && R() < 0.4 ? pick(own) : null));
    // a vendor's deliveries come one after another: another phone (or the desk) logs one of ANOTHER customer just before
    // this phone sends its own — two rows with the same tracking text, one above the other (no look-alike: 3 fields differ)
    const vend = [...(curKey && W.ent(curKey) ? [W.ent(curKey)] : []), ...waiting].filter(e => !e.neighboured && /^DELIVERED BY XPO$/.test((labelOf(e) || {}).tracking || ''));
    const lastNo = Math.max(0, ...rowEnts.map(rowNo)), vendLast = sent.filter(e => !e.neighboured && rowNo(e) === lastNo && /^DELIVERED BY XPO$/.test(trk(e)));
    add(vend.length ? 6 : vendLast.length ? 6 : 0, () => { const e = pick(vend.length ? vend : vendLast), l = labelOf(e), k = st.forN++; e.neighboured = true;
      return { op: R() < 0.3 ? 'officeType' : 'otherAppend', ent: 'F' + k, cells: [pick(CUSTOMERS.filter(c => c !== l.customer)), l.tracking, '1', String(300 + k * 3), 'XPO', 'NO INVOICE', `TABLES ${k} (1 TOTAL)`], style: 'v40' }; });
    const pRows = fRows.filter(e => !e.office);
    add(pRows.length ? 4 : 0, () => { const e = pick(pRows), has = (e.mine || []).length; return { op: 'otherLink', ent: e.key, photos: has ? [spec('item')] : [spec('label'), ...(R() < 0.5 ? [spec('item')] : [])], style: R() < 0.75 ? 'v40' : 'v39' }; });
    // the other phone's typed card attaches a row with no code (this phone's rows sent below codes among them)
    const uncoded = ids ? rowEnts.filter(e => { const r = rowNo(e); return r && sheet.get(r) && !sheet.get(r).bk; }) : [];
    add(uncoded.length ? (uncoded.some(e => e.kind === 'own') ? (st.last === 'deploy' ? 14 : 3) : 1) : 0, () => Object.assign({ op: 'otherClaim', k: int(0, 9), photo: spec('item') }, ids && R() < 0.35 ? { edit: pick(['insert', 'deleteAbove', 'insertAbove']) } : {}));
    // a claim (a typed card's first photo: attach; Not this box: release; Keep row N: keep; Attach…) while the office inserts
    // a row, or deletes the one above, inside the backend's write
    const typedFree = ids ? fCards.filter(e => e.office && rowNo(e) && sheet.get(rowNo(e)) && !sheet.get(rowNo(e)).bk) : [];
    add(typedFree.length ? 5 : 0, () => ({ op: 'claimRace', edit: pick(['insert', 'deleteAbove', 'insertAbove']), then: camOp(pick(typedFree)) }));
    add(ids && asking.length ? 4 : 0, () => ({ op: 'claimRace', edit: pick(['insert', 'deleteAbove', 'insertAbove']), then: { op: 'decide', ent: pick(asking).key, how: 'keep', wrong: R() < 0.3, resend: false } }));
    // the desk's backlog, and + Camera on one of its typed cards while the sheet check that sees an insert runs
    add(bulky && !st.bulk && st.photoN > 3 ? 3 : 0, () => { st.bulk++; return { op: 'officeBulk', k: st.forN++, n: 60 }; });
    const typedCards = fCards.filter(e => e.office);
    add(st.bulk && typedCards.length ? 6 : 0, () => { const k = st.forN++; return { op: 'camSync', ent: pick(typedCards).key, photo: spec('item'), weight: int(100, 900), newEnt: 'B' + k, cells: ['FORGOTTEN ' + k, '1Z999AA19' + String(100000000 + k), '1', '2', 'UPS', 'NO INVOICE', 'KETTLE (1 TOTAL)'] }; });
    add(st.last === 'resend' ? 12 : 1, () => ({ op: 'heal' }));                    // (after "Send as a new row": does the new row get the photos?)
    // the backend deployed (WAIT -> codes on, with photos waiting) or rolled back while the phone stays open
    const waitPhotos = !ids && sent.some(e => W.entPhotos(e.key).length);
    add(cfg.swap ? (waitPhotos ? 10 : !ids ? 3 : 2) : 0, () => ({ op: 'deploy', to: W.mode === 'v10' ? pick(['v11', 'v11', 'v11off']) : W.mode === 'v11off' ? pick(['v11', 'v11', 'v10']) : 'v10' }));
    // a box the old app (v39) left on this phone: up to 17 photos, its save done or cut off, maybe late "+ Camera" shots
    add(st.legacyN < 2 ? 2 : 0, () => { const no = st.entN++, n = R() < 0.6 ? int(2, 6) : int(15, 17), late = R() < 0.35 ? int(1, 2) : 0; st.legacyN++;
      return { op: 'legacy', ent: 'L' + no, photos: [spec('label', newLabel(no)), ...Array.from({ length: n - 1 + late }, () => spec('item'))], late, saved: R() < 0.8 }; });
    // another phone logged the same package first (the same tracking number as a box waiting here)
    const numbered = waiting.filter(e => { const l = labelOf(e); return l && /^TBA/.test(l.tracking); });
    add(twins && numbered.length ? 2 : 0, () => { const e = pick(numbered), l = labelOf(e), k = st.forN++; return { op: 'otherAppend', ent: 'F' + k, cells: [l.customer, l.tracking, '1', l.weight, l.shipper, 'NO INVOICE', `CHAIRS ${k} (1 TOTAL)`], twinOf: e.key, style: 'v40' }; });
    let x = R() * c.reduce((s, y) => s + y[0], 0), op = null;
    for (const [w, f] of c) { x -= w; if (x <= 0) { op = f(); break; } }
    if (!op) op = c[c.length - 1][1]();
    st.last = op.op;
    return op;
  };
}

/* ---------- shrinking: delta debugging, each candidate replayed on a fresh phone and backend ---------- */
async function shrink(sess, cfg, ops, v, opts, budget) {
  const t0 = Date.now(), left = () => budget - (Date.now() - t0);
  let cur = ops.slice(0, Math.min(ops.length, v.step + 1)), best = v, runs = 0, n = 2;
  const fails = async cand => { runs++; const r = await F.runList(sess, cfg, cand, opts); return r.violation && r.violation.inv === v.inv ? r.violation : null; };
  const cut = (cand, got) => cand.slice(0, Math.min(cand.length, got.step + 1));
  while (cur.length >= 2 && left() > 0) {
    const size = Math.ceil(cur.length / n); let smaller = false;
    for (let i = 0; i < cur.length && left() > 0; i += size) {
      const cand = cur.slice(0, i).concat(cur.slice(i + size)); if (!cand.length) continue;
      const got = await fails(cand);
      if (got) { cur = cut(cand, got); best = got; n = Math.max(n - 1, 2); smaller = true; break; }
    }
    if (!smaller) { if (n >= cur.length) break; n = Math.min(cur.length, n * 2); }
  }
  for (let i = 0; i < cur.length && left() > 0; i++) {            // then: fewer photos in what is left (a label and one photo, or one shot)
    for (const k of [1, 2, 4]) {
      const o = cur[i]; if (!o || !Array.isArray(o.photos) || o.photos.length <= k || left() <= 0) break;
      const cand = cur.slice(); cand[i] = Object.assign({}, o, { photos: o.photos.slice(0, k) }, o.late ? { late: Math.min(o.late, k - 1) } : {});
      const got = await fails(cand);
      if (got) { cur = cut(cand, got); best = got; break; }
    }
  }
  return { ops: cur, violation: best, runs, done: left() > 0, ms: Date.now() - t0 };
}

// the round-8 situations a seed reached (so a seed list can be picked that covers them)
const seedNote = W => { const st = W.stats, d = st.decisions || {}, x = [['purges', W.opRan.purge || 0], ['split', st.splitPurges], ['claimRace', st.claimRaceHits || 0], ['moveRace', st.moveRaces || 0], ['refill', st.refills], ['keep', st.keptOnly], ['stale', d['attach-hint-stale'] || 0], ['answers', Object.values(d).reduce((a, b) => a + b, 0)], ['left', st.left], ['writes', st.writes], ['refusals', Object.values(st.refusals).reduce((a, b) => a + b, 0)]].filter(y => y[1]);
  return x.length ? ' — ' + x.map(y => y[0] + ' ' + y[1]).join(', ') : ''; };
const merge = (into, from) => { for (const k of Object.keys(from)) into[k] = (into[k] || 0) + from[k]; };
(async () => {
  const started = Date.now();
  const custom = !!(env.FUZZ_SEEDS || env.FUZZ_STEPS || env.FUZZ_REPLAY);
  const seeds = env.FUZZ_SEEDS ? list(env.FUZZ_SEEDS).map(Number).filter(Number.isFinite) : DEFAULT_SEEDS;
  const steps = parseInt(env.FUZZ_STEPS || '', 10) || DEFAULT_STEPS;
  const maxMs = env.FUZZ_MAX_MS != null ? +env.FUZZ_MAX_MS : (custom ? 0 : 85000);   // (a safety cap inside run-all's 90 s; the default run takes far less)
  const fb = String(env.FUZZ_BACKEND || 'all').toLowerCase();
  const backendOf = seed => (fb === 'all' || fb === 'both' ? ['v10', 'v11off', 'v11', 'v11'][seed % 4] : F.modeOf(fb));
  const swapOf = (seed, mode) => (env.FUZZ_SWAP != null ? env.FUZZ_SWAP === '1' : (fb === 'all' || fb === 'both') && (mode !== 'v11' || seed % 3 === 0));
  const opts = { skip: list(env.FUZZ_SKIP), extra: list(env.FUZZ_EXTRA), off: new Set(list(env.FUZZ_OPS_OFF)), trace: !!env.FUZZ_TRACE, debug: !!env.FUZZ_DEBUG };
  const foundDir = path.join(__dirname, 'fuzz-found');
  const ran = {}, skipped = {}, evals = {}, stats = { left: 0, purged: 0, foreignLinks: 0, kills: 0, writes: 0, linkAdds: 0, linkDrops: 0, midEdit: 0, midJudged: 0, told: 0, purgeJudged: 0, deploys: 0, setups: 0, splitPurges: 0, claimRaces: 0, claimRaceHits: 0, moveRaces: 0, refills: 0, keptOnly: 0, pageErrors: new Set(), refusals: {}, decisions: {} };
  const failures = []; let sess = null, totalSteps = 0, harnessErr = null, seedsRun = 0;
  process.on('unhandledRejection', e => {          // (a request the harness held while it killed the app: its route is gone)
    const m = String((e && e.message) || e);
    if (/Route is already handled|has been closed|Target closed|Request context disposed|route\.(abort|fulfill)|Execution context was destroyed|Protocol error|net::ERR/i.test(m)) return;
    console.error('unhandled rejection in the harness: ' + (e && e.stack || m)); process.exitCode = 2;
  });
  const account = W => { merge(ran, W.opRan); merge(skipped, W.opSkip); merge(evals, W.evals); merge(stats.refusals, W.stats.refusals); merge(stats.decisions, W.stats.decisions);
    for (const k of ['left', 'purged', 'foreignLinks', 'kills', 'writes', 'linkAdds', 'linkDrops', 'midEdit', 'midJudged', 'told', 'purgeJudged', 'deploys', 'setups', 'splitPurges', 'claimRaces', 'claimRaceHits', 'moveRaces', 'refills', 'keptOnly']) stats[k] += W.stats[k] || 0; for (const e of W.stats.pageErrors) stats.pageErrors.add(e); };
  const save = (file, o) => { fs.mkdirSync(foundDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(o, null, 1).replace(/\n {3,}/g, ' ').replace(/\n {2}\}/g, ' }')); };
  const show = ops => ops.forEach((o, i) => console.log(`  ${String(i).padStart(3)} ${JSON.stringify(o)}`));
  try {
    sess = await F.openSession();
    if (env.FUZZ_REPLAY) {
      const rec = JSON.parse(fs.readFileSync(env.FUZZ_REPLAY, 'utf8')), cfg = Object.assign({}, rec.config);
      cfg.backend = F.modeOf(env.FUZZ_REPLAY_BACKEND || cfg.backend);           // (old files: 11 / 10)
      const r = await F.runList(sess, cfg, rec.ops, Object.assign({}, opts, { trace: true }));
      account(r.W); totalSteps += r.ops.length;
      if (r.harness) harnessErr = r.harness;
      else if (r.violation) {
        const v = r.violation; failures.push({ seed: rec.seed, v });
        console.log(`FAIL ${NAME} seed=${rec.seed} step=${v.step} ${v.inv} (replay of ${path.basename(env.FUZZ_REPLAY)}, backend ${cfg.backend}) — ${v.detail}`);
        if (+env.FUZZ_SHRINK_MS > 0) {                       // a replayed list shrunk further (saved as this seed's file for that invariant)
          const min = await shrink(sess, cfg, rec.ops, v, opts, +env.FUZZ_SHRINK_MS), file = path.join(foundDir, `${F.KEY}-seed${rec.seed}-${v.inv}.json`);
          save(file, Object.assign({}, rec, { config: cfg, invariant: v.inv, step: min.violation.step, detail: min.violation.detail, shrunk: { runs: min.runs, complete: min.done, ms: min.ms, from: rec.ops.length },
            replay: `FUZZ_REPLAY=tests/fuzz-found/${path.basename(file)} node tests/${NAME}.js`, ops: min.ops }));
          console.log(`minimal list: ${min.ops.length} operations (${min.runs} replays, ${min.done ? 'fully shrunk' : 'time ran out'}) → ${file}`);
          console.log(`  it fails with: ${min.violation.inv} at step ${min.violation.step} — ${min.violation.detail}`);
          show(min.ops);
        }
      }
      else console.log(`replay of ${path.basename(env.FUZZ_REPLAY)} (backend ${cfg.backend}): no violation (it was ${rec.invariant} at step ${rec.step})`);
    } else for (const seed of seeds) {
      if (maxMs && Date.now() - started > maxMs - 15000) { console.log(`seed=${seed}: not run (the default run's time is up)`); continue; }
      const mode = backendOf(seed);
      const cfg = { backend: mode, autoSend: seed % 3 !== 0, swap: swapOf(seed, mode), noTwins: !!env.FUZZ_NO_TWINS, noOwnDelete: !!env.FUZZ_NO_OWN_DELETE }, t0 = Date.now(), gen = makeGen(seed, cfg);
      const r = await F.runList(sess, cfg, null, Object.assign({}, opts, { gen, steps }));
      account(r.W); totalSteps += r.ops.length; seedsRun++;
      if (r.harness) { harnessErr = Object.assign(r.harness, { seed, ops: r.ops }); break; }
      if (!r.violation) { console.log(`seed=${seed} backend=${cfg.backend}${cfg.swap ? '+swap' : ''} autoSend=${cfg.autoSend ? 1 : 0}: ${r.ops.length} steps + healing, no violation, ended on ${r.W.mode} (${((Date.now() - t0) / 1000).toFixed(1)} s)${seedNote(r.W)}`); continue; }
      const v = r.violation;
      console.log(`FAIL ${NAME} seed=${seed} step=${v.step} ${v.inv} (backend ${cfg.backend}${cfg.swap ? '+swap' : ''}, now ${r.W.mode}, autoSend ${cfg.autoSend ? 'on' : 'off'}) — ${v.detail}`);
      const budget = env.FUZZ_SHRINK_MS != null ? +env.FUZZ_SHRINK_MS : Math.max(0, (maxMs || 240000) - (Date.now() - started) - 6000);
      let min = { ops: r.ops.slice(0, Math.min(r.ops.length, v.step + 1)), violation: v, runs: 0, done: false, ms: 0 };
      if (budget > 0) { console.log(`shrinking ${min.ops.length} operations (up to ${Math.round(budget / 1000)} s)…`); min = await shrink(sess, cfg, r.ops, v, opts, budget); }
      const file = path.join(foundDir, `${F.KEY}-seed${seed}-${v.inv}.json`);
      save(file, { key: F.KEY, seed, config: cfg, invariant: v.inv, step: min.violation.step, detail: min.violation.detail, firstSeen: { step: v.step, detail: v.detail, ops: r.ops.length },
        shrunk: { runs: min.runs, complete: min.done, ms: min.ms }, replay: `FUZZ_REPLAY=tests/fuzz-found/${path.basename(file)} node tests/${NAME}.js`, ops: min.ops });
      console.log(`minimal list: ${min.ops.length} operations (${min.runs} replays, ${min.done ? 'fully shrunk' : 'time ran out'}) → ${file}`);
      console.log(`  it fails with: ${min.violation.inv} at step ${min.violation.step} — ${min.violation.detail}`);
      show(min.ops);
      failures.push({ seed, v, file });
      if (!env.FUZZ_KEEP_GOING) break;
    }
  } catch (e) { harnessErr = harnessErr || e; }
  finally { if (sess) await sess.close(); }
  const names = [...new Set([...Object.keys(ran), ...Object.keys(skipped)])].sort();
  console.log('operations run (not applicable when their turn came): ' + (names.map(k => `${k} ${ran[k] || 0}${skipped[k] ? ` (${skipped[k]})` : ''}`).join(', ') || 'none'));
  console.log('invariants evaluated: ' + (Object.keys(F.INVARIANTS).filter(k => evals[k] || !F.OPTIONAL.has(k)).map(k => `${k} ${evals[k] || 0}`).join(', ')));
  console.log(`  of those: ${stats.left} photos that left the phone (${stats.purged} by the purge, ${stats.purgeJudged} judged on the sheet as it was at the purge's tap), ${stats.writes} backend writes judged (${stats.linkAdds} links added, ${stats.linkDrops} taken off, ${stats.midEdit} with a hand edit inside answered MOVED or refused: judged for codes only, ${stats.midJudged} with a hand edit inside answered as done: judged), ${stats.foreignLinks} links written by another phone, ${stats.kills} kills mid-save, ${stats.told} waiting boxes whose card said so; backend switches ${stats.deploys} (setup() ${stats.setups}); purges with a sheet change between the taps ${stats.splitPurges}; hand edits inside a write: photo saves ${stats.moveRaces}, claims ${stats.claimRaceHits} (of ${stats.claimRaces} claims armed); rows refilled by the office ${stats.refills}; Keep row N answered ${stats.keptOnly}` + (opts.skip.length ? `; muted: ${opts.skip.join(', ')}` : ''));
  console.log(`  coded refusals answered: ${JSON.stringify(stats.refusals)}; card answers: ${JSON.stringify(stats.decisions)}`);
  if (stats.pageErrors.size) console.log(`  page errors seen (not an invariant): ${[...stats.pageErrors].slice(0, 6).join(' || ')}`);
  if (harnessErr) {
    console.log(`FAIL ${NAME} harness error${harnessErr.seed != null ? ` seed=${harnessErr.seed} step=${harnessErr.step}` : ''}: ${String(harnessErr.stack || harnessErr.message).split('\n').slice(0, 4).join(' | ')}`);
    if (harnessErr.ops) show(harnessErr.ops.slice(-8));
    process.exit(2);
  }
  if (failures.length) { if (env.FUZZ_KEEP_GOING) console.log(`${failures.length} of ${seedsRun} seeds failed: ` + failures.map(f => `seed ${f.seed} ${f.v.inv}`).join('; ')); process.exit(1); }
  const checked = Object.values(evals).reduce((a, b) => a + b, 0);
  if (!checked || !totalSteps) { console.log(`FAIL ${NAME} nothing was checked (${totalSteps} steps, ${checked} invariant evaluations)`); process.exit(1); }
  console.log(`PASS ${NAME} ${env.FUZZ_REPLAY ? 'replay' : seedsRun + ' seeds'}, ${totalSteps} steps, ${checked} invariant evaluations, ${((Date.now() - started) / 1000).toFixed(1)} s`);
  process.exit(0);
})();
