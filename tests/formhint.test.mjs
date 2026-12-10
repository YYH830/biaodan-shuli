import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const code = fs.readFileSync(path.join(root, "content/formHint.js"), "utf8");

function load(html, url) {
  const dom = new JSDOM(html, { url: url || "https://example.com/form", runScripts: "outside-only" });
  dom.window.Element.prototype.getBoundingClientRect = function () {
    return { width: 120, height: 20, top: 0, left: 0, right: 120, bottom: 20 };
  };
  dom.window.eval(code);
  return dom.window;
}

function stubChrome(win, reply) {
  const calls = [];
  win.chrome = {
    runtime: {
      id: "test-extension",
      sendMessage: function (message, done) {
        calls.push(message);
        done(reply);
      }
    },
    storage: {
      session: {
        get: function (key, done) { done({}); },
        set: function () {}
      }
    }
  };
  return calls;
}

const pageWin = load(`<!DOCTYPE html><body>
<form>
  <input name="a"><input name="b"><input type="hidden" name="c">
  <select name="d"></select>
  <input name="e" style="display:none">
</form>
<iframe id="inner"></iframe>
</body>`);
const inner = pageWin.document.getElementById("inner").contentDocument;
inner.body.innerHTML = "<input name='x'><textarea name='y'></textarea>";
inner.defaultView.Element.prototype.getBoundingClientRect = function () {
  return { width: 120, height: 20, top: 0, left: 0, right: 120, bottom: 20 };
};
assert.equal(pageWin.FormHint.detect(pageWin.document), 5, "隐藏字段和 display:none 不算，跨同源 iframe 要算上");
assert.equal(pageWin.FormHint.MIN_FIELDS, 3);
console.log("formHint detect fields: ok");

const emptyWin = load("<!DOCTYPE html><body><p>没有表单</p></body>");
assert.equal(emptyWin.FormHint.detect(emptyWin.document), 0);
console.log("formHint empty page: ok");

const showWin = load(`<!DOCTYPE html><body><input name="a"><input name="b"><input name="c"></body>`);
const calls = stubChrome(showWin, { ok: true });
const host = showWin.FormHint.show(3, { remember: false });
assert.ok(host && host.shadowRoot, "提示条要挂在 shadow DOM 里，避免被页面样式影响");
const rootNode = host.shadowRoot;
assert.match(rootNode.querySelector(".desc").textContent, /3 个字段/);
assert.equal(rootNode.querySelector(".go").textContent, "打开侧栏");
rootNode.querySelector(".go").click();
assert.equal(calls.length, 1);
assert.equal(calls[0].type, "form-hint-open-panel");
assert.equal(showWin.FormHint.isShown(), false, "打开成功后提示条要消失");
console.log("formHint open panel: ok");

const failWin = load(`<!DOCTYPE html><body><input name="a"><input name="b"><input name="c"></body>`);
stubChrome(failWin, { ok: false });
const failHost = failWin.FormHint.show(3, { remember: false });
failHost.shadowRoot.querySelector(".go").click();
assert.match(failHost.shadowRoot.querySelector(".desc").textContent, /工具栏/);
assert.equal(failHost.shadowRoot.querySelector(".go").textContent, "知道了");
failWin.FormHint.hide();
assert.equal(failWin.FormHint.isShown(), false);

const closeWin = load(`<!DOCTYPE html><body><input name="a"></body>`);
const closeHost = closeWin.FormHint.show(1, { remember: false });
closeHost.shadowRoot.querySelector(".close").click();
assert.equal(closeWin.FormHint.isShown(), false);
console.log("formHint dismiss: ok");

function loadBooted(html, seenAt) {
  const dom = new JSDOM(html, { url: "https://example.com/form", runScripts: "outside-only" });
  dom.window.Element.prototype.getBoundingClientRect = function () {
    return { width: 120, height: 20, top: 0, left: 0, right: 120, bottom: 20 };
  };
  let stored = null;
  dom.window.chrome = {
    runtime: { id: "test-extension", sendMessage: function (message, done) { done({ ok: true }); } },
    storage: {
      session: {
        get: function (key, done) {
          const got = {};
          if (seenAt) got[key] = seenAt;
          done(got);
        },
        set: function (data) { stored = data; }
      }
    }
  };
  dom.window.eval(code);
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  return { win: dom.window, stored: () => stored };
}

const boot = loadBooted(`<!DOCTYPE html><body><input name="a"><input name="b"><input name="c"></body>`);
assert.ok(boot.win.FormHint.isShown(), "页面有 3 个字段时，脚本自己也要把提示条浮出来");
assert.match(boot.win.document.querySelector("[data-form-hint]").shadowRoot.querySelector(".desc").textContent, /3 个字段/);
assert.deepEqual(Object.keys(boot.stored()), ["formHint:https://example.com"], "提示过要按来源记一笔");
console.log("formHint boot: ok");

const quiet = loadBooted(`<!DOCTYPE html><body><input name="a"><input name="b"><input name="c"></body>`, Date.now());
assert.equal(quiet.win.FormHint.isShown(), false, "同一来源刚提示过就不再来一遍");

const few = loadBooted(`<!DOCTYPE html><body><input name="a"><input name="b"></body>`);
assert.equal(few.win.FormHint.isShown(), false, "字段不足 3 个不提示");
console.log("formHint boot guards: ok");
