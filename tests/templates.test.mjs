import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadTemplates() {
  const context = {
    URL,
    chrome: { storage: { local: {
      _data: {},
      get(key) {
        const k = typeof key === "string" ? key : Object.keys(key)[0];
        return Promise.resolve({ [k]: this._data[k] || [] });
      },
      set(obj) {
        Object.assign(this._data, obj);
        return Promise.resolve();
      }
    } } }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, "shared/templates.js"), "utf8"), context);
  return context.FormTemplates;
}

const FormTemplates = loadTemplates();

assert.equal(
  FormTemplates.pageMatchKey("https://example.com/app/form?x=1#hash"),
  "https://example.com/app/form"
);
assert.equal(
  FormTemplates.pageMatchKey("https://example.com/app/form"),
  "https://example.com/app/form"
);

const cleaned = FormTemplates.sanitizeFields([
  { key: "id:user", id: "user", name: "user", label: "用户名", kind: "text", value: "Lymiss" },
  { key: "id:pwd", id: "pwd", name: "password", label: "密码", kind: "password", value: "test-pass-123" },
  { key: "name:csrf", id: "", name: "csrf", label: "", kind: "hidden", value: "tok" },
  { key: "name:token", id: "", name: "auth_token", label: "令牌", kind: "text", value: "abc" },
  { key: "id:bio", id: "bio", name: "bio", label: "简介", kind: "textarea", value: "hello" }
]);
assert.equal(cleaned.length, 3);
assert.ok(cleaned.some((f) => f.kind === "password" && f.value === "test-pass-123"));
assert.ok(cleaned.some((f) => f.id === "user" && f.value === "Lymiss"));
assert.ok(!cleaned.some((f) => /csrf|auth_token|hidden/i.test(JSON.stringify({ key: f.key, id: f.id, name: f.name, kind: f.kind, type: f.type }))));
assert.equal(FormTemplates.hasSavedPassword({ fields: cleaned }), true);
console.log("templates sanitize/matchKey: ok");

const capture = {
  page: { title: "注册", url: "https://example.com/register?ref=1" },
  fields: cleaned
};
const tpl = await FormTemplates.createFromCapture(capture, "注册常用");
assert.equal(tpl.matchKey, "https://example.com/register");
assert.equal(tpl.name, "注册常用");
assert.ok(tpl.fields.length >= 1);

const ranked = FormTemplates.rankForPage(
  [tpl],
  "https://example.com/register?utm=x",
  [{ key: "id:user", id: "user", name: "user", label: "用户名", kind: "text", value: "a" }]
);
assert.equal(ranked.length, 1);
assert.equal(ranked[0].template.id, tpl.id);
assert.ok(ranked[0].score > 0);

const other = FormTemplates.rankForPage([tpl], "https://example.com/other", cleaned);
assert.equal(other.length, 0);
console.log("templates storage/rank: ok");

function loadValues(html) {
  const dom = new JSDOM(html, {
    url: "https://example.com/register",
    pretendToBeVisual: true,
    runScripts: "outside-only"
  });
  dom.window.eval(fs.readFileSync(path.join(root, "content/values.js"), "utf8"));
  return dom;
}

const fillDom = loadValues(`<!doctype html><body>
<form id="f">
  <label for="user">用户名</label>
  <input id="user" name="user" value="Alice">
  <label for="bio">简介</label>
  <textarea id="bio" name="bio">Hi</textarea>
  <label><input type="checkbox" id="agree" name="agree" value="yes" checked>同意</label>
  <input type="password" id="pwd" name="password" value="test-pass-123">
  <input type="hidden" name="csrf" value="csrf-token-should-not-leak">
  <input id="trap" name="trap" style="position:absolute;left:-9999px" value="trap-secret">
  <button type="submit" id="submit">提交</button>
</form>
</body>`);

const captured = fillDom.window.captureFilledValues();
assert.equal(captured.ok, true);
assert.ok(captured.fields.some((f) => f.id === "user" && f.value === "Alice"));
assert.ok(captured.fields.some((f) => f.id === "bio"));
assert.ok(captured.fields.some((f) => f.id === "agree" && f.checked));
assert.ok(captured.fields.some((f) => f.id === "pwd" && f.kind === "password" && f.value === "test-pass-123"));
assert.ok(!captured.fields.some((f) => f.name === "csrf" || f.name === "trap"));
assert.doesNotMatch(JSON.stringify(captured), /csrf-token-should-not-leak|trap-secret/);
console.log("values capture keeps password, skips csrf/honeypot: ok");

const applyDom = loadValues(`<!doctype html><body>
<form>
  <input id="user" name="user" value="">
  <textarea id="bio" name="bio"></textarea>
  <input type="checkbox" id="agree" name="agree" value="yes">
  <input type="password" id="pwd" name="password" value="">
  <button type="submit" id="go">提交</button>
</form>
</body>`);
let submitted = false;
applyDom.window.document.getElementById("go").addEventListener("click", () => { submitted = true; });
applyDom.window.document.querySelector("form").addEventListener("submit", (e) => {
  e.preventDefault();
  submitted = true;
});

const applied = applyDom.window.applyTemplateValues([
  { key: "id:user", id: "user", name: "user", kind: "text", value: "Bob" },
  { key: "id:bio", id: "bio", name: "bio", kind: "textarea", value: "Hello" },
  { key: "id:agree", id: "agree", name: "agree", kind: "checkbox", value: "yes", checked: true },
  { key: "id:pwd", id: "pwd", name: "password", kind: "password", value: "test-pass-123" },
  { key: "name:csrf", name: "csrf", kind: "hidden", value: "tok" }
]);
assert.equal(applied.ok, true);
assert.equal(applied.filled, 4);
assert.equal(applyDom.window.document.getElementById("user").value, "Bob");
assert.equal(applyDom.window.document.getElementById("bio").value, "Hello");
assert.equal(applyDom.window.document.getElementById("agree").checked, true);
assert.equal(applyDom.window.document.getElementById("pwd").value, "test-pass-123");
assert.equal(applied.submitted, false);
assert.equal(submitted, false);
assert.ok((applied.skipped || []).some((s) => /csrf|隐藏|敏感/.test((s.reason || "") + (s.key || ""))));
console.log("values apply native + password, never submit: ok");

console.log("templates.test.mjs: ok");
