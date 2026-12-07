import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "shared/writeup.js"), "utf8"), context);

const parsed = context.FormWriteup.parse("概要：共 2 项。\n\n【1】\n姓名必填。\n\n【2】\n性别三选一。");
assert.equal(parsed.summary, "共 2 项。");
assert.equal(parsed.matched, 2);
assert.equal(parsed.rules[0], "姓名必填。");
assert.equal(parsed.rules[1], "性别三选一。");
assert.equal(parsed.fills[0].note, "姓名必填。");

const loose = context.FormWriteup.parse("这是一整段说明，没有编号。");
assert.equal(loose.matched, 0);
assert.equal(loose.summary, "这是一整段说明，没有编号。");

const spaced = context.FormWriteup.parse("【 3 】\n第三项。");
assert.equal(spaced.rules[2], "第三项。");
assert.equal(spaced.summary, "");

const json = context.FormWriteup.parse(`概要忽略
\`\`\`json
{
  "summary": "补了缺口",
  "fields": [
    { "i": 1, "name": "协办单位", "valueSource": "", "exampleFormat": "", "description": "", "note": "与主宾一起构成到场名单" },
    { "i": 2, "name": "", "valueSource": "调用接口获取", "exampleFormat": "请输入机构名称", "description": "可搜索机构", "note": "" }
  ]
}
\`\`\``);
assert.equal(json.format, "json");
assert.equal(json.summary, "补了缺口");
assert.equal(json.fills[0].name, "协办单位");
assert.equal(json.fills[0].note, "与主宾一起构成到场名单");
assert.equal(json.fills[1].valueSource, "调用接口获取");
assert.equal(json.fills[1].exampleFormat, "请输入机构名称");
assert.equal(json.rules[0], "与主宾一起构成到场名单");

const mergedKeep = context.FormWriteup.mergeIntoRow(
  { name: "姓名", valueSource: "前端固定", exampleFormat: "请输入", description: "已有", note: "", marks: {} },
  { name: "瞎改", valueSource: "调用接口获取", exampleFormat: "新", description: "新说明", note: "有用理解" }
);
assert.equal(mergedKeep.row.name, "姓名");
assert.equal(mergedKeep.row.valueSource, "前端固定");
assert.equal(mergedKeep.row.exampleFormat, "请输入");
assert.equal(mergedKeep.row.description, "已有");
assert.equal(mergedKeep.row.note, "有用理解");
assert.equal(mergedKeep.marks.note, true);
assert.equal(!!mergedKeep.marks.name, false);

const mergedGap = context.FormWriteup.mergeIntoRow(
  { name: "（无标签）", valueSource: "", exampleFormat: "", description: "", note: "", marks: {} },
  { name: "对接类型", valueSource: "前端固定", exampleFormat: "拜访/会议", description: "本场对接方式", note: "" }
);
assert.equal(mergedGap.row.name, "对接类型");
assert.equal(mergedGap.marks.name, true);
assert.equal(mergedGap.row.valueSource, "前端固定");
assert.equal(mergedGap.marks.valueSource, true);
assert.equal(mergedGap.row.exampleFormat, "拜访/会议");
assert.equal(mergedGap.row.description, "本场对接方式");

const noInvent = context.FormWriteup.mergeIntoRow(
  { name: "（无标签）", valueSource: "", exampleFormat: "", description: "", note: "", marks: {} },
  { name: "", valueSource: "", exampleFormat: "", description: "", note: "" }
);
assert.equal(noInvent.row.name, "（无标签）");
assert.equal(Object.keys(noInvent.marks).length, 0);

console.log("writeup.test.mjs: ok");
