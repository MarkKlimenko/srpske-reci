// Browser tests for opening groups and for "back".
//
//   npm i --no-save playwright-core     (or NODE_PATH to any folder that has it)
//   CHROME=/path/to/chrome node tools/test-navigation.cjs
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

const WORKERS = 4;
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
