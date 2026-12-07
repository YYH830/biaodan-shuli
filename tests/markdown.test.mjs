import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function render(markdown) {
  const dom = new JSDOM("<!doctype html><body><div id='c'></div></body>", { runScripts: "outside-only" });
  dom.window.eval(fs.readFileSync(path.join(root, "shared/markdown.js"), "utf8"));
  const container = dom.window.document.getElementById("c");
  dom.window.FormMarkdown.renderInto(container, markdown);
  return { dom, container, document: dom.window.document };
}

const multiline = `前言说明

### 三、表单字段

| 字段 | 类型 | 状态 | 选项 |
| --- | :---: | --- | --- |
| 未命名下拉 | 只读下拉 | 只读 | 无 |
| 机构名称 | 搜索下拉 | 可输入 | 需调用接口 |

- 第一项
- 第二项
`;

const multi = render(multiline);
assert.equal(multi.container.querySelectorAll("table.chat-table").length, 1);
const wrap = multi.container.querySelector(".chat-table-scroll");
assert.ok(wrap, "宽表应包在横向滚动容器里");
const headers = [...multi.container.querySelectorAll("thead th")].map((el) => el.textContent);
assert.deepEqual(headers, ["字段", "类型", "状态", "选项"]);
const rows = [...multi.container.querySelectorAll("tbody tr")].map((tr) =>
  [...tr.querySelectorAll("td")].map((td) => td.textContent)
);
assert.equal(rows.length, 2);
assert.deepEqual(rows[0], ["未命名下拉", "只读下拉", "只读", "无"]);
assert.deepEqual(rows[1], ["机构名称", "搜索下拉", "可输入", "需调用接口"]);
assert.equal(multi.container.querySelector("h4, h3").textContent, "三、表单字段");
assert.equal(multi.container.querySelectorAll("li").length, 2);
assert.match(multi.container.querySelector("p").textContent, /前言说明/);
assert.equal(multi.container.querySelectorAll("p").length, 1);
console.log("markdown multiline GFM table: ok");

const smashed = render("### 三、表单字段\n| 字段 | 类型 | 状态 | 选项 |---|---|---|---| 未命名下拉 | 只读下拉 | 只读 | 无 | 机构名称 | 搜索下拉 | 可输入 | 需调用接口 |");
assert.equal(smashed.container.querySelectorAll("table.chat-table").length, 1, "挤成一行的表格应恢复为 HTML 表");
assert.deepEqual(
  [...smashed.container.querySelectorAll("thead th")].map((el) => el.textContent),
  ["字段", "类型", "状态", "选项"]
);
assert.deepEqual(
  [...smashed.container.querySelectorAll("tbody tr")].map((tr) =>
    [...tr.querySelectorAll("td")].map((td) => td.textContent)
  ),
  [
    ["未命名下拉", "只读下拉", "只读", "无"],
    ["机构名称", "搜索下拉", "可输入", "需调用接口"]
  ]
);
assert.doesNotMatch(smashed.container.textContent, /\|---\|/);
assert.equal(smashed.container.querySelectorAll("p").length, 0, "恢复后的表格不应再作为段落拼接");
console.log("markdown smashed one-line table: ok");

const escaped = render("| 名称 | 备注 |\n| --- | --- |\n| <script>alert(1)</script> | 含 **加粗** 与 `code` |");
const firstCell = escaped.container.querySelector("tbody td");
assert.equal(escaped.container.querySelectorAll("script").length, 0);
assert.match(firstCell.innerHTML, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.equal(firstCell.textContent, "<script>alert(1)</script>");
const second = escaped.container.querySelectorAll("tbody td")[1];
assert.equal(second.querySelector("strong").textContent, "加粗");
assert.equal(second.querySelector("code").textContent, "code");
console.log("markdown table cell escape: ok");

console.log("markdown.test.mjs: ok");
