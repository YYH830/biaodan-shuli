import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "shared/prompt.js"), "utf8"), context);

assert.ok(Array.isArray(context.PAGE_TOOLS));
const names = context.PAGE_TOOLS.map((t) => t.function && t.function.name);
assert.ok(names.includes("extract_current_form"), "应暴露 extract_current_form");
assert.ok(names.includes("read_current_page"), "应保留 read_current_page");

const formTool = context.PAGE_TOOLS.find((t) => t.function.name === "extract_current_form");
assert.match(formTool.function.description, /extractFormFields|同一/);
assert.match(context.CHAT_SYSTEM_PROMPT, /extract_current_form/);
assert.match(context.CHAT_SYSTEM_PROMPT, /read_current_page/);
assert.match(context.CHAT_SYSTEM_PROMPT, /不要用 read_current_page 凑字段|必须用它/);
assert.match(context.CHAT_SYSTEM_PROMPT, /先给结论/);
assert.match(context.CHAT_SYSTEM_PROMPT, /不要把整张表再写成说明文|概括即可/);

const pageTool = context.PAGE_TOOLS.find((t) => t.function.name === "read_current_page");
assert.doesNotMatch(pageTool.function.description, /表单字段摘要/);
assert.match(pageTool.function.description, /extract_current_form/);

// read_current_page 快照不再带粗粒度 fields；表单仍由 extractFormFields 提供
function load(dom, file) {
  dom.window.eval(fs.readFileSync(path.join(root, file), "utf8"));
}
const dom = new JSDOM(`<!doctype html><body>
  <h1>标题</h1>
  <form><label>姓名<input name="n" required></label></form>
</body>`, { url: "https://example.com/p", pretendToBeVisual: true, runScripts: "outside-only" });
load(dom, "content/extract.js");
load(dom, "content/readPage.js");
const snap = dom.window.extractPageSnapshot();
assert.equal(snap.ok, true);
assert.equal(snap.fields, undefined);
assert.ok((snap.headings || []).some((h) => /标题/.test(h.text)));
const form = dom.window.extractFormFields();
assert.equal(form.ok, true);
assert.ok((form.forms || []).some((f) => (f.fields || []).some((field) => field.name === "n")));

assert.doesNotMatch(context.FORM_SYSTEM_PROMPT, /20 字/);
assert.doesNotMatch(context.FORM_SYSTEM_PROMPT, /极短/);
assert.match(context.FORM_SYSTEM_PROMPT, /缺口补全|只能补当前为空/);
assert.match(context.FORM_SYSTEM_PROMPT, /JSON/);
assert.match(context.FORM_SYSTEM_PROMPT, /不要改：ID|不得改写或覆盖/);
assert.match(context.FORM_SYSTEM_PROMPT, /空白好过瞎编|留空/);

console.log("prompt.test.mjs: ok");
