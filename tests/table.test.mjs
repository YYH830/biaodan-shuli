import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "shared/writeup.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(root, "shared/table.js"), "utf8"), context);
const FormTable = context.FormTable;

assert.equal(
  FormTable.HEADERS.join("|"),
  ["字段名称", "ID", "字段类型", "是否必填", "默认值", "值来源", "示例 / 格式", "字段说明", "AI理解"].join("|")
);

const extraction = {
  page: { title: "示例注册表单", url: "https://example.com/register" },
  forms: [
    {
      label: "注册",
      fields: [
        {
          label: "姓名",
          id: "realname",
          name: "realname",
          kind: "text",
          required: true,
          requiredSources: ["required"],
          placeholder: "请输入姓名",
          defaultValue: "张三",
          constraints: { minlength: "2", maxlength: "20", pattern: "a|b" },
          help: [{ text: "与证件一致", source: "aria-describedby" }]
        },
        {
          label: "性别",
          name: "gender",
          kind: "radio-group",
          required: true,
          legend: "性别",
          options: [{ label: "女", value: "f" }, { label: "男", value: "m" }],
          optionSource: "static",
          defaultValue: "女"
        }
      ],
      hiddenFields: [
        { label: "", name: "csrf", kind: "hidden", hidden: true, hiddenReason: "type=hidden", required: false }
      ]
    },
    {
      label: "登录",
      fields: [
        { label: "用户名", id: "user", kind: "text", required: false, labelSuggestsRequired: true, requiredMarkNote: "标签文字含必填标记", requiredSources: ["label-text"] }
      ],
      hiddenFields: []
    }
  ]
};

const sections = FormTable.sections(extraction);
assert.equal(sections.length, 4);
assert.equal(sections[0].title, "注册");
assert.equal(sections[0].rows[0].name, "姓名");
assert.equal(sections[0].rows[0].id, "realname");
assert.equal(sections[0].rows[0].type, "单行文本");
assert.equal(sections[0].rows[0].required, "是");
assert.equal(sections[0].rows[0].defaultValue, "张三");
assert.equal(sections[0].rows[0].valueSource, "");
assert.match(sections[0].rows[0].exampleFormat, /请输入姓名/);
assert.match(sections[0].rows[0].exampleFormat, /长度 2–20/);
assert.match(sections[0].rows[0].exampleFormat, /格式 a\|b/);
assert.doesNotMatch(sections[0].rows[0].description, /占位符：请输入姓名/);
assert.doesNotMatch(sections[0].rows[0].description, /长度 2–20/);
assert.match(sections[0].rows[0].description, /与证件一致/);
assert.equal(sections[1].title, "性别");
assert.equal(sections[1].rows[0].required, "是");
assert.equal(sections[1].rows[0].defaultValue, "女");
assert.equal(sections[1].rows[0].valueSource, "前端固定");
assert.match(sections[1].rows[0].description, /女、男/);
assert.doesNotMatch(sections[1].rows[0].description, /前端固定/);
assert.equal(sections[2].title, "注册 · 当前隐藏 / 可能条件显示");
assert.equal(sections[2].rows[0].id, "csrf");
assert.match(sections[2].rows[0].description, /当前隐藏，可能为条件显示/);
assert.equal(sections[3].title, "登录");
assert.equal(sections[3].rows[0].required, "是");
assert.equal(sections[3].rows[0].description, "");
assert.doesNotMatch(sections[3].rows[0].description, /必填标记|伪元素|样式类|数据属性/);

const md = FormTable.markdown(extraction, { 0: "可能是真实姓名，例如张三" });
assert.match(md, /## 注册/);
assert.match(md, /## 性别/);
assert.match(md, /## 注册 · 当前隐藏 \/ 可能条件显示/);
assert.match(md, /## 登录/);
assert.match(md, /\| 字段名称 \| ID \| 字段类型 \| 是否必填 \| 默认值 \| 值来源 \| 示例 \/ 格式 \| 字段说明 \| AI理解 \|/);
assert.match(md, /可能是真实姓名/);
assert.doesNotMatch(md, /AI 猜测/);
assert.equal(FormTable.noteText("AI 猜测：可能是真实姓名，例如张三；还可能是别名"), "可能是真实姓名，例如张三");
assert.equal(FormTable.noteText(""), "");
assert.equal(FormTable.noteText("—"), "");
assert.equal(FormTable.noteText("具体协同的"), "", "半截定语应视为废话并留空");
assert.equal(FormTable.noteText("我方参与的"), "");
assert.equal(FormTable.noteText("该单位到场"), "");
assert.equal(
  FormTable.noteText("与「协办单位」一起构成到场名单，不要只填主宾"),
  "与「协办单位」一起构成到场名单，不要只填主宾"
);
assert.ok(FormTable.noteText("用于区分本场活动是拜访还是会议，会影响后面的参与人员范围").length > 20);
assert.doesNotMatch(FormTable.noteText("用于区分本场活动是拜访还是会议，会影响后面的参与人员范围"), /…$/);
assert.match(md, /格式 a\\\|b/);
assert.doesNotMatch(md, /必须是/);

const name = FormTable.fileName(extraction, new Date(2026, 11, 7));
assert.equal(name, "表单规则-example.com-2026-12-07.md");

// 页面区块标题：对接信息 / 参与人员，不要一律叫「表单」
const dockSections = FormTable.sections({
  forms: [{
    label: "",
    fields: [
      { label: "对接类型", kind: "select", legend: "对接信息", optionSource: "static", options: [{ label: "拜访", value: "a" }] },
      { label: "地点", kind: "text", legend: "对接信息", placeholder: "详细地址" },
      { label: "姓名", kind: "text", legend: "参与人员" },
      { label: "职务", kind: "select", legend: "参与人员", optionSource: "remote", remoteSelect: true, optionsNotRendered: true }
    ],
    hiddenFields: [
      { label: "备用字段", kind: "text", legend: "对接信息", hidden: true, hiddenReason: "display:none" }
    ]
  }]
});
assert.equal(dockSections[0].title, "对接信息");
assert.notEqual(dockSections[0].title, "表单");
assert.equal(dockSections[1].title, "参与人员");
assert.equal(dockSections[1].rows[1].valueSource, "调用接口获取");
assert.equal(dockSections[2].title, "对接信息 · 当前隐藏 / 可能条件显示");
assert.doesNotMatch(dockSections.map((s) => s.title).join("|"), /(^|\|)表单(\||$)/);

// 读不到区块标题时的诚实兜底，不要硬叫「表单」当页面其实没标题
const bare = FormTable.sections({
  forms: [{ label: "", fields: [{ label: "备注", kind: "textarea" }], hiddenFields: [] }]
});
assert.equal(bare[0].title, "未命名区块");
assert.notEqual(bare[0].title, "表单");

console.log("table.test.mjs: ok");

// placeholder-as-name and new kinds
const placeholderSections = FormTable.sections({
  forms: [{
    label: "出差",
    fields: [
      { label: "出差时间（开始日期）", labelSource: "form-item+placeholder", placeholder: "开始日期", kind: "date-range", id: "el-id-1" },
      { label: "开始日期", labelSource: "placeholder", nameFromPlaceholder: true, placeholder: "开始日期", kind: "date", id: "el-id-2" },
      { label: "城市", kind: "cascader", optionsNotRendered: true, id: "city" },
      { label: "类型", kind: "select", options: [{ label: "A", value: "a" }, { label: "B", value: "b" }], optionSource: "static" }
    ],
    hiddenFields: [
      { label: "内部备注", kind: "text", hidden: true, hiddenReason: "display:none" }
    ]
  }]
});
assert.equal(placeholderSections[0].rows[0].type, "日期范围");
assert.equal(placeholderSections[0].rows[0].description, "");
assert.doesNotMatch(placeholderSections[0].rows[0].description, /表单项标签|占位符/);
assert.equal(placeholderSections[0].rows[1].description, "");
assert.doesNotMatch(placeholderSections[0].rows[1].description, /名称来自占位符/);
assert.equal(placeholderSections[0].rows[2].type, "级联选择");
assert.match(placeholderSections[0].rows[2].description, /页面上还没有选项/);
assert.doesNotMatch(placeholderSections[0].rows[2].description, /未渲染/);
assert.equal(placeholderSections[0].rows[2].valueSource, "");
assert.equal(placeholderSections[0].rows[3].type, "下拉选择");
assert.equal(placeholderSections[0].rows[3].valueSource, "前端固定");
assert.match(placeholderSections[1].title, /当前隐藏 \/ 可能条件显示/);

console.log("table placeholder/kinds: ok");

// option source → 值来源列；字段说明不再堆「前端固定 / 接口获取」长句
const optionSourceSections = FormTable.sections({
  forms: [{
    label: "字典",
    fields: [
      { label: "远程", kind: "select", optionSource: "remote", remoteSelect: true, optionsNotRendered: true, optionSourceUrl: "/api/dict/org" },
      { label: "静态已列", kind: "select", optionSource: "static", options: [{ label: "甲", value: "a" }, { label: "乙", value: "b" }] },
      { label: "静态未展开", kind: "select", optionSource: "static", staticOptionsPending: true, optionsNotRendered: true },
      { label: "不明", kind: "select", optionSource: "unknown", optionsNotRendered: true },
      { label: "可搜未标明远程", kind: "select", filterableSelect: true, optionsNotRendered: true, optionSource: "unknown" }
    ],
    hiddenFields: []
  }]
});
const osRows = optionSourceSections[0].rows;
assert.equal(osRows[0].valueSource, "调用接口获取");
assert.match(osRows[0].description, /选项尚未加载/);
assert.match(osRows[0].description, /接口：\/api\/dict\/org/);
assert.doesNotMatch(osRows[0].description, /需调用接口获取/);
assert.equal(osRows[1].valueSource, "前端固定");
assert.match(osRows[1].description, /选项：甲、乙/);
assert.doesNotMatch(osRows[1].description, /前端固定/);
assert.equal(osRows[2].valueSource, "前端固定");
assert.match(osRows[2].description, /选项当前未展开/);
assert.equal(osRows[3].valueSource, "");
assert.match(osRows[3].description, /页面上还没有选项/);
assert.doesNotMatch(osRows[3].description, /未渲染/);
assert.equal(osRows[4].valueSource, "");
assert.doesNotMatch(osRows[4].description, /接口获取/);

console.log("table option-source wording: ok");

// radio-group must not appear as 字段名称
const badNameSections = FormTable.sections({
  forms: [{
    label: "参与",
    fields: [
      { label: "radio-group", kind: "radio-group", options: [{ label: "是", value: "1" }, { label: "否", value: "0" }] },
      { label: "是否对接到总部", kind: "select", optionSource: "static", options: [{ label: "是", value: "1" }, { label: "否", value: "0" }] },
      { label: "单位1", kind: "select", optionSource: "remote", remoteSelect: true, optionsNotRendered: true, placeholder: "请输入机构名称" }
    ],
    hiddenFields: []
  }]
});
assert.equal(badNameSections[0].rows[0].name, "（无标签）");
assert.notEqual(badNameSections[0].rows[0].name, "radio-group");
assert.equal(badNameSections[0].rows[1].name, "是否对接到总部");
assert.equal(badNameSections[0].rows[1].valueSource, "前端固定");
assert.equal(badNameSections[0].rows[2].valueSource, "调用接口获取");
assert.equal(badNameSections[0].rows[2].exampleFormat, "请输入机构名称");
console.log("table radio-group fieldName: ok");


// 抓取表「默认值」列不得展示密码明文
const pwdSections = FormTable.sections({
  forms: [{
    label: "登录",
    fields: [
      { label: "账号", id: "account", kind: "text", defaultValue: "alice" },
      { label: "密码", id: "pwd", kind: "password", type: "password", defaultValue: "test-pass-123" }
    ],
    hiddenFields: []
  }]
});
assert.equal(pwdSections[0].rows[0].defaultValue, "alice");
assert.equal(pwdSections[0].rows[1].defaultValue, "");
assert.doesNotMatch(FormTable.markdown({ forms: pwdSections[0] ? [{ label: "登录", fields: [{ label: "密码", kind: "password", type: "password", defaultValue: "test-pass-123" }], hiddenFields: [] }] : [] }), /test-pass-123/);
console.log("table password defaultValue hidden: ok");


// AI 缺口补全标记：页面值不标，补全值标 AI补全；不覆盖已有页面值
const pageExtraction = {
  forms: [{
    label: "对接",
    fields: [
      { label: "", id: "x1", kind: "select", optionSource: "unknown", optionsNotRendered: true },
      { label: "地点", id: "addr", kind: "select", required: true, requiredSources: ["required"], optionSource: "static", options: [{ label: "本市", value: "1" }] }
    ],
    hiddenFields: []
  }]
};
const writeup = {
  rules: { 0: "与参与人员区块联动" },
  fills: {
    0: { name: "对接类型", valueSource: "调用接口获取", description: "选择本场对接方式", note: "与参与人员区块联动" },
    1: { name: "不要改地点", valueSource: "调用接口获取", note: "" }
  }
};
const aiSections = FormTable.sections(pageExtraction, writeup);
assert.equal(aiSections[0].rows[0].name, "对接类型");
assert.equal(aiSections[0].rows[0].marks.name, true);
assert.equal(aiSections[0].rows[0].valueSource, "调用接口获取");
assert.equal(aiSections[0].rows[0].marks.valueSource, true);
assert.equal(aiSections[0].rows[1].name, "地点");
assert.notEqual(aiSections[0].rows[1].marks.name, true);
assert.equal(aiSections[0].rows[1].required, "是");
assert.equal(aiSections[0].rows[1].valueSource, "前端固定");
assert.equal(!!aiSections[0].rows[1].marks.valueSource, false);
assert.equal(!!aiSections[0].rows[1].marks.exampleFormat, false);
assert.equal(!!aiSections[0].rows[1].marks.description, false);

const aiMd = FormTable.markdown(pageExtraction, writeup);
assert.match(aiMd, /对接类型 〔AI补全〕/);
assert.match(aiMd, /调用接口获取 〔AI补全〕/);
assert.match(aiMd, /与参与人员区块联动 〔AI补全〕/);
assert.doesNotMatch(aiMd, /地点 〔AI补全〕/);
assert.doesNotMatch(aiMd, /不要改地点/);
console.log("table AI补全 mark: ok");

// 字段说明不写抽取套话：必填看「是否必填」列，短碎片和内部属性留空
const noiseSections = FormTable.sections({
  forms: [{
    label: "活动",
    fields: [{
      label: "出差时间（开始日期）",
      labelSource: "form-item+placeholder",
      nameFromPlaceholder: false,
      kind: "date",
      required: true,
      labelSuggestsRequired: true,
      requiredMarkNote: "CSS 伪元素（::before/::after）含必填标记；样式类或数据属性标明必填",
      requiredSources: ["css-pseudo", "class"],
      placeholder: "开始日期",
      constraints: { autocomplete: "off" },
      help: [
        { text: "名称来自表单项标签，并用占位符区分同组控件", source: "名称来源" },
        { text: "至", source: "相邻文字" },
        { text: "与证件一致", source: "aria-describedby" },
        { text: "可动态增行（页面上有添加行控件；未点击）", source: "结构" }
      ]
    }],
    hiddenFields: [{
      label: "备用",
      kind: "text",
      hidden: true,
      hiddenReason: "父级 display:none",
      labelSuggestsRequired: true,
      requiredMarkNote: "CSS 伪元素（::before/::after）含必填标记"
    }]
  }]
});
const noiseRow = noiseSections[0].rows[0];
assert.equal(noiseRow.required, "是");
assert.match(noiseRow.description, /与证件一致/);
assert.match(noiseRow.description, /可以继续添加行/);
assert.doesNotMatch(noiseRow.description, /表单项标签|占位符区分|自动填充|至|CSS|伪元素|::before|::after|数据属性|样式类|必填标记|display/);
const hiddenNoise = noiseSections[1].rows[0];
assert.match(hiddenNoise.description, /当前隐藏，可能为条件显示/);
assert.doesNotMatch(hiddenNoise.description, /display|伪元素|必填标记|值未读取/);
console.log("table description noise: ok");
