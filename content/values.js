/**
 * 读取当前页已填值 / 按模版写入可见字段。
 * 与 extractFormFields 一样整段注入；只在用户点「保存模版 / 应用模版」时调用。
 * 不点提交或登录按钮。账号和可见密码可读写；csrf / 蜜罐 / 文件框不读写。
 */
function captureFilledValues() {
  "use strict";

  var MAX = 200;
  var SKIP_TYPES = { hidden: 1, file: 1, button: 1, submit: 1, reset: 1, image: 1 };

  function clip(text, n) {
    text = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (!text) return "";
    return text.length > (n || 200) ? text.slice(0, n || 200) : text;
  }

  function isBlockedName(name) {
    name = String(name || "").toLowerCase();
    // 账号、密码本身要保存；令牌 / 蜜罐 / csrf 仍排除
    return /csrf|token|api[_-]?key|authorization|honeypot|trap/.test(name);
  }

  function isOffscreen(el) {
    try {
      var style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return true;
      // 未声明 opacity 时计算值可能是空字符串；只有明确为 0 才算藏起来。
      if (style.opacity === "0") return true;
      // 明确甩出屏幕的蜜罐；宽高为 0 在部分环境（如无布局引擎）不可靠，不单独当隐藏
      var left = parseFloat(style.left);
      if (style.position === "absolute" && !Number.isNaN(left) && left < -9000) return true;
      var rect = el.getBoundingClientRect();
      if (rect.right < -9000 || rect.left < -9000) return true;
    } catch (err) {}
    return false;
  }

  function labelNear(el) {
    if (!el) return "";
    if (el.id) {
      var labels = document.getElementsByTagName("label");
      for (var i = 0; i < labels.length; i += 1) {
        if (labels[i].htmlFor === el.id) return clip(labels[i].textContent, 80);
      }
    }
    var wrap = el.closest("label");
    if (wrap) return clip(wrap.textContent, 80);
    var item = el.closest(".el-form-item, .ant-form-item");
    if (item) {
      var lab = item.querySelector(".el-form-item__label, .ant-form-item-label");
      if (lab) return clip(lab.textContent, 80);
    }
    return clip(el.getAttribute("aria-label") || el.getAttribute("placeholder") || "", 80);
  }

  function fieldKey(el) {
    var id = el.id || "";
    var name = el.getAttribute("name") || "";
    if (id) return "id:" + id;
    if (name) return "name:" + name;
    var label = labelNear(el);
    if (label) return "label:" + label;
    return "";
  }

  function readNative(el) {
    var tag = el.tagName.toLowerCase();
    var type = (el.getAttribute("type") || "text").toLowerCase();
    if (SKIP_TYPES[type]) return null;
    if (isBlockedName(el.name) || isBlockedName(el.id)) return null;
    if (type === "checkbox" || type === "radio") {
      return {
        kind: type,
        value: el.checked ? (el.value || "on") : "",
        checked: !!el.checked
      };
    }
    if (tag === "select") {
      if (el.multiple) {
        var picked = [];
        Array.prototype.forEach.call(el.options || [], function (opt) {
          if (opt.selected) picked.push(opt.value || opt.textContent || "");
        });
        return { kind: "select", value: picked.join("\n"), values: picked, multiple: true };
      }
      return { kind: "select", value: el.value || "" };
    }
    if (tag === "textarea" || tag === "input") {
      return { kind: type === "text" ? "text" : type, value: el.value || "" };
    }
    return null;
  }

  var page = { title: document.title || "", url: location.href || "" };
  var fields = [];
  var seen = {};
  var nodes = document.querySelectorAll("input, textarea, select");
  Array.prototype.forEach.call(nodes, function (el) {
    if (fields.length >= MAX) return;
    var type = ((el.getAttribute("type") || "") + "").toLowerCase();
    if (SKIP_TYPES[type]) return;
    if (isBlockedName(el.name) || isBlockedName(el.id)) return;
    // 蜜罐：完全不可见的不存
    if (isOffscreen(el) && type !== "checkbox" && type !== "radio") return;
    var key = fieldKey(el);
    if (!key || seen[key]) return;
    var read = readNative(el);
    if (!read) return;
    // 空值不进模版，避免把空白当填写结果
    if (!read.checked && !(read.value || "").trim() && !(read.values && read.values.length)) return;
    seen[key] = 1;
    fields.push({
      key: key,
      id: el.id || "",
      name: el.getAttribute("name") || "",
      label: labelNear(el),
      kind: read.kind,
      type: type || el.tagName.toLowerCase(),
      value: read.value || "",
      values: read.values || null,
      checked: read.checked,
      multiple: !!read.multiple
    });
  });

  var origin = "";
  var pathname = "";
  try {
    origin = location.origin || "";
    pathname = location.pathname || "/";
  } catch (err) {}

  return {
    ok: true,
    page: page,
    match: { origin: origin, pathname: pathname },
    fields: fields,
    skippedSensitive: true
  };
}

function applyTemplateValues(entries) {
  "use strict";

  var SKIP_TYPES = { hidden: 1, file: 1, button: 1, submit: 1, reset: 1, image: 1 };

  function isBlockedName(name) {
    name = String(name || "").toLowerCase();
    return /csrf|token|api[_-]?key|authorization|honeypot|trap/.test(name);
  }

  function fire(el) {
    try {
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (err) {}
  }

  function findByKey(entry) {
    if (entry.id) {
      var byId = document.getElementById(entry.id);
      if (byId) return byId;
    }
    if (entry.name) {
      var list = document.getElementsByName(entry.name);
      if (list && list.length) {
        if ((entry.kind === "radio" || entry.type === "radio") && entry.value) {
          for (var i = 0; i < list.length; i += 1) {
            if (list[i].value === entry.value) return list[i];
          }
        }
        return list[0];
      }
    }
    return null;
  }

  function setNative(el, entry) {
    var tag = el.tagName.toLowerCase();
    var type = (el.getAttribute("type") || "text").toLowerCase();
    if (SKIP_TYPES[type]) return { ok: false, reason: "敏感或不可写类型" };
    if (isBlockedName(el.name) || isBlockedName(el.id)) return { ok: false, reason: "敏感字段名" };
    if (el.disabled || el.readOnly) return { ok: false, reason: "只读或已禁用" };

    if (type === "checkbox") {
      var want = entry.checked === true || entry.value === "on" || entry.value === "true" || entry.value === el.value;
      if (!!el.checked === !!want) return { ok: true, unchanged: true };
      el.checked = !!want;
      fire(el);
      return { ok: true };
    }
    if (type === "radio") {
      if (entry.value && el.value !== entry.value) {
        // 尝试同名匹配
        var group = document.getElementsByName(el.name || "");
        var found = null;
        Array.prototype.forEach.call(group, function (node) {
          if (!found && node.value === entry.value) found = node;
        });
        if (!found) return { ok: false, reason: "找不到对应单选项" };
        el = found;
      }
      if (el.checked) return { ok: true, unchanged: true };
      el.checked = true;
      fire(el);
      return { ok: true };
    }
    if (tag === "select") {
      if (entry.multiple && entry.values && entry.values.length) {
        var map = {};
        entry.values.forEach(function (v) { map[String(v)] = 1; });
        Array.prototype.forEach.call(el.options || [], function (opt) {
          opt.selected = !!(map[opt.value] || map[String(opt.textContent || "").trim()]);
        });
        fire(el);
        return { ok: true };
      }
      var val = entry.value == null ? "" : String(entry.value);
      var matched = false;
      Array.prototype.forEach.call(el.options || [], function (opt) {
        if (matched) return;
        if (opt.value === val || String(opt.textContent || "").trim() === val) {
          el.value = opt.value;
          matched = true;
        }
      });
      if (!matched) return { ok: false, reason: "下拉没有对应选项" };
      fire(el);
      return { ok: true };
    }
    if (tag === "textarea" || tag === "input") {
      var next = entry.value == null ? "" : String(entry.value);
      if (el.value === next) return { ok: true, unchanged: true };
      el.value = next;
      fire(el);
      // Element Plus / Ant 常见外壳：同步内层展示
      try {
        var host = el.closest(".el-input, .el-textarea, .ant-input-affix-wrapper, .ant-input");
        if (host && host.__vueParentComponent && host.__vueParentComponent.emit) {
          // 尽力触发；失败忽略
        }
      } catch (err) {}
      return { ok: true };
    }
    return { ok: false, reason: "不支持的控件" };
  }

  var filled = 0;
  var skipped = [];
  (entries || []).forEach(function (entry) {
    if (!entry) return;
    if (isBlockedName(entry.name) || isBlockedName(entry.id) || isBlockedName(entry.key)) {
      skipped.push({ key: entry.key || entry.name || entry.id || entry.label || "", reason: "敏感字段，已跳过" });
      return;
    }
    if (/hidden|file/i.test(String(entry.kind || entry.type || ""))) {
      skipped.push({ key: entry.key || entry.label || "", reason: "不写入隐藏或文件字段" });
      return;
    }
    var el = findByKey(entry);
    if (!el) {
      skipped.push({ key: entry.key || entry.label || entry.name || entry.id || "", reason: "页面上找不到对应字段" });
      return;
    }
    var result = setNative(el, entry);
    if (result && result.ok) filled += 1;
    else skipped.push({ key: entry.key || entry.label || "", reason: (result && result.reason) || "写入失败" });
  });

  return {
    ok: true,
    filled: filled,
    skipped: skipped,
    submitted: false
  };
}

if (typeof globalThis !== "undefined") {
  globalThis.captureFilledValues = captureFilledValues;
  globalThis.applyTemplateValues = applyTemplateValues;
}
