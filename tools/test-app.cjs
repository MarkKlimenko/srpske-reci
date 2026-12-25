// Browser tests: groups, "back" and the phrase trainer.
//
//   npm i --no-save playwright-core     (or NODE_PATH to any folder that has it)
//   CHROME=/path/to/chrome node tools/test-app.cjs
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
const DAY = 864e5;
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const learned = (due) => ({ i: 30, e: 2.5, due: Date.now() + (due ?? 30) * DAY, l: 0, d: ["2026-01-01"], k: true });
const started = (due) => ({ i: 1, e: 2.5, due: Date.now() + due * DAY, l: 0, d: ["2026-01-01"] });
const cards = (nums, c) => Object.fromEntries(nums.map((n) => [n, c]));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

let page;
const screen = () => page.evaluate(() => [...document.querySelectorAll(".view")].filter((v) => !v.hidden).map((v) => v.id).join());
const text = (sel) => page.locator(sel).innerText();
const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem("srpske-reci-v1")));
const scrollOf = (id) => page.evaluate((i) => document.getElementById(i).scrollTop, id);
const back = () => page.click(".view:not([hidden]) [data-back]");
const gesture = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(60); };
const is = async (id) => { await page.waitForTimeout(60); assert.equal(await screen(), id); };
const groupWords = (key) => page.evaluate((k) => window.eval("groupWords")(k), key);

async function open(p = {}) {
  const base = { v: 1, cards: {}, pos: { f: "f:0", t: "t:0:0" }, last: "f", set: { need: 2, dir: "sr", speak: false, ex: false }, days: {} };
  await page.goto(APP);
  await page.evaluate((s) => localStorage.setItem("srpske-reci-v1", s), JSON.stringify({ ...base, ...p }));
  await page.reload();
}
const openGroups = async () => { await page.click('[data-tab="catalog"]'); await page.click('.cat[data-go="groups"]'); };
const openThemes = async () => { await page.click('[data-tab="catalog"]'); await page.click('.cat[data-go="themes"]'); };
async function answerAll(r = 2) {
  for (let i = 0; i < 100 && (await screen()) === "study"; i++) { await page.click("#s-show"); await page.click('#s-rate [data-r="' + r + '"]'); }
}
const FIRST_DONE = { cards: cards(range(1, 20), learned()), pos: { f: "f:1", t: "t:0:0" } };

/* ---------- Groups ---------- */

test("a learned group opens and shows its words", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await is("group");
  assert.equal(await text("#gp-title"), "Группа 1");
  assert.equal(await page.locator("#gp-list [data-n]").count(), 20);
  assert.equal(await text("#gp-start"), "Повторить группу");
});

test("looking at another group does not change the current one", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await back();
  await page.click('#g-list [data-key="f:7"]');
  await is("group");
  assert.equal((await progress()).pos.f, "f:1");
});

test("repeating a learned group keeps the current group and every card", async () => {
  await open(FIRST_DONE);
  const before = await progress();
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.click("#gp-start");
  await is("study");
  assert.equal(await text("#s-count"), "1 / 20");
  await answerAll();
  await is("done");
  assert.match(await text("#d-sub"), /^Группа 1 повторена/);
  const after = await progress();
  assert.deepEqual(after.pos, before.pos);
  assert.deepEqual(after.cards, before.cards);
});

test("«Изучено» while repeating a learned group does not move the schedule", async () => {
  await open(FIRST_DONE);
  const before = await progress();
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.click("#gp-start");
  await answerAll(4);
  assert.deepEqual((await progress()).cards, before.cards);
});

test("after repeating: again, then back to the group", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.click("#gp-start");
  await answerAll();
  await page.click("#d-home");
  await is("study");
  await answerAll();
  assert.equal(await text("#d-main"), "К группе 1");
  await page.click("#d-main");
  await is("group");
  await back();
  await is("groups");
});

test("the current group continues from its own screen", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:1"]');
  assert.equal(await text("#gp-start"), "Учить группу");
  await page.click("#gp-start");
  await is("study");
});

test("a new group becomes current only after the button and the warning", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:4"]');
  assert.equal(await text("#gp-start"), "Учить эту группу");
  assert.match(await text("#gp-note"), /вместо группы 2/);
  await page.click("#gp-start");
  assert.equal((await progress()).pos.f, "f:1");
  await page.click("#sheet-alt");
  await is("study");
  assert.equal((await progress()).pos.f, "f:4");
});

test("the warning can send to the unfinished group instead", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:4"]');
  await page.click("#gp-start");
  await page.click("#sheet-ok");
  await is("home");
  assert.equal((await progress()).pos.f, "f:1");
});

test("a group with nothing left for today offers an extra run", async () => {
  await open({ cards: cards(range(21, 40), started(1)), pos: { f: "f:1", t: "t:0:0" } });
  const before = await progress();
  await openGroups();
  await page.click('#g-list [data-key="f:1"]');
  assert.equal(await text("#gp-start"), "Прогнать ещё раз");
  await page.click("#gp-start");
  await answerAll();
  await is("done");
  assert.deepEqual((await progress()).cards, before.cards);
});

test("finishing the current group still opens the next one", async () => {
  await open({ cards: { ...cards(range(1, 19), learned()), 20: started(-1) } });
  await page.click("#h-start");
  await answerAll();
  assert.equal(await text("#d-title"), "Bravo!");
  assert.equal((await progress()).pos.f, "f:1");
  await page.click("#d-main");
  await is("study");
  assert.equal(await text("#s-count"), "1 / 20");
});

test("a learned theme group opens and repeats, current or not", async () => {
  await open();
  const w = await groupWords("t:0:0");
  for (const pos of [{ f: "f:0", t: "t:0:0" }, { f: "f:0", t: "t:3:0" }]) {
    await open({ cards: cards(w, learned()), pos });
    await openThemes();
    await page.click('#t-list [data-theme="0"]');
    await page.click('#th-list [data-key="t:0:0"] >> nth=0', { position: { x: 20, y: 12 } });
    await is("group");
    await page.click("#gp-start");
    await is("study");
    await answerAll();
    assert.deepEqual((await progress()).pos, pos);
    await back(); await is("group");
    await back(); await is("theme");
    await back(); await is("themes");
  }
});

test("the button inside the current theme card repeats a learned group", async () => {
  await open();
  await open({ cards: cards(await groupWords("t:0:0"), learned()) });
  await openThemes();
  await page.click('#t-list [data-theme="0"]');
  await page.click("[data-learn]");
  await is("study");
});

/* ---------- Back ---------- */

test("every screen below a tab has a back button that leads where it was opened", async () => {
  await open();
  await openGroups(); await back(); await is("catalog");
  await page.click('.cat[data-go="grammar"]');
  await page.click("[data-lesson]"); await is("lesson"); await back(); await is("grammar");
  await page.click('[data-go="cheat"]'); await is("cheat"); await back(); await is("grammar");
  await back(); await is("catalog");
  await page.click('[data-tab="settings"]');
  await page.click('[data-go="howto"]'); await back(); await is("settings");
});

test("closing the cards returns to the screen they were started from", async () => {
  await open();
  await page.click("#h-start"); await page.click("#s-close"); await is("home");
  await openThemes();
  await page.click('#t-list [data-theme="0"]');
  await page.click("[data-learn]"); await page.click("#s-close"); await is("theme");
});

test("the summary has a back button, and it skips the finished cards", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.click("#gp-start");
  await answerAll();
  await back();
  await is("group");
});

test("the system gesture works like the back button", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.click("#gp-start");
  await gesture(); await is("group");
  await gesture(); await is("groups");
  await gesture(); await is("catalog");
  await gesture(); await is("home");
});

test("going forward to closed cards does not show a dead screen", async () => {
  await open();
  await page.click("#h-start");
  await page.click("#s-close");
  await page.waitForTimeout(60);
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(200);
  await is("home");
});

test("the gesture closes an open warning", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:4"]');
  await page.click("#gp-start");
  await gesture();
  assert.equal(await page.locator("#sheet").isVisible(), false);
  await is("groups");
});

test("back restores the place in the list of groups", async () => {
  await open();
  await openGroups();
  await page.locator('#g-list [data-key="f:90"]').scrollIntoViewIfNeeded();
  const at = await scrollOf("groups");
  assert.ok(at > 1000);
  await page.click('#g-list [data-key="f:90"]');
  await is("group");
  await back(); await is("groups");
  assert.ok(Math.abs((await scrollOf("groups")) - at) < 2);
});

test("a word opened from a group returns to the group", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.click('#gp-list [data-n="12"]');
  await is("word");
  assert.equal(await page.getAttribute('[data-tab="catalog"]', "aria-current"), "page");
  await back(); await is("group");
});

test("a word opened far down the dictionary returns to the same place", async () => {
  await open();
  await page.click('[data-tab="dict"]');
  await page.click("#d-more");
  await page.locator('#d-list [data-n="180"]').scrollIntoViewIfNeeded();
  const at = await scrollOf("dict");
  await page.click('#d-list [data-n="180"]');
  await is("word");
  await back(); await is("dict");
  assert.ok(Math.abs((await scrollOf("dict")) - at) < 2);
});

test("a reload keeps the screen, and back still works", async () => {
  await open(FIRST_DONE);
  await openGroups();
  await page.click('#g-list [data-key="f:0"]');
  await page.reload();
  await is("group");
  assert.equal(await text("#gp-title"), "Группа 1");
  await back(); await is("groups");
});

test("a reload in the middle of the cards goes home", async () => {
  await open();
  await page.click("#h-start");
  await page.reload();
  await is("home");
});


/* ---------- Phrases ---------- */

const NOW = () => Date.now();
const phDue = (id, days, extra) => ({ [id]: { i: 1, e: 2.5, due: NOW() + days * DAY, l: 0, d: ["2026-01-01"], f: 1, ...extra } });
const allPhrases = () => page.evaluate(() => window.PHRASES.flatMap((s) => s[1].map((p) => p[0])));
const answer = () => page.evaluate(() => window.eval("PS.words"));
const phrases = async () => (await progress()).ph || {};
const picked = () => page.locator("#ph-picked button").allInnerTexts();
async function pick(words) {
  for (const w of words) await page.locator("#ph-tray button:not([disabled])").filter({ hasText: new RegExp("^" + w + "$") }).first().click();
}
const wrongWord = async () => { const a = await answer(); return (await page.locator("#ph-tray button").allInnerTexts()).find((w) => !a.includes(w)); };
const solve = async () => { await pick(await answer()); await page.click("#ph-check"); };
async function solveAll() { for (let i = 0; i < 60 && (await screen()) === "phrase"; i++) { await solve(); await page.click("#ph-next"); } }
const openPhrases = async () => { await page.click('[data-tab="catalog"]'); await page.click('.cat[data-go="phrases"]'); };

test("phrase data: ids are unique, slots match, wrong words are really wrong", async () => {
  await open();
  const problems = await page.evaluate(() => {
    const out = [], ids = new Set(), words = window.eval("phraseWords");
    for (const [, list] of window.PHRASES) for (const [id, sr, ru, extra, fills] of list) {
      if (ids.has(id)) out.push(id + " repeated"); ids.add(id);
      if (sr.includes("{}") !== !!fills || ru.includes("{}") !== !!fills) out.push(id + " slot");
      for (const f of fills || [["", "", ""]]) {
        const a = words(sr.replace("{}", f[0])), bad = (extra + " " + (f[2] || "")).split(" ").filter(Boolean);
        if (!f[1] && fills) out.push(id + " no translation");
        for (const w of bad) if (a.some((x) => x.toLowerCase() === w.toLowerCase())) out.push(id + " " + w + " is in the answer");
        if (a.some((w) => /[.,!?…]/.test(w))) out.push(id + " punctuation");
      }
    }
    return out;
  });
  assert.deepEqual(problems, []);
});

test("every phrase and every fill can be put together", async () => {
  await open();
  const bad = await page.evaluate(() => {
    const make = window.eval("phraseTask"), out = [];
    for (const [, list] of window.PHRASES) for (const p of list) for (let f = 0; f < (p[4] || [0]).length; f++) {
      const t = make(p[0], f), tray = [...t.tray];
      for (const w of t.words) { const i = tray.indexOf(w); if (i < 0) out.push(p[0] + ":" + f + " misses " + w); else tray.splice(i, 1); }
      if (tray.length < 3 || tray.length > 4) out.push(p[0] + ":" + f + " wrong words: " + tray.join(" "));
      if (/[{}]/.test(t.sr + t.ru) || t.sr[0] !== t.sr[0].toUpperCase() || t.ru[0] !== t.ru[0].toUpperCase()) out.push(p[0] + ":" + f + " text");
    }
    return out;
  });
  assert.deepEqual(bad, []);
});

test("home offers seven phrases and finishing them counts for today", async () => {
  await open();
  assert.equal(await text("#h-phrases-n"), "7");
  await page.click("#h-phrases");
  await is("phrase");
  assert.equal(await text("#ph-count"), "1 / 7");
  await solveAll();
  await is("done");
  assert.equal(Object.keys(await phrases()).length, 7);
  await back(); await is("home");
  assert.match(await text("#h-phrases"), /на сегодня готово/);
  await page.click("#h-phrases"); await is("phrase");
});

test("leaving halfway keeps what was done and lowers the number", async () => {
  await open();
  await page.click("#h-phrases");
  for (let i = 0; i < 2; i++) { await solve(); await page.click("#ph-next"); }
  await page.click("#phrase [data-back]"); await is("home");
  assert.equal(await text("#h-phrases-n"), "5");
});

test("a word goes into the phrase and comes back", async () => {
  await open();
  await page.click("#h-phrases");
  const [first] = await answer();
  assert.equal(await page.locator("#ph-check").isDisabled(), true);
  await pick([first]);
  assert.deepEqual(await picked(), [first]);
  await page.click("#ph-picked button");
  assert.deepEqual(await picked(), []);
  await pick([first]);
  assert.deepEqual(await picked(), [first]);
});

test("the first word does not give itself away with a capital letter", async () => {
  await open();
  await page.click("#h-phrases");
  const w = (await answer())[0];
  assert.equal(w, w.toLowerCase());
});

test("a mistake marks the wrong word, shows the phrase and brings it back", async () => {
  await open();
  await page.click("#h-phrases");
  const a = await answer(), sr = await page.evaluate(() => window.eval("PS.sr")), bad = await wrongWord();
  await pick([bad, ...a.slice(1)]);
  await page.click("#ph-check");
  assert.deepEqual(await page.locator("#ph-picked .bad").allInnerTexts(), [bad]);
  assert.match(await text("#ph-result"), /Правильно так/);
  assert.ok((await text("#ph-result")).includes(sr));
  await page.click("#ph-next");
  assert.equal(await text("#ph-count"), "1 / 7");
  const seen = [];
  for (let i = 0; i < 4; i++) { seen.push(await page.evaluate(() => window.eval("PS.sr"))); await solve(); await page.click("#ph-next"); }
  assert.ok(seen.includes(sr));
});

test("a phrase with a missing word is a mistake", async () => {
  await open();
  await page.click("#h-phrases");
  await pick((await answer()).slice(0, -1));
  await page.click("#ph-check");
  assert.match(await text("#ph-result"), /Правильно так/);
});

test("right words in another order are accepted", async () => {
  await open();
  await page.click("#h-phrases");
  await pick((await answer()).reverse());
  await page.click("#ph-check");
  assert.match(await text("#ph-result"), /порядок/);
  await page.click("#ph-next");
  assert.equal(await text("#ph-count"), "2 / 7");
});

test("a hint removes wrong words and adds the right one, but the phrase comes back", async () => {
  await open();
  await page.click("#h-phrases");
  const a = await answer();
  await pick([await wrongWord()]);
  await page.click("#ph-hint");
  assert.deepEqual(await picked(), a.slice(0, 1));
  for (let i = 1; i < a.length; i++) await page.click("#ph-hint");
  assert.deepEqual(await picked(), a);
  await page.click("#ph-hint");
  assert.deepEqual(await picked(), a);
  await page.click("#ph-check");
  assert.match(await text("#ph-result"), /Верно/);
  await page.click("#ph-next");
  assert.equal(await text("#ph-count"), "1 / 7");
});

test("every repetition takes the next word of the slot", async () => {
  await open({ ph: phDue("4.5", -1) });
  await page.click("#h-phrases");
  assert.equal(await page.evaluate(() => window.eval("PS.sr")), "Jedan burek sa mesom, molim.");
  await solve(); await page.click("#ph-next");
  assert.equal((await phrases())["4.5"].f, 2);
});

test("a mistake repeats the same word of the slot", async () => {
  await open({ ph: phDue("4.5", -1) });
  await page.click("#h-phrases");
  await pick([await wrongWord()]); await page.click("#ph-check"); await page.click("#ph-next");
  assert.equal((await phrases())["4.5"].f, 1);
});

test("a phrase is learned after two different days", async () => {
  await open({ ph: phDue("5.10", -1) });
  await openPhrases();
  assert.match(await text('#pl-list [data-set="4"]'), /0\/10/);
  await page.click("#pl-start");
  await solve(); await page.click("#ph-next");
  await page.click("#phrase [data-back]"); await is("phrases");
  assert.match(await text('#pl-list [data-set="4"]'), /1\/10/);
});

test("a situation opens, shows its phrases and trains only them", async () => {
  await open();
  await openPhrases();
  await page.click('#pl-list [data-set="4"]');
  await is("phraseset");
  assert.equal(await page.locator("#ps-list button").count(), 10);
  await page.click("#ps-start");
  for (let i = 0; i < 7; i++) {
    assert.match(await page.evaluate(() => window.eval("PS.queue[0]")), /^5\./);
    await solve(); await page.click("#ph-next");
  }
  await is("done");
  await back(); await is("phraseset");
  await back(); await is("phrases");
  await back(); await is("catalog");
});

test("a finished situation can be repeated without moving the schedule", async () => {
  await open();
  const ids = (await allPhrases()).filter((x) => x.startsWith("13."));
  await open({ ph: Object.assign({}, ...ids.map((id) => phDue(id, 20, { d: ["2026-01-01", "2026-01-02"] }))) });
  const before = await phrases();
  await openPhrases();
  assert.match(await text('#pl-list [data-set="12"]'), /выучено/);
  await page.click('#pl-list [data-set="12"]');
  await page.click("#ps-start");
  await solveAll();
  await is("done");
  assert.deepEqual(await phrases(), before);
});

test("when everything is scheduled for later the trainer still works", async () => {
  await open();
  const ids = await allPhrases();
  await open({ ph: Object.assign({}, ...ids.map((id) => phDue(id, 20))) });
  await page.click("#h-phrases");
  await is("phrase");
  await solveAll();
  await is("done");
});

test("phrases do not touch word cards", async () => {
  await open(FIRST_DONE);
  const before = await progress();
  await page.click("#h-phrases");
  await solveAll();
  const after = await progress();
  assert.deepEqual([after.cards, after.pos], [before.cards, before.pos]);
});

test("the system gesture leaves the phrase, and forward does not show a dead screen", async () => {
  await open();
  await page.click("#h-phrases");
  await gesture(); await is("home");
  await page.evaluate(() => history.forward()); await page.waitForTimeout(200);
  await is("home");
});

test("«Ещё фразы» on the summary starts new ones, and back still leads home", async () => {
  await open();
  await page.click("#h-phrases");
  await solveAll();
  await page.click("#d-main"); await is("phrase");
  await solveAll();
  assert.equal(Object.keys(await phrases()).length, 14);
  await back(); await is("home");
});

test("the longest phrase fits a small phone", async () => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open();
  await page.evaluate(() => window.eval('startPhrases(null, ["12.4"])'));
  await is("phrase");
  const box = await page.evaluate(() => { const v = document.getElementById("phrase"); return [v.scrollWidth, v.clientWidth]; });
  assert.ok(box[0] <= box[1]);
  await solve(); await page.click("#ph-next"); await is("done");
});

test("other correct answers cannot be put together from the tiles", async () => {
  await open();
  const bad = await page.evaluate(() => {
    const make = window.eval("phraseTask"), out = [];
    const others = [["2.15", 0, "u redu je"], ["4.3", 0, "može pola kila sira"], ["4.3", 1, "može kila sira"], ["4.4", 3, "može pola kile jabuke"],
      ["5.5", 0, "jedan čaj molimo"], ["5.10", 0, "račun molimo"], ["6.9", 0, "prvo levo"], ["6.10", 0, "drugo desno"], ["11.5", 2, "možete li da mi pozajmite soli"]];
    for (const [id, f, other] of others) for (let i = 0; i < 20; i++) {
      const { tray } = make(id, f);
      if (other.split(" ").every((w) => tray.includes(w))) { out.push(id + " " + other); break; }
    }
    return out;
  });
  assert.deepEqual(bad, []);
});

test("a question with \"da li\" is also right without \"da\"", async () => {
  for (const [id, words, right] of [["6.2", "je li daleko", true], ["7.8", "treba li mi recept", true], ["6.2", "li je daleko", false], ["1.2", "možete li ponovite", false]]) {
    await open();
    await page.evaluate((x) => window.eval('startPhrases(null, ["' + x + '"])'), id);
    await is("phrase");
    await pick(words.split(" "));
    await page.click("#ph-check");
    assert.match(await text("#ph-result"), right ? /Верно\. Можно и так/ : /Правильно так/, words);
  }
});

const WORKERS = 6;
async function runShard(shard) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  let failed = 0;
  for (const [name, fn] of tests.filter((_, i) => i % WORKERS === shard)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(2500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try { await fn(); assert.deepEqual(errors, []); console.log("ok    " + name); }
    catch (e) { failed++; console.log("FAIL  " + name + "\n      " + e.message.split("\n").slice(0, 3).join(" | ")); }
    await ctx.close();
  }
  await browser.close();
  process.exitCode = failed;
}

if (process.argv[2]) runShard(+process.argv[2] - 1);
else {
  const { fork } = require("node:child_process");
  Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise((done) => fork(__filename, [String(i + 1)]).on("exit", (code) => done(code ?? 1))))).then((codes) => {
    const failed = codes.reduce((a, b) => a + b, 0);
    console.log(tests.length - failed + " / " + tests.length);
    process.exit(failed ? 1 : 0);
  });
}
