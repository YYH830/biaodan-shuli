import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function load(dom, file) {
  dom.window.eval(fs.readFileSync(path.join(root, file), "utf8"));
}

function fieldsOf(result) {
  const list = [];
  for (const form of result.forms || []) {
    for (const field of form.fields || []) list.push(field);
    for (const field of form.hiddenFields || []) list.push(field);
  }
  return list;
}

function byName(result, name) {
  const found = fieldsOf(result).filter((field) => field.name === name);
  assert.equal(found.length, 1, `应只有一个 name=${name}，实际 ${found.length}`);
  return found[0];
}

const html = fs.readFileSync(path.join(root, "demo/sample-form.html"), "utf8");
const dom = new JSDOM(html, {
  url: "https://example.com/register?token=query-secret#hash",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
load(dom, "content/extract.js");

const host = dom.window.document.createElement("div");
host.id = "shadow-host";
dom.window.document.body.appendChild(host);
const shadow = host.attachShadow({ mode: "open" });
shadow.innerHTML = '<label for="team">小组</label><input id="team" name="team" required maxlength="8">';

const result = dom.window.extractFormFields();
const dumped = JSON.stringify(result);

assert.equal(result.ok, true);
assert.equal(result.page.url, "https://example.com/register");
assert.equal(result.page.title, "示例注册表单");
assert.doesNotMatch(dumped, /query-secret/);
assert.doesNotMatch(dumped, /csrf-token-should-not-leak/);
assert.doesNotMatch(dumped, /SuperSecret123/);
assert.doesNotMatch(dumped, /honeypot-secret/);
assert.doesNotMatch(dumped, /trap-secret/);
assert.doesNotMatch(dumped, /服务端校验：必须是会员/);
assert.doesNotMatch(dumped, /必须满 18 岁/);
assert.match(result.notes.join("\n"), /JavaScript/);

const name = byName(result, "realname");
assert.equal(name.label, "姓名 *");
assert.equal(name.labelSource, "for");
assert.equal(name.required, true);
assert.deepEqual([...name.requiredSources].filter((s) => s === "required" || s === "aria-required"), ["required"]);
assert.equal(name.labelSuggestsRequired, true);
assert.equal(name.placeholder, "请输入姓名");
assert.equal(name.constraints.minlength, "2");
assert.equal(name.constraints.maxlength, "20");
assert.equal(name.constraints.pattern, "^[\\u4e00-\\u9fff]{2,10}$");
assert.equal(name.constraints.autocomplete, "name");
assert.ok(name.help.some((item) => item.text.includes("与证件一致") && item.source === "aria-describedby"));

const nick = byName(result, "nick");
assert.equal(nick.label, "昵称");
assert.equal(nick.labelSource, "aria-labelledby");
assert.ok(nick.help.some((item) => item.text.includes("不含空格")));

const dept = byName(result, "dept");
assert.equal(dept.labelSource, "wrapping-label");
assert.match(dept.label, /部门/);
assert.equal(dept.required, true);

const secret = byName(result, "secret");
assert.equal(secret.kind, "password");
assert.equal(secret.constraints.autocomplete, "new-password");
assert.equal(secret.constraints.minlength, "8");

const phone = byName(result, "phone");
assert.equal(phone.constraints.inputmode, "numeric");
assert.equal(phone.constraints.pattern, "^1\\d{10}$");
assert.ok(phone.help.some((item) => item.text.includes("11 位")));

const age = byName(result, "age");
assert.equal(age.kind, "number");
assert.equal(age.constraints.min, "18");
assert.equal(age.constraints.max, "80");
assert.equal(age.constraints.step, "1");

const city = byName(result, "city");
assert.equal(city.kind, "select");
assert.equal(city.required, true);
assert.ok(city.options.some((option) => option.label === "北京" && option.group === "华北"));
assert.ok(city.options.some((option) => option.value === ""));

const title = byName(result, "title");
assert.ok(title.suggestions.some((item) => item.value === "工程师"));
assert.ok(title.suggestions.some((item) => item.value === "设计师"));

const gender = byName(result, "gender");
assert.equal(gender.kind, "radio-group");
assert.equal(gender.label, "性别");
assert.equal(gender.labelSource, "legend");
assert.equal(gender.required, true);
assert.deepEqual([...gender.options].map((option) => option.label.replace(/\s/g, "")), ["女", "男", "其他"]);
assert.deepEqual([...gender.options.map((option) => option.value)], ["female", "male", "other"]);
assert.ok(gender.help.some((item) => item.text.includes("证件上的性别")));

const hobbies = byName(result, "hobbies");
assert.equal(hobbies.kind, "checkbox-group");
assert.equal(hobbies.label, "兴趣");
assert.equal(hobbies.options.length, 3);
assert.equal(hobbies.options[2].disabled, true);

const agree = byName(result, "agree");
assert.equal(agree.kind, "checkbox");
assert.equal(agree.required, true);

const bio = byName(result, "bio");
assert.equal(bio.kind, "textarea");
assert.equal(bio.constraints.maxlength, "200");
assert.ok(bio.help.some((item) => item.text.includes("不会公开展示")));

const resume = byName(result, "resume");
assert.equal(resume.kind, "file");
assert.equal(resume.constraints.accept, ".pdf,.doc");
assert.equal(resume.constraints.multiple, true);

assert.equal(byName(result, "locked").readOnly, true);
assert.equal(byName(result, "oldmail").disabled, true);

const code = byName(result, "code");
assert.equal(code.required, true);
assert.deepEqual([...code.requiredSources].filter((s) => s === "required" || s === "aria-required"), ["aria-required"]);

const company = byName(result, "company");
assert.equal(company.hidden, true);
assert.match(company.hiddenReason, /display:none|父级/);

const trap = byName(result, "trap");
assert.equal(trap.hidden, true);
assert.match(trap.hiddenReason, /页面外/);

const csrf = byName(result, "csrf");
assert.equal(csrf.hidden, true);
assert.equal(csrf.hiddenReason, "type=hidden");

const sign = fieldsOf(result).find((field) => field.id === "sign");
assert.ok(sign);
assert.equal(sign.label, "签名");
assert.equal(sign.custom, true);

const team = byName(result, "team");
assert.equal(team.label, "小组");
assert.equal(team.required, true);
assert.equal(team.constraints.maxlength, "8");

assert.equal(byName(result, "user").required, true);
assert.ok(result.forms.some((form) => form.id === "login" && form.label === "登录"));
assert.ok(result.forms.some((form) => form.outside && (form.fields || []).some((field) => field.name === "loose")));

const inner = fieldsOf(result).find((field) => field.name === "inner_code");
assert.ok(inner, "同源 iframe 里的字段应能读到");
assert.equal(inner.required, true);
assert.equal(inner.constraints.minlength, "4");

const buttons = fieldsOf(result).filter((field) => field.kind === "submit" || field.kind === "button");
assert.equal(buttons.length, 0);

console.log("extract.test.mjs: ok", fieldsOf(result).length, "fields");

const apiDom = new JSDOM("<!DOCTYPE html><body></body>", { runScripts: "outside-only" });
load(apiDom, "shared/api.js");
load(apiDom, "shared/markdown.js");
const { FormTool, FormMarkdown } = apiDom.window;
assert.equal(FormTool.normalizeBaseUrl("https://api.deepseek.com/v1/"), "https://api.deepseek.com/v1");
assert.equal(FormTool.endpoint("https://api.openai.com/v1/chat/completions"), "https://api.openai.com/v1/chat/completions");
assert.equal(FormTool.originPattern("http://127.0.0.1:11434/v1"), "http://127.0.0.1:11434/*");
assert.equal(FormTool.redact("bad key sk-test", "sk-test"), "bad key （密钥已隐藏）");
assert.throws(() => FormTool.parseBaseUrl("javascript:alert(1)"), /http/);

const box = apiDom.window.document.createElement("div");
FormMarkdown.renderInto(box, "### 姓名\n- 必填\n<script>alert(1)</script>\n**格式** `a*b`");
assert.equal(box.querySelector("script"), null);
assert.match(box.querySelector("h4").textContent, /姓名/);
assert.equal(box.querySelector("strong").textContent, "格式");
assert.match(box.textContent, /<script>/);
console.log("api and markdown: ok");


// CSS / visual required marks: not in HTML required or aria-required.
const visualHtml = `<!DOCTYPE html>
<html><head><style>
label.css-star::before { content: "*"; color: #ff4d4f; margin-right: 4px; }
label.unicode-star::after { content: "\\002a"; color: red; }
.ant-form-item-required > .ant-form-item-label > label::before { content: "*"; }
</style></head><body>
<form id="visual">
  <div>
    <label class="css-star" for="css_before">邮箱</label>
    <input id="css_before" name="css_before">
  </div>
  <div>
    <label class="unicode-star" for="css_unicode">编码</label>
    <input id="css_unicode" name="css_unicode">
  </div>
  <div class="row">
    <label for="adj_star">手机</label>
    <span class="star">*</span>
    <input id="adj_star" name="adj_star">
  </div>
  <div class="row">
    <label for="adj_must">地址</label>
    <span class="must">必填</span>
    <input id="adj_must" name="adj_must">
  </div>
  <div class="row">
    <label for="adj_red">单位</label>
    <span id="red-star" style="color:#ff4d4f">＊</span>
    <input id="adj_red" name="adj_red">
  </div>
  <div class="ant-form-item ant-form-item-required">
    <div class="ant-form-item-label"><label for="antd_req">姓名</label></div>
    <div class="ant-form-item-control"><input id="antd_req" name="antd_req"></div>
  </div>
  <div class="el-form-item is-required">
    <label class="el-form-item__label" for="el_req">部门</label>
    <div class="el-form-item__content"><input id="el_req" name="el_req"></div>
  </div>
  <p>
    <label for="data_req">工号</label>
    <input id="data_req" name="data_req" data-required="true">
  </p>
  <p>
    <label for="optional_plain">备注</label>
    <input id="optional_plain" name="optional_plain">
  </p>
</form>
</body></html>`;

const visualDom = new JSDOM(visualHtml, {
  url: "https://example.com/visual",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
const visualWin = visualDom.window;
const realGCS = visualWin.getComputedStyle.bind(visualWin);
visualWin.getComputedStyle = function (elt, pseudo) {
  const cssPseudo = pseudo && String(pseudo).includes("before") || (pseudo && String(pseudo).includes("after"));
  if (cssPseudo && elt && elt.getAttribute) {
    const htmlFor = elt.getAttribute("for");
    const cls = String(elt.className || "");
    if (cls.includes("css-star") && String(pseudo).includes("before")) {
      return { content: '"*"', getPropertyValue: (n) => n === "content" ? '"*"' : "" };
    }
    if (cls.includes("unicode-star") && String(pseudo).includes("after")) {
      return { content: '"\\002a"', getPropertyValue: (n) => n === "content" ? '"\\002a"' : "" };
    }
    if (htmlFor === "antd_req" && String(pseudo).includes("before")) {
      return { content: '"*"', getPropertyValue: (n) => n === "content" ? '"*"' : "" };
    }
  }
  try {
    return realGCS(elt, pseudo);
  } catch (err) {
    return { content: "none", getPropertyValue: () => "" };
  }
};
load(visualDom, "content/extract.js");
const visual = visualWin.extractFormFields();
assert.equal(visual.ok, true);

function expectRequired(name, sourceHint) {
  const field = byName(visual, name);
  assert.equal(field.required, true, name + " 应视为必填");
  assert.equal(field.labelSuggestsRequired, true, name + " 应检测到必填标记");
  assert.ok(!(field.requiredSources || []).includes("required"), name + " 不应伪造 required 属性");
  assert.ok(!(field.requiredSources || []).includes("aria-required"), name + " 不应伪造 aria-required");
  if (sourceHint) {
    const blob = (field.requiredSources || []).join(" ") + " " + (field.requiredMarkNote || "");
    assert.match(blob, sourceHint, name + " 应记录来源");
  }
  return field;
}

expectRequired("css_before", /css-pseudo|伪元素/);
expectRequired("css_unicode", /css-pseudo|伪元素|\\\\002a|\\*/);
expectRequired("adj_star", /adjacent-star|星号|class/);
expectRequired("adj_must", /必填|adjacent|class|label-text/);
expectRequired("adj_red", /adjacent-star|星号/);
expectRequired("antd_req", /class|css-pseudo|伪元素|样式类/);
expectRequired("el_req", /class|样式类/);
expectRequired("data_req", /data/);

const optional = byName(visual, "optional_plain");
assert.equal(optional.required, false);
assert.equal(optional.labelSuggestsRequired, false);

console.log("extract visual/css required marks: ok");

// Element / admin UI: form-item label when label[for] mismatches generated input id;
// date-range two inputs; placeholder-only name; listbox options; vue props options; hidden fields.
const elementHtml = `<!DOCTYPE html>
<html><body>
<form class="el-form">
  <div class="el-form-item">
    <label class="el-form-item__label" for="trip-label">出差时间</label>
    <div class="el-form-item__content">
      <div class="el-date-editor el-date-editor--daterange el-input__wrapper">
        <input id="el-id-9300-131" class="el-range-input" placeholder="开始日期" readonly>
        <span class="el-range-separator">至</span>
        <input id="el-id-9300-132" class="el-range-input" placeholder="结束日期" readonly>
      </div>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">目的地</label>
    <div class="el-form-item__content">
      <div class="el-cascader">
        <input id="el-id-9300-137" class="el-input__inner" placeholder="选择省/市" readonly>
      </div>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">详细地址</label>
    <div class="el-form-item__content">
      <input id="el-id-9300-138" class="el-input__inner" placeholder="输入详细地址">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label" for="dock">对接内容</label>
    <div class="el-form-item__content">
      <input id="dock" name="dock" placeholder="请填写">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">状态</label>
    <div class="el-form-item__content">
      <div class="el-select">
        <input id="status-input" role="combobox" aria-controls="status-list" aria-expanded="false" readonly placeholder="请选择">
      </div>
    </div>
  </div>
  <div id="status-list" role="listbox" class="el-select-dropdown" style="display:none">
    <li class="el-select-dropdown__item" data-value="open">进行中</li>
    <li class="el-select-dropdown__item" data-value="done">已完成</li>
    <li class="el-select-dropdown__item is-disabled" data-value="cancel">已取消</li>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">字典</label>
    <div class="el-form-item__content">
      <div class="el-select" id="dict-wrap">
        <input id="dict-input" class="el-input__inner" readonly placeholder="请选择字典">
      </div>
    </div>
  </div>
  <div style="display:none">
    <div class="el-form-item">
      <label class="el-form-item__label">隐藏备注</label>
      <div class="el-form-item__content">
        <input id="hidden-note" name="hidden_note">
      </div>
    </div>
  </div>
  <div class="el-form-item">
    <div class="el-form-item__content">
      <input id="only-ph" placeholder="仅有占位符">
    </div>
  </div>
</form>
</body></html>`;

const elDom = new JSDOM(elementHtml, {
  url: "https://example.com/element-form",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
const dictWrap = elDom.window.document.getElementById("dict-wrap");
dictWrap.__vueParentComponent = {
  props: {
    options: [
      { label: "华北", value: "north" },
      { label: "华南", value: "south", disabled: true }
    ]
  }
};
load(elDom, "content/extract.js");
const elResult = elDom.window.extractFormFields();
assert.equal(elResult.ok, true);
const elFields = fieldsOf(elResult);

const start = elFields.find((f) => f.id === "el-id-9300-131");
assert.ok(start, "开始日期输入应抓到");
assert.match(start.label, /出差时间/);
assert.match(start.label, /开始日期/);
assert.ok(["date", "date-range"].includes(start.kind), "开始日期应为日期类，实际 " + start.kind);
assert.ok(start.labelSource === "form-item+placeholder" || start.labelSource === "form-item");

const end = elFields.find((f) => f.id === "el-id-9300-132");
assert.ok(end);
assert.match(end.label, /出差时间/);
assert.match(end.label, /结束日期/);

const region = elFields.find((f) => f.id === "el-id-9300-137");
assert.ok(region);
assert.equal(region.label, "目的地");
assert.equal(region.kind, "cascader");

const address = elFields.find((f) => f.id === "el-id-9300-138");
assert.ok(address);
assert.equal(address.label, "详细地址");
assert.equal(address.placeholder, "输入详细地址");

const dock = elFields.find((f) => f.id === "dock" || f.name === "dock");
assert.ok(dock);
assert.equal(dock.label, "对接内容");

const status = elFields.find((f) => f.id === "status-input");
assert.ok(status);
assert.equal(status.kind, "select");
assert.ok(status.options.some((o) => o.label === "进行中" && o.value === "open"));
assert.ok(status.options.some((o) => o.label === "已完成"));
assert.ok(status.options.some((o) => o.label === "已取消" && o.disabled));

const dict = elFields.find((f) => f.id === "dict-input");
assert.ok(dict);
assert.equal(dict.kind, "select");
assert.ok(dict.options.some((o) => o.label === "华北" && o.value === "north"));
assert.ok(dict.options.some((o) => o.label === "华南" && o.disabled));

const hiddenNote = elFields.find((f) => f.name === "hidden_note" || f.id === "hidden-note");
assert.ok(hiddenNote);
assert.equal(hiddenNote.hidden, true);
assert.match(hiddenNote.label, /隐藏备注/);

const onlyPh = elFields.find((f) => f.id === "only-ph");
assert.ok(onlyPh);
assert.equal(onlyPh.label, "仅有占位符");
assert.equal(onlyPh.labelSource, "placeholder");
assert.equal(onlyPh.nameFromPlaceholder, true);

const emptySelectHtml = `<!DOCTYPE html><body>
<form>
  <div class="el-form-item">
    <label class="el-form-item__label">空下拉</label>
    <div class="el-select"><input id="empty-select" class="el-input__inner" readonly></div>
  </div>
</form>
</body>`;
const emptyDom = new JSDOM(emptySelectHtml, { url: "https://example.com/empty", runScripts: "outside-only", pretendToBeVisual: true });
load(emptyDom, "content/extract.js");
const emptyResult = emptyDom.window.extractFormFields();
const emptyField = fieldsOf(emptyResult).find((f) => f.id === "empty-select");
assert.ok(emptyField);
assert.equal(emptyField.kind, "select");
assert.equal(emptyField.optionsNotRendered, true);

console.log("extract element/admin UI labels+options: ok");


// Table-layout labels, inactive tab/collapse fields, upload/switch/otp widgets
const layoutHtml = `<!DOCTYPE html><body>
<form id="layout">
  <table>
    <tr><th>客户名称</th><td><input name="customer" id="customer"></td></tr>
    <tr>
      <td class="label">联系电话</td>
      <td><input name="phone2" id="phone2"></td>
    </tr>
  </table>
  <dl>
    <dt>邮箱地址</dt>
    <dd><input name="mail2" id="mail2"></dd>
  </dl>
  <div>
    <span>工号</span>
    <input name="job_no" id="job_no" data-label="备用">
  </div>
  <div class="el-tabs">
    <div class="el-tab-pane is-active" aria-hidden="false">
      <label class="el-form-item__label">可见页</label>
      <input name="tab_visible" id="tab_visible">
    </div>
    <div class="el-tab-pane" aria-hidden="true" style="display:none">
      <div class="el-form-item">
        <label class="el-form-item__label">隐藏页字段</label>
        <input name="tab_hidden" id="tab_hidden">
      </div>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">附件</label>
    <div class="el-upload"><input type="file" name="file1" id="file1"></div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">启用</label>
    <div class="el-switch"><input type="checkbox" name="enabled" id="enabled"></div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">验证码</label>
    <div class="otp">
      <input name="otp1" maxlength="1" inputmode="numeric">
      <input name="otp2" maxlength="1" inputmode="numeric">
      <input name="otp3" maxlength="1" inputmode="numeric">
      <input name="otp4" maxlength="1" inputmode="numeric">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">远程字典</label>
    <div class="el-select el-select--filterable">
      <input id="remote_sel" class="el-input__inner" readonly placeholder="请选择">
    </div>
  </div>
  <div class="repeater">
    <div class="el-form-item"><label class="el-form-item__label">成员</label><input name="member" value=""></div>
    <button type="button">新增一行</button>
  </div>
  <input name="dup" id="dup-desktop">
  <div style="display:none"><input name="dup" id="dup-mobile"></div>
</form>
</body>`;

const layoutDom = new JSDOM(layoutHtml, {
  url: "https://example.com/layout",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
load(layoutDom, "content/extract.js");
const layoutResult = layoutDom.window.extractFormFields();
assert.equal(layoutResult.ok, true);
const layoutFields = fieldsOf(layoutResult);

const customer = layoutFields.find((f) => f.name === "customer");
assert.ok(customer);
assert.equal(customer.label, "客户名称");
assert.match(customer.labelSource, /table/);

const phone2 = layoutFields.find((f) => f.name === "phone2");
assert.ok(phone2);
assert.equal(phone2.label, "联系电话");

const mail2 = layoutFields.find((f) => f.name === "mail2");
assert.ok(mail2);
assert.equal(mail2.label, "邮箱地址");

const tabHidden = layoutFields.find((f) => f.name === "tab_hidden");
assert.ok(tabHidden);
assert.equal(tabHidden.hidden, true);
assert.match(tabHidden.hiddenReason || "", /未激活|display:none|隐藏/);

const file1 = layoutFields.find((f) => f.name === "file1");
assert.ok(file1);
assert.equal(file1.kind, "upload");

const enabled = layoutFields.find((f) => f.name === "enabled");
assert.ok(enabled);
assert.equal(enabled.kind, "switch");

const otp = layoutFields.find((f) => f.kind === "otp");
assert.ok(otp, "OTP 应合并");
assert.equal(otp.otpLength, 4);

const remote = layoutFields.find((f) => f.id === "remote_sel");
assert.ok(remote);
assert.equal(remote.kind, "select");
assert.equal(remote.optionsNotRendered, true);
assert.equal(!!remote.remoteSelect, false, "仅 filterable 不算接口获取");
assert.equal(remote.filterableSelect, true);
assert.equal(remote.optionSource || "unknown", "unknown");

const member = layoutFields.find((f) => f.name === "member");
assert.ok(member);
assert.ok((member.help || []).some((h) => /动态增行/.test(h.text)));

const dups = layoutFields.filter((f) => f.name === "dup");
assert.equal(dups.length, 1, "同名可见/隐藏应去重只留可见");
assert.equal(dups[0].hidden, false);

console.log("extract layout/widgets/otp/tabs: ok");


// 隐藏表单项：DOM 标签、Vue props.label、隐藏邻接文字、栅格列标题
const hiddenDom = new JSDOM(`<!doctype html><html><body>
  <form>
    <div class="el-form-item" style="display:none">
      <label class="el-form-item__label">隐藏职务</label>
      <div class="el-form-item__content">
        <div class="el-select">
          <input id="el-id-9300-9" name="hidden_dom_label" class="el-input__inner" role="combobox" readonly>
        </div>
      </div>
    </div>
    <div class="el-form-item" style="opacity:0">
      <div class="el-form-item__content">
        <div class="el-select">
          <input id="el-id-9300-153" name="hidden_vue_label" class="el-input__inner" role="combobox" readonly>
        </div>
      </div>
    </div>
    <div class="el-form-item" style="display:none">
      <div class="el-form-item__content">
        <div class="el-select">
          <input id="el-id-9300-151" name="hidden_select_option_key" class="el-input__inner" role="combobox" readonly>
        </div>
      </div>
    </div>
    <div style="display:none">
      <span class="field-title">分管领导</span>
      <input id="hidden_adj" name="hidden_adj" role="combobox">
    </div>
    <div class="el-row" style="display:none">
      <div class="el-col el-col-8"><span class="form-label">是否对接到总部</span></div>
      <div class="el-col el-col-16">
        <input id="grid_hidden" name="grid_hidden" role="combobox">
      </div>
    </div>
    <div class="el-form-item" style="display:none" label="配置人">
      <div class="el-form-item__content">
        <input id="attr_hidden" name="attr_hidden" role="combobox">
      </div>
    </div>
  </form>
</body></html>`, { url: "https://example.com/hidden-form", pretendToBeVisual: true, runScripts: "outside-only" });

load(hiddenDom, "content/extract.js");

const vueItem = hiddenDom.window.document.querySelector("#el-id-9300-153").closest(".el-form-item");
vueItem.__vueParentComponent = {
  type: { name: "ElFormItem" },
  props: { label: "负责人职级" }
};

const trapItem = hiddenDom.window.document.querySelector("#el-id-9300-151").closest(".el-form-item");
trapItem.__vueParentComponent = {
  type: { name: "ElSelect" },
  props: { label: "dictLabel", options: [{ label: "董事长", value: "1" }, { label: "总裁", value: "2" }] }
};
const trapInput = hiddenDom.window.document.querySelector("#el-id-9300-151");
trapInput.__vueParentComponent = {
  type: { name: "ElSelect" },
  props: { label: "dictLabel" }
};
trapItem.__config__ = { label: "对接职务" };
trapItem.__vueParentComponent = {
  type: { name: "ElFormItem" },
  props: { __config__: { label: "对接职务" }, label: "" }
};

const hiddenResult = hiddenDom.window.extractFormFields();
const hiddenFields = fieldsOf(hiddenResult);

function byFieldName(name) {
  const found = hiddenFields.filter((f) => f.name === name);
  assert.equal(found.length, 1, `应只有一个 name=${name}，实际 ${found.length}`);
  return found[0];
}

const hiddenDomLabel = byFieldName("hidden_dom_label");
assert.equal(hiddenDomLabel.label, "隐藏职务");
assert.equal(hiddenDomLabel.hidden, true);

const hiddenVueLabel = byFieldName("hidden_vue_label");
assert.equal(hiddenVueLabel.label, "负责人职级");
assert.equal(hiddenVueLabel.hidden, true);

const hiddenConfig = byFieldName("hidden_select_option_key");
assert.equal(hiddenConfig.label, "对接职务", "不要把 el-select 的 options 字段名 dictLabel 当成标题");
assert.notEqual(hiddenConfig.label, "dictLabel");

const hiddenAdj = byFieldName("hidden_adj");
assert.equal(hiddenAdj.label, "分管领导");

const hiddenGrid = byFieldName("grid_hidden");
assert.equal(hiddenGrid.label, "是否对接到总部");

const hiddenAttr = byFieldName("attr_hidden");
assert.equal(hiddenAttr.label, "配置人");

console.log("extract hidden/conditional labels: ok");


// 1.0.12: visible widget / form-item must not be marked hidden just because inner binding is opacity-0 / disabled
const orderHtml = `<!DOCTYPE html><html><body>
<form class="el-form">
  <div class="el-card">
    <div class="el-card__header">对接信息</div>
    <div class="el-card__body">
      <div class="el-form-item">
        <label class="el-form-item__label">对接时间</label>
        <div class="el-form-item__content">
          <div class="el-date-editor el-date-editor--daterange">
            <input id="dock-start" class="el-range-input" placeholder="开始日期" readonly>
            <span class="el-range-separator">至</span>
            <input id="dock-end" class="el-range-input" placeholder="结束日期" readonly>
          </div>
        </div>
      </div>
      <div class="el-form-item">
        <label class="el-form-item__label">对接类型</label>
        <div class="el-form-item__content">
          <div class="el-select">
            <div class="el-select__wrapper" role="combobox" aria-expanded="false">
              <span class="el-select__selected-item">请选择</span>
            </div>
            <div style="opacity:0;position:absolute;left:-9999px">
              <select name="dockType" id="dock-type-bind" disabled>
                <option value="">请选择</option>
                <option value="a">拜访</option>
              </select>
            </div>
          </div>
        </div>
      </div>
      <div class="el-form-item">
        <label class="el-form-item__label">地点</label>
        <div class="el-form-item__content">
          <div class="el-cascader">
            <input id="dock-region" class="el-input__inner" placeholder="选择省/市" readonly>
          </div>
          <input id="dock-address" class="el-input__inner" placeholder="输入详细地址">
        </div>
      </div>
      <div class="el-form-item" style="display:none">
        <label class="el-form-item__label">真正隐藏</label>
        <div class="el-form-item__content">
          <div class="el-select">
            <input id="truly-hidden" name="truly_hidden" class="el-input__inner" role="combobox" readonly>
          </div>
        </div>
      </div>
    </div>
  </div>
</form>
</body></html>`;

const orderDom = new JSDOM(orderHtml, {
  url: "https://example.com/dock",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
load(orderDom, "content/extract.js");
const orderResult = orderDom.window.extractFormFields();
assert.equal(orderResult.ok, true);
const orderForm = orderResult.forms[0];
const visible = orderForm.fields || [];
const hiddenOnly = orderForm.hiddenFields || [];

const startOrd = visible.find((f) => f.id === "dock-start");
const endOrd = visible.find((f) => f.id === "dock-end");
const typeOrd = visible.find((f) => f.name === "dockType" || /对接类型/.test(f.label || ""));
const regionOrd = visible.find((f) => f.id === "dock-region");
const addrOrd = visible.find((f) => f.id === "dock-address");
assert.ok(startOrd, "开始日期应在可见列表");
assert.ok(endOrd, "结束日期应在可见列表");
assert.ok(typeOrd, "对接类型应在可见列表，不应因内部 opacity:0 select 进隐藏区");
assert.equal(typeOrd.hidden, false);
assert.equal(typeOrd.disabled, false, "外壳未禁用时字段不应标已禁用");
assert.ok(regionOrd);
assert.ok(addrOrd);

const visIdx = (f) => visible.indexOf(f);
assert.ok(visIdx(startOrd) < visIdx(endOrd), "开始日期应在结束日期前");
assert.ok(visIdx(endOrd) < visIdx(typeOrd), "对接类型应紧跟在时间之后");
assert.ok(visIdx(typeOrd) < visIdx(regionOrd), "地点省市应在对接类型之后");
assert.ok(visIdx(regionOrd) < visIdx(addrOrd), "详细地址应在省市之后");

assert.equal(typeOrd.legend, "对接信息", "el-card 标题应对接到字段 legend");
assert.equal(startOrd.legend, "对接信息");
assert.equal(addrOrd.legend, "对接信息");

const trulyHidden = hiddenOnly.find((f) => f.name === "truly_hidden" || f.id === "truly-hidden") ||
  fieldsOf(orderResult).find((f) => f.name === "truly_hidden" || f.id === "truly-hidden");
assert.ok(trulyHidden, "display:none 表单项仍应进隐藏");
assert.equal(trulyHidden.hidden, true);
assert.equal(trulyHidden.legend, "对接信息");

// 侧栏表标题应是页面区块名，不是泛称「表单」
{
  const tableCtx = {};
  vm.createContext(tableCtx);
  vm.runInContext(fs.readFileSync(path.join(root, "shared/table.js"), "utf8"), tableCtx);
  const dockTables = tableCtx.FormTable.sections(orderResult);
  const visibleTitle = dockTables.find((s) => !s.hidden);
  assert.ok(visibleTitle, "应有可见区块表");
  assert.equal(visibleTitle.title, "对接信息");
  assert.notEqual(visibleTitle.title, "表单");
  const hiddenTitle = dockTables.find((s) => s.hidden);
  assert.ok(hiddenTitle);
  assert.equal(hiddenTitle.title, "对接信息 · 当前隐藏 / 可能条件显示");
}

console.log("extract visible-widget / order / false-hidden: ok");


// 1.0.13: option source — remote vs static vs filterable-only vs unknown
const optionSourceHtml = `<!DOCTYPE html><html><body>
<form>
  <div class="el-form-item">
    <label class="el-form-item__label">协办单位</label>
    <div class="el-select" id="remote-org-wrap">
      <input id="remote-org" class="el-input__inner" readonly placeholder="请选择">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">拜访类型</label>
    <div class="el-select" id="static-type-wrap">
      <input id="static-type" class="el-input__inner" readonly placeholder="请选择">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">可搜索本地</label>
    <div class="el-select el-select--filterable" id="filter-only-wrap">
      <input id="filter-only" class="el-input__inner" readonly placeholder="请选择">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">不明下拉</label>
    <div class="el-select">
      <input id="unknown-sel" class="el-input__inner" readonly>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">城市</label>
    <select id="native-city" name="city">
      <option value="">请选择</option>
      <option value="bj">北京</option>
      <option value="sh">上海</option>
    </select>
  </div>
</form>
</body></html>`;

const osDom = new JSDOM(optionSourceHtml, {
  url: "https://example.com/option-source",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
const remoteWrap = osDom.window.document.getElementById("remote-org-wrap");
remoteWrap.__vueParentComponent = {
  props: {
    remote: true,
    remoteMethod: function () {},
    dictUrl: "/api/org/list"
  }
};
const staticWrap = osDom.window.document.getElementById("static-type-wrap");
staticWrap.__vueParentComponent = {
  props: {
    options: [
      { label: "拜访", value: "visit" },
      { label: "会议", value: "meeting" }
    ]
  }
};
const staticItem = staticWrap.closest(".el-form-item");
staticItem.__config__ = { dataType: "static", label: "拜访类型" };

load(osDom, "content/extract.js");
const osResult = osDom.window.extractFormFields();
const osFields = fieldsOf(osResult);

const remoteOrg = osFields.find((f) => f.id === "remote-org");
assert.ok(remoteOrg);
assert.equal(remoteOrg.optionSource, "remote");
assert.equal(remoteOrg.remoteSelect, true);
assert.equal(remoteOrg.optionsNotRendered, true);
assert.equal(remoteOrg.optionSourceUrl, "/api/org/list");

const staticType = osFields.find((f) => f.id === "static-type");
assert.ok(staticType);
assert.equal(staticType.optionSource, "static");
assert.ok(staticType.options && staticType.options.length >= 2);
assert.ok(staticType.options.some((o) => o.label === "拜访"));
assert.equal(!!staticType.remoteSelect, false);

const filterOnly = osFields.find((f) => f.id === "filter-only");
assert.ok(filterOnly);
assert.equal(!!filterOnly.remoteSelect, false, "filterable 不是接口获取");
assert.equal(filterOnly.filterableSelect, true);
assert.equal(filterOnly.optionSource, "unknown");
assert.equal(filterOnly.optionsNotRendered, true);

const unknownSel = osFields.find((f) => f.id === "unknown-sel");
assert.ok(unknownSel);
assert.equal(unknownSel.optionsNotRendered, true);
assert.notEqual(unknownSel.optionSource, "remote");
assert.notEqual(unknownSel.optionSource, "static");

const nativeCity = osFields.find((f) => f.id === "native-city" || f.name === "city");
assert.ok(nativeCity);
assert.equal(nativeCity.optionSource, "static");
assert.ok(nativeCity.options.some((o) => o.label === "北京"));

console.log("extract option-source remote/static/filterable/unknown: ok");


// 1.0.15: remote placeholder / attrs.remote；radio-group 不当地名；隐藏无标签孤儿不刷屏
const fix15Html = `<!DOCTYPE html><html><body>
<form>
  <div class="el-form-item">
    <label class="el-form-item__label">单位1</label>
    <div class="el-form-item__content">
      <div class="el-select el-select--filterable" id="unit1-wrap">
        <div class="el-select__wrapper" role="combobox">
          <input id="unit1" class="el-select__input" placeholder="请输入机构名称">
        </div>
      </div>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">本地可搜</label>
    <div class="el-select el-select--filterable" id="local-filter-wrap">
      <input id="local-filter" class="el-input__inner" readonly placeholder="请选择">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">是否对接到总部</label>
    <div class="el-form-item__content">
      <div class="el-select" id="hq-select-wrap">
        <input id="hq-select" class="el-input__inner" readonly placeholder="请选择">
      </div>
    </div>
  </div>
  <div class="el-radio-group" role="radiogroup" aria-label="radio-group" style="display:none">
    <label><input type="radio" name="to_hq_dup" value="1">是</label>
    <label><input type="radio" name="to_hq_dup" value="0">否</label>
  </div>
  <div style="display:none">
    <div class="el-select">
      <input id="orphan-hidden" class="el-input__inner" role="combobox" readonly>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">attrs远程</label>
    <div class="el-select" id="attrs-remote-wrap">
      <input id="attrs-remote" class="el-input__inner" readonly placeholder="请选择">
    </div>
  </div>
</form>
</body></html>`;

const fix15Dom = new JSDOM(fix15Html, {
  url: "https://example.com/fix15",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
const hqWrap = fix15Dom.window.document.getElementById("hq-select-wrap");
hqWrap.__vueParentComponent = {
  props: { options: [{ label: "是", value: "1" }, { label: "否", value: "0" }] }
};
const attrsWrap = fix15Dom.window.document.getElementById("attrs-remote-wrap");
attrsWrap.__vueParentComponent = {
  props: {},
  attrs: { remote: true, remoteMethod: function () {}, "dict-url": "/api/corp/search" }
};

load(fix15Dom, "content/extract.js");
const fix15Result = fix15Dom.window.extractFormFields();
const fix15Fields = fieldsOf(fix15Result);

const unit1 = fix15Fields.find((f) => f.id === "unit1" || /单位1/.test(f.label || ""));
assert.ok(unit1, "单位1 应抓到");
assert.equal(unit1.optionSource, "remote", "请输入机构名称 + 可搜索 → 接口获取");
assert.equal(unit1.remoteSelect, true);

const localFilter = fix15Fields.find((f) => f.id === "local-filter");
assert.ok(localFilter);
assert.equal(!!localFilter.remoteSelect, false, "filterable + 请选择 不是接口");
assert.equal(localFilter.optionSource, "unknown");

const hq = fix15Fields.find((f) => /是否对接到总部/.test(f.label || ""));
assert.ok(hq);

const badRadio = fix15Fields.filter((f) => f.label === "radio-group" || f.label === "RadioGroup");
assert.equal(badRadio.length, 0, "字段名称不能是 radio-group");

const orphan = fix15Fields.filter((f) => f.id === "orphan-hidden");
assert.equal(orphan.length, 0, "无标签隐藏孤儿不应输出");

const unlabeledHidden = (fix15Result.forms[0].hiddenFields || []).filter((f) => !f.label || f.label === "（无标签）" || f.label === "");
// 允许有 name 的 csrf 类；不允许一堆空标题 Element 下拉
assert.ok(unlabeledHidden.every((f) => f.name), "无标题隐藏行若存在须有 name");

const attrsRemote = fix15Fields.find((f) => f.id === "attrs-remote");
assert.ok(attrsRemote);
assert.equal(attrsRemote.optionSource, "remote");
assert.equal(attrsRemote.optionSourceUrl, "/api/corp/search");

console.log("extract 1.0.15 remote-placeholder / radio-group / orphan: ok");

// 1.0.21: 区块标题、无 name 的是/否单选、同标签级联去重
assert.notEqual(name.legend, "示例注册表单", "页面 h1 不是字段区块标题");
assert.notEqual(nick.legend, "昵称", "字段自己的标签不是区块标题");

const fix21Html = `<!DOCTYPE html><html><body>
<h1>活动管理</h1>
<p>这里是一段很长的页面介绍，不应该被当成任何一个字段的区块标题。</p>
<form class="el-form" id="activity-form">
  <div class="el-divider el-divider--horizontal"><div class="el-divider__text is-left">基本信息</div></div>
  <div class="el-form-item is-required">
    <label class="el-form-item__label">活动名称</label>
    <div class="el-form-item__content">
      <input id="act-name" placeholder="请输入活动名称">
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">是否公开</label>
    <div class="el-form-item__content">
      <div class="el-radio-group" role="radiogroup">
        <label class="el-radio">
          <span class="el-radio__input"><input class="el-radio__original" type="radio" value="1" style="opacity:0"></span>
          <span class="el-radio__label">是</span>
        </label>
        <label class="el-radio">
          <span class="el-radio__input"><input class="el-radio__original" type="radio" value="0" style="opacity:0"></span>
          <span class="el-radio__label">否</span>
        </label>
      </div>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">是否置顶</label>
    <div class="el-form-item__content">
      <label class="el-radio"><input type="radio" value="1">是</label>
      <label class="el-radio"><input type="radio" value="0">否</label>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label" id="fee-label">是否收费</label>
    <div class="el-radio-group" role="radiogroup" aria-labelledby="fee-label">
      <div role="radio" aria-checked="false">是</div>
      <div role="radio" aria-checked="true">否</div>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">参与方式</label>
    <div class="el-checkbox-group">
      <label class="el-checkbox"><input type="checkbox" value="host">主办</label>
      <label class="el-checkbox"><input type="checkbox" value="run">承办</label>
    </div>
  </div>
  <div class="el-form-item">
    <label class="el-form-item__label">活动简介</label>
    <div class="el-form-item__content">
      <div class="el-cascader">
        <input class="el-input__inner" readonly placeholder="请选择">
        <div class="el-cascader-panel" style="display:none">
          <div class="el-cascader-node" data-value="a">市投发委办</div>
          <div class="el-cascader-node" data-value="b">市直部门</div>
          <label class="el-checkbox"><input type="checkbox" value="a">市投发委办</label>
        </div>
      </div>
    </div>
  </div>
  <div class="el-form-item" style="display:none">
    <label class="el-form-item__label">活动简介</label>
    <div class="el-form-item__content">
      <div class="el-cascader">
        <input class="el-input__inner" readonly placeholder="请选择">
        <div class="el-cascader-panel" style="display:none">
          <div class="el-cascader-node" data-value="a">市投发委办</div>
          <div class="el-cascader-node" data-value="b">市直部门</div>
        </div>
      </div>
    </div>
  </div>
  <div class="el-form-item" style="display:none">
    <label class="el-form-item__label">活动简介</label>
    <div class="el-form-item__content">
      <div class="el-cascader">
        <input class="el-input__inner" readonly placeholder="请选择">
        <div class="el-cascader-panel" style="display:none">
          <div class="el-cascader-node" data-value="a">市投发委办</div>
          <div class="el-cascader-node" data-value="b">市直部门</div>
        </div>
      </div>
    </div>
  </div>
  <div class="el-form-item"><label class="el-form-item__label">备注</label><input id="note-1"></div>
  <div class="el-form-item"><label class="el-form-item__label">备注</label><input id="note-2"></div>
</form>
<div>
  <div>报名信息</div>
  <form class="el-form" id="signup-form">
    <div class="el-form-item">
      <label class="el-form-item__label">联系人</label>
      <input id="contact-name">
    </div>
  </form>
</div>
<div class="el-tabs">
  <div class="el-tabs__header">
    <div class="el-tabs__item is-active" id="tab-base" role="tab">基本信息</div>
  </div>
  <div class="el-tabs__content">
    <div class="el-tab-pane" role="tabpanel" aria-labelledby="tab-base">
      <div class="el-form-item">
        <label class="el-form-item__label">页签字段</label>
        <input id="tab-field">
      </div>
    </div>
  </div>
</div>
</body></html>`;

const fix21Dom = new JSDOM(fix21Html, {
  url: "https://example.com/activity",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
load(fix21Dom, "content/extract.js");
const fix21Result = fix21Dom.window.extractFormFields();
const fix21Fields = fieldsOf(fix21Result);

const actName = fix21Fields.find((f) => f.id === "act-name");
assert.ok(actName, "活动名称应抓到");
assert.equal(actName.label, "活动名称");
assert.equal(actName.legend, "基本信息", "分割线标题应作为区块名");
assert.notEqual(actName.legend, "活动管理");

const openRadios = fix21Fields.filter((f) => f.label === "是否公开" || f.label === "是" || f.label === "否");
const openGroup = fix21Fields.filter((f) => f.label === "是否公开");
assert.equal(openGroup.length, 1, "是否公开只应有一行");
assert.equal(openGroup[0].kind, "radio-group");
assert.deepEqual([...openGroup[0].options].map((o) => o.label), ["是", "否"]);
assert.equal(openGroup[0].hidden, false, "内部 input 透明时仍算可见单选");
assert.equal(openGroup[0].optionSource, "static");
assert.equal(openRadios.filter((f) => f.label === "是" || f.label === "否").length, 0, "是/否不能各自成为字段名");

const pinGroup = fix21Fields.filter((f) => f.label === "是否置顶");
assert.equal(pinGroup.length, 1, "同一表单项里的单选要合并");
assert.equal(pinGroup[0].kind, "radio-group");
assert.deepEqual([...pinGroup[0].options].map((o) => o.label), ["是", "否"]);

const feeGroup = fix21Fields.filter((f) => f.label === "是否收费");
assert.equal(feeGroup.length, 1, "role=radio 也要按组收成一行");
assert.equal(feeGroup[0].kind, "radio-group");
assert.deepEqual([...feeGroup[0].options].map((o) => o.label), ["是", "否"]);

const joinGroup = fix21Fields.filter((f) => f.label === "参与方式");
assert.equal(joinGroup.length, 1);
assert.equal(joinGroup[0].kind, "checkbox-group");
assert.deepEqual([...joinGroup[0].options].map((o) => o.label), ["主办", "承办"]);

const intro = fix21Fields.filter((f) => f.label === "活动简介");
assert.equal(intro.length, 1, "同标签同选项的级联只留一行");
assert.equal(intro[0].kind, "cascader");
assert.equal(intro[0].hidden, false, "应留下可见的那一份");
assert.ok(intro[0].options.some((o) => o.label === "市投发委办"));
assert.ok(intro[0].options.some((o) => o.label === "市直部门"));
assert.equal(fix21Fields.filter((f) => f.label === "市投发委办").length, 0, "级联面板里的勾选框不是字段");

const notes = fix21Fields.filter((f) => f.id === "note-1" || f.id === "note-2");
assert.equal(notes.length, 2, "不同行的同名文本框不要被级联去重规则吃掉");

const contact = fix21Fields.find((f) => f.id === "contact-name");
assert.ok(contact);
assert.equal(contact.legend, "报名信息", "表单紧邻的短标题应作为区块名");
assert.notEqual(contact.legend, "活动管理");

const tabField = fix21Fields.find((f) => f.id === "tab-field");
assert.ok(tabField);
assert.equal(tabField.legend, "基本信息", "页签名应作为该页签里字段的区块标题");

const tableCtx21 = {};
vm.createContext(tableCtx21);
vm.runInContext(fs.readFileSync(path.join(root, "shared/table.js"), "utf8"), tableCtx21);
const sections21 = tableCtx21.FormTable.sections(fix21Result);
const basicSection = sections21.find((section) => section.title === "基本信息" && section.rows.some((row) => row.name === "活动名称"));
assert.ok(basicSection, "侧栏表标题应为基本信息");
assert.ok(basicSection.rows.some((row) => row.name === "是否公开" && row.type === "单选"));
assert.equal(basicSection.rows.filter((row) => row.name === "活动简介").length, 1);
assert.ok(!sections21.some((section) => section.title === "未命名区块"), "有标题依据时不应再出现未命名区块");
assert.ok(sections21.some((section) => section.title === "报名信息"));

console.log("extract 1.0.21 section / radio-group / cascader dedupe: ok");

// 1.0.22: 标题在 el-form 外层，或是 title/bar/分割线短标题时，侧栏表标题用该文案
const sectionHtml = `<!DOCTYPE html><html><body>
<h1>活动管理</h1>
<p>这里是一段很长的页面介绍，不应该被当成任何一个字段的区块标题。</p>
<div class="el-dialog" role="dialog">
  <div class="el-dialog__header"><span class="el-dialog__title">编辑活动</span></div>
  <div class="el-dialog__body">
    <div class="block">
      <div class="block-head"><span class="title">基本信息</span></div>
      <div class="block-body">
        <form class="el-form">
          <div class="el-form-item">
            <label class="el-form-item__label">活动名称</label>
            <div class="el-form-item__content"><input id="sec-name"></div>
          </div>
        </form>
      </div>
    </div>
    <form class="el-form">
      <span class="title">主办信息</span>
      <div class="el-form-item">
        <label class="el-form-item__label">主办方</label>
        <div class="el-form-item__content"><input id="sec-host"></div>
      </div>
      <div class="title-bar">承办信息</div>
      <div class="el-form-item">
        <label class="el-form-item__label">承办方</label>
        <div class="el-form-item__content"><input id="sec-org"></div>
      </div>
      <div class="ant-divider ant-divider-horizontal"><span class="ant-divider-inner-text">人员信息</span></div>
      <div class="ant-form-item">
        <div class="ant-form-item-label"><label>联系人</label></div>
        <div class="ant-form-item-control"><input id="sec-person"></div>
      </div>
      <div class="el-form-item"><label class="el-form-item__label">补充说明</label></div>
      <div class="el-form-item">
        <label class="el-form-item__label">备注</label>
        <div class="el-form-item__content"><input id="sec-note"></div>
      </div>
    </form>
  </div>
</div>
</body></html>`;

const sectionDom = new JSDOM(sectionHtml, {
  url: "https://example.com/sections",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
load(sectionDom, "content/extract.js");
const sectionResult = sectionDom.window.extractFormFields();
const sectionFields = fieldsOf(sectionResult);

function legendById(id) {
  const field = sectionFields.find((item) => item.id === id);
  assert.ok(field, "应抓到 " + id);
  return field.legend;
}

assert.equal(legendById("sec-name"), "基本信息", "表单外层 head 里的标题应被读到");
assert.notEqual(legendById("sec-name"), "编辑活动", "对话框标题不是区块名");
assert.notEqual(legendById("sec-name"), "活动管理");
assert.equal(legendById("sec-host"), "主办信息", "span.title 应作为上方区块标题");
assert.equal(legendById("sec-org"), "承办信息", "title-bar 应作为上方区块标题");
assert.equal(legendById("sec-person"), "人员信息", "分割线内文应作为区块标题");
assert.equal(legendById("sec-note"), "补充说明", "没有控件的表单项标题应作为区块标题");

const sectionTableCtx = {};
vm.createContext(sectionTableCtx);
vm.runInContext(fs.readFileSync(path.join(root, "shared/table.js"), "utf8"), sectionTableCtx);
const sectionTables = sectionTableCtx.FormTable.sections(sectionResult);
const sectionTitles = sectionTables.map((item) => item.title);
assert.ok(sectionTitles.indexOf("基本信息") !== -1);
assert.ok(sectionTitles.indexOf("主办信息") !== -1);
assert.ok(sectionTitles.indexOf("承办信息") !== -1);
assert.ok(sectionTitles.indexOf("人员信息") !== -1);
assert.ok(sectionTitles.indexOf("补充说明") !== -1);
assert.ok(sectionTitles.indexOf("未命名区块") === -1, "这些字段都有标题依据，不应再是未命名区块");
assert.ok(sectionTitles.indexOf("编辑活动") === -1);

console.log("extract 1.0.22 wrapped section titles: ok");

const layuiHtml = `<!DOCTYPE html><body><form class="layui-form">
<div class="layui-form-item">
  <label class="layui-control-label layui-col-lg2">申请日期</label>
  <div class="layui-col-lg4"><input type="text" name="BaoMingRiQi" class="layui-input"></div>
  <label class="layui-control-label layui-col-lg2">申请人</label>
  <div class="layui-col-lg4"><input type="text" name="ShouLiRen" class="layui-input"></div>
</div>
<div class="layui-form-item">
  <label class="layui-control-label layui-col-lg2">性别</label>
  <div class="layui-col-lg4">
    <select name="XingBie"><option value="">请选择</option><option value="男">男</option><option value="女">女</option></select>
    <div class="layui-unselect layui-form-select">
      <div class="layui-select-title"><input type="text" placeholder="请选择" readonly class="layui-input layui-unselect"></div>
      <dl class="layui-anim layui-anim-upbit"><dd lay-value="" class="layui-select-tips">请选择</dd><dd lay-value="男">男</dd></dl>
    </div>
  </div>
</div>
<div class="layui-form-item">
  <label class="layui-control-label layui-col-lg2">准驾车型</label>
  <div class="layui-col-lg4">
    <select id="JiaShiZhengZhunJiaCheXing" xm-select="JiaShiZhengZhunJiaCheXing"><option value="">请选择</option><option value="C1">C1</option></select>
    <div class="xm-select-parent">
      <div class="xm-form-select">
        <input class="xm-hide-input" type="text" name="JiaShiZhengZhunJiaCheXing">
        <div class="xm-select-title">
          <div class="xm-input xm-select"><div class="xm-select-label"><input type="text" class="xm-input xm-select-input"></div></div>
          <div class="xm-select--suffix"><input type="text" placeholder="请选择" readonly class="xm-input"></div>
        </div>
      </div>
    </div>
  </div>
</div>
</form>
<div class="layui-inline">
  <label class="layui-form-label" for="ShenFenZhengHaoMa">证件号码</label>
  <div class="layui-input-inline"><input type="text" name="ShenFenZhengHaoMa" class="layui-input"></div>
</div>
<div class="layui-table-page">
  <input type="text" class="layui-input" value="1">
  <select name="pageSize"><option>10 条/页</option></select>
</div>
</body>`;

const layuiDom = new JSDOM(layuiHtml, {
  url: "https://example.com/layui",
  runScripts: "outside-only",
  pretendToBeVisual: true
});
load(layuiDom, "content/extract.js");
const layuiFields = fieldsOf(layuiDom.window.extractFormFields());
function layuiField(name) {
  return layuiFields.filter((field) => field.name === name);
}

assert.equal(layuiField("BaoMingRiQi")[0].label, "申请日期", "同一表单项里两组标签要各归各的控件");
assert.equal(layuiField("ShouLiRen")[0].label, "申请人");
assert.equal(layuiField("ShenFenZhengHaoMa")[0].label, "证件号码", "label 的 for 写成 name 时也要认领");

const sexFields = layuiField("XingBie");
assert.equal(sexFields.length, 1, "layui 原生 select 和显示框只能留一行");
assert.equal(sexFields[0].label, "性别");
assert.equal(sexFields[0].kind, "select");
assert.equal(sexFields[0].options.length, 3);

const zhunJia = layuiFields.filter((field) => field.id === "JiaShiZhengZhunJiaCheXing");
assert.equal(zhunJia.length, 1, "xm-select 的隐藏镜像和显示框要合并成一行");
assert.equal(zhunJia[0].kind, "select");
assert.equal(zhunJia[0].label, "准驾车型");
assert.ok(layuiFields.every((field) => field.label.indexOf("（请选择）") === -1), "空选项文案不该当字段名后缀");
assert.ok(layuiFields.every((field) => field.name !== "pageSize"), "分页条不算表单字段");
console.log("extract layui label and mirror fields: ok");

const dedupeCtx = {};
vm.createContext(dedupeCtx);
vm.runInContext(fs.readFileSync(path.join(root, "shared/table.js"), "utf8"), dedupeCtx);
function fakeField(id, label) {
  return {
    id: id, name: id, label: label, kind: "text", type: "text",
    required: false, options: [], help: [], constraints: {}, hidden: false
  };
}
const dupExtraction = {
  forms: [
    { label: "搜索信息", fields: [fakeField("XingMing", "姓名"), fakeField("BaoMingRiQiCong", "报名申请日期从")], hiddenFields: [] },
    { label: "搜索信息", fields: [fakeField("XingMing", "姓名"), fakeField("BaoMingRiQiCong", "报名申请日期从")], hiddenFields: [] }
  ]
};
const dupSections = dedupeCtx.FormTable.sections(dupExtraction);
const dupRows = dupSections.reduce((sum, section) => sum + section.rows.length, 0);
assert.equal(dupRows, 2, "两个 iframe 里同样的字段只留一份");
assert.equal(dupSections.length, 1);
console.log("extract duplicate frames dedupe: ok");
