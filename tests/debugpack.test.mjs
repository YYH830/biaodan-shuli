import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function load(dom) {
  dom.window.TextEncoder = TextEncoder;
  dom.window.TextDecoder = TextDecoder;
  dom.window.eval(fs.readFileSync(path.join(root, "content/debugpack.js"), "utf8"));
  return dom.window;
}

const sample = fs.readFileSync(path.join(root, "demo/sample-form.html"), "utf8");
const sampleDom = new JSDOM(sample, { url: "https://example.com/register", runScripts: "outside-only" });
const sampleWin = load(sampleDom);
const packed = sampleWin.captureDebugDom();
assert.equal(packed.ok, true);
assert.equal(packed.hasForm, true);
assert.match(packed.html, /姓名/);
assert.match(packed.html, /示例注册表单/);
assert.match(packed.html, /<form/i);
assert.doesNotMatch(packed.html, /SuperSecret123/);
assert.doesNotMatch(packed.html, /csrf-token-should-not-leak/);
console.log("debugpack sample form html: ok");

const wrapped = new JSDOM(`<!DOCTYPE html><body>
<div class="block">
  <div class="block-head"><span class="title">基本信息</span></div>
  <div class="block-body">
    <form class="el-form" id="activity">
      <label class="el-form-item__label">活动名称</label>
      <input id="act-name" name="title">
    </form>
  </div>
</div>
</body>`, { url: "https://example.com/activity", runScripts: "outside-only" });
const wrappedWin = load(wrapped);
const wrappedPack = wrappedWin.captureDebugDom();
assert.equal(wrappedPack.ok, true);
assert.match(wrappedPack.html, /基本信息/);
assert.match(wrappedPack.html, /act-name/);
assert.match(wrappedPack.html, /block/);
console.log("debugpack keeps outer title: ok");

const framed = new JSDOM(`<!DOCTYPE html><body>
<h1>广东省道路运输从业人员管理服务平台</h1>
<div class="content">
  <iframe name="mainFrame" title="业务表单" srcdoc="<form class='layui-form' id='apply'><label>姓名</label><input id='XingMing' name='XingMing'></form>"></iframe>
</div>
</body>`, { url: "https://example.com/shell", runScripts: "outside-only" });
const framedPack = load(framed).captureDebugDom();
assert.equal(framedPack.ok, true);
assert.equal(framedPack.hasForm, true);
assert.match(framedPack.html, /XingMing/);
assert.match(framedPack.html, /iframe/);
assert.ok(framedPack.notes.some((note) => note.indexOf("iframe") !== -1));
console.log("debugpack reads same-origin iframe form: ok");

const empty = new JSDOM("<!DOCTYPE html><body><h1>说明</h1><p>这里没有表单。</p></body>", {
  url: "https://example.com/empty",
  runScripts: "outside-only"
});
const emptyPack = load(empty).captureDebugDom();
assert.equal(emptyPack.ok, false);
assert.match(emptyPack.message, /没有找到表单/);
assert.match(emptyPack.message, /未导出/);
console.log("debugpack no form: ok");

const plan = sampleWin.planFormShots({
  box: { top: 100, left: 16, width: 640, height: 2500 },
  overlay: 40,
  viewport: { width: 800, height: 700, pageWidth: 800, pageHeight: 4000, scrollX: 0, scrollY: 0 }
}, { maxShots: 8 });
assert.ok(plan.shots.length >= 3);
assert.equal(plan.shots[0].sliceTop, 88);
assert.ok(plan.shots[plan.shots.length - 1].sliceBottom >= 2600);
assert.equal(plan.truncated, false);
const shortPlan = sampleWin.planFormShots({
  box: { top: 0, left: 0, width: 400, height: 5000 },
  overlay: 0,
  viewport: { width: 400, height: 800, pageWidth: 400, pageHeight: 5000 }
}, { maxShots: 2 });
assert.equal(shortPlan.shots.length, 2);
assert.equal(shortPlan.truncated, true);
console.log("debugpack shot plan: ok");

const framePlan = sampleWin.planFormShots({
  regionsBox: null,
  box: { top: 100, left: 0, width: 600, height: 400 },
  frames: [{
    path: [0],
    box: { top: 100, left: 0, width: 600, height: 400 },
    inner: { scrollHeight: 1300, clientHeight: 400, scrollTop: 0 }
  }],
  viewport: { width: 800, height: 700, pageWidth: 800, pageHeight: 700, scrollX: 0, scrollY: 0 }
}, { maxShots: 8 });
assert.equal(framePlan.shots.length, 4);
assert.equal(framePlan.shots[0].framePath.join("/"), "0");
assert.equal(framePlan.shots[0].sliceTop, 100);
assert.equal(framePlan.shots[0].sliceBottom, 500);
assert.equal(framePlan.shots[3].frameScroll, 900);
assert.equal(framePlan.shots[3].sliceTop, 400);
assert.equal(framePlan.shots[3].sliceBottom, 500);
assert.equal(framePlan.truncated, false);

const frameBudget = sampleWin.planFormShots({
  regionsBox: null,
  frames: [{
    path: [1],
    box: { top: 0, left: 0, width: 600, height: 400 },
    inner: { scrollHeight: 4000, clientHeight: 400, scrollTop: 0 }
  }],
  viewport: { width: 800, height: 700, pageWidth: 800, pageHeight: 700, scrollX: 0, scrollY: 0 }
}, { maxShots: 2 });
assert.equal(frameBudget.shots.length, 2);
assert.equal(frameBudget.truncated, true);
console.log("debugpack iframe shot plan: ok");

const zip = sampleWin.buildStoredZip([
  { name: "readme.txt", data: "说明" },
  { name: "form.html", data: "<form></form>" },
  { name: "form-long.png", data: new Uint8Array([137, 80, 78, 71]) }
]);
assert.equal(zip[0], 0x50);
assert.equal(zip[1], 0x4b);
const names = [];
for (let i = 0; i < zip.length - 4; i += 1) {
  if (zip[i] === 0x50 && zip[i + 1] === 0x4b && zip[i + 2] === 0x03 && zip[i + 3] === 0x04) {
    const nameLen = zip[i + 26] | (zip[i + 27] << 8);
    names.push(new TextDecoder().decode(zip.slice(i + 30, i + 30 + nameLen)));
  }
}
assert.deepEqual(names, ["readme.txt", "form.html", "form-long.png"]);
const fileName = sampleWin.debugPackFileName({ title: "示例 注册/表", url: "https://example.com/register?token=1" }, new Date(2026, 11, 8, 3, 30));
assert.equal(fileName, "前端导出-example.com-20261208-0330.zip");
assert.equal(sampleWin.debugPackFileName({ title: "示例 注册/表" }, new Date(2026, 11, 8, 3, 30)), "前端导出-page-20261208-0330.zip");
assert.doesNotMatch(fileName, /[\\/:*?"<>|]/);
assert.equal(sampleWin.debugPackAsciiName(new Date(2026, 11, 8, 3, 30)), "frontend-export-20261208-0330.zip");
console.log("debugpack zip: ok");

const formFiles = sampleWin.buildExportFiles(packed, { pngBytes: new Uint8Array([137, 80, 78, 71]) });
const formZip = sampleWin.buildStoredZip(formFiles);
assert.ok(zipNames(formZip).indexOf("form.html") !== -1);
assert.ok(zipNames(formZip).indexOf("form-long.png") !== -1);
assert.match(formFiles[1].data, /<form/i);
console.log("debugpack form export includes html: ok");

const htmlOnly = sampleWin.buildExportFiles(packed, { shotNote: "长图没有截成：无法截取标签页" });
assert.equal([...htmlOnly].map((file) => file.name).join("|"), "readme.txt|form.html");
assert.match(htmlOnly[0].data, /长图没有截成/);
assert.match(htmlOnly[1].data, /姓名/);
const htmlZip = sampleWin.buildStoredZip(htmlOnly);
assert.equal([...zipNames(htmlZip)].join("|"), "readme.txt|form.html");
console.log("debugpack image failure still packs html: ok");

assert.equal(sampleWin.classifyCapture(null).kind, "error");
assert.equal(sampleWin.classifyCapture({ ok: false, message: "当前页没有找到表单，未导出。" }).kind, "no-form");
assert.equal(sampleWin.classifyCapture(packed).kind, "ok");
assert.equal(sampleWin.classifyCapture({ ok: true, hasForm: true, html: "" }).kind, "error");
console.log("debugpack classify capture: ok");

function zipNames(bytes) {
  const found = [];
  for (let i = 0; i < bytes.length - 4; i += 1) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x03 && bytes[i + 3] === 0x04) {
      const nameLen = bytes[i + 26] | (bytes[i + 27] << 8);
      found.push(new TextDecoder().decode(bytes.slice(i + 30, i + 30 + nameLen)));
    }
  }
  return found;
}
