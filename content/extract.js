/**
 * 从当前文档抽取表单控件。
 *
 * 这个函数会被 chrome.scripting.executeScript 整段注入到页面里，
 * 所以所有辅助函数都必须写在函数体内部，不能依赖外面的变量。
 * 它只读 DOM，不改页面，也不读取用户已经填进文本框、密码框和隐藏域的值。
 */
function extractFormFields() {
  "use strict";

  var MAX_OPTIONS = 60;
  var MAX_TEXT = 200;
  var MAX_HELP = 4;
  var MAX_FIELDS = 200;

  var IGNORE_INPUT_TYPES = { button: 1, submit: 1, reset: 1, image: 1 };
  var NATIVE_SELECTOR = "input, textarea, select";
  var CUSTOM_SELECTOR = [
    "[contenteditable='true']",
    "[contenteditable='']",
    "[role='textbox']",
    "[role='searchbox']",
    "[role='combobox']",
    "[role='listbox']",
    "[role='spinbutton']",
    "[role='slider']",
    "[role='checkbox']",
    "[role='radio']",
    "[role='switch']",
    ".el-switch",
    ".ant-switch",
    ".n-switch",
    ".arco-switch",
    ".van-switch",
    ".el-rate",
    ".ant-rate",
    ".el-upload",
    ".ant-upload",
    ".el-tree-select",
    ".ant-tree-select",
    ".el-transfer",
    ".ant-transfer",
    ".el-select-v2",
    ".el-color-picker",
    ".ant-color-picker",
    ".ql-editor",
    ".tox-edit-area",
    ".w-e-text-container",
    ".ck-editor__editable",
    ".CodeMirror",
    ".cm-editor",
    ".monaco-editor"
  ].join(", ");
  // 可见组件外壳：优先按外壳判断显隐/禁用，避免把内部 opacity:0 绑定控件当成隐藏字段。
  var WIDGET_HOST_SELECTOR = [
    ".el-select",
    ".el-select-v2",
    ".el-date-editor",
    ".el-cascader",
    ".el-tree-select",
    ".el-color-picker",
    ".el-input-number",
    ".ant-select",
    ".ant-picker",
    ".ant-cascader",
    ".ant-tree-select",
    ".ant-input-number",
    ".n-select",
    ".n-date-picker",
    ".n-cascader",
    ".n-input-number",
    ".arco-select",
    ".arco-picker",
    ".arco-cascader",
    ".ivu-select",
    ".layui-form-select",
    "[role='combobox']"
  ].join(", ");
  var HINT_SELECTOR = [
    "small",
    "[role='note']",
    "[role='alert']",
    ".help",
    ".hint",
    ".form-text",
    ".form-hint",
    ".description",
    ".field-hint",
    ".invalid-feedback",
    ".valid-feedback",
    ".ant-form-item-extra",
    ".ant-form-item-explain",
    ".el-form-item__error",
    ".el-form-item__extra",
    "[class*='helper']",
    "[class*='hint']",
    "[class*='Help']"
  ].join(", ");
  // 单选/多选组外壳。没有共同 name 时也靠这些节点把「是 / 否」收成一行。
  var CHOICE_GROUP_SELECTOR = [
    "[role='radiogroup']",
    ".el-radio-group",
    ".el-checkbox-group",
    ".ant-radio-group",
    ".ant-checkbox-group",
    ".n-radio-group",
    ".n-checkbox-group",
    ".arco-radio-group",
    ".arco-checkbox-group",
    ".van-radio-group",
    ".van-checkbox-group",
    ".ivu-radio-group",
    ".ivu-checkbox-group"
  ].join(", ");
  // 下拉 / 级联 / 日期面板里的 input 是选项或列筛选，不是又一个字段。
  var OPTION_POPUP_SELECTOR = [
    ".el-select-dropdown",
    ".el-cascader__dropdown",
    ".el-cascader-panel",
    ".el-cascader-menu",
    ".el-picker-panel",
    ".el-time-panel",
    ".el-autocomplete-suggestion",
    ".ant-select-dropdown",
    ".ant-cascader-dropdown",
    ".ant-cascader-menus",
    ".ant-picker-dropdown",
    ".n-cascader-menu",
    ".n-base-select-menu",
    ".arco-select-popup",
    ".arco-cascader-panel",
    ".ivu-select-dropdown",
    ".ivu-cascader-menu"
  ].join(", ");
  // 区块标题。只认页面上真有的标题节点，不拿字段标签凑。
  var SECTION_TITLE_SELECTOR = [
    "h1", "h2", "h3", "h4", "h5", "h6",
    "legend",
    ".el-divider__text",
    ".el-card__header",
    ".el-collapse-item__header",
    ".el-collapse-item__title",
    ".el-descriptions__title",
    ".el-tabs__item",
    ".ant-card-head-title",
    ".ant-collapse-header",
    ".ant-collapse-header-text",
    ".ant-pro-card-title",
    ".ant-descriptions-title",
    ".ant-tabs-tab",
    ".n-card-header__main",
    ".n-card-header",
    ".n-collapse-item__header-main",
    ".arco-card-header-title",
    ".arco-card-header",
    ".arco-collapse-item-header-title",
    ".ivu-card-head",
    ".section-title",
    ".form-title",
    ".form-block-title",
    ".form-group-title",
    ".block-title",
    ".card-title",
    ".panel-title",
    ".group-title",
    ".module-title",
    ".header-title",
    ".form-item-title",
    ".item-title",
    ".title-bar",
    ".bar-title",
    ".section-header",
    ".section-head",
    ".block-header",
    ".block-head",
    ".form-header",
    ".form-head",
    ".box-title",
    ".box-header",
    ".panel-heading",
    ".panel-header",
    ".el-divider",
    ".ant-divider",
    ".ant-divider-inner-text",
    ".ivu-divider",
    ".ivu-divider-inner-text",
    ".n-divider",
    ".n-divider__title",
    ".arco-divider",
    ".arco-divider-text",
    "[class*='section-title']",
    "[class*='block-title']",
    "[class*='group-title']",
    "[class*='form-title']",
    "[class*='title-bar']",
    "[class*='divider-text']",
    "[class*='divider__text']"
  ].join(", ");

  var notes = [
    "只读取 DOM 中的标签、属性和附近提示。",
    "自定义 JavaScript 校验和服务端规则不在抽取结果里，不能当成已确认的规则。",
    "没有读取文本框、密码框和隐藏域里的当前值。",
    "不会点击下拉或选项去展开尚未渲染的条件字段；未挂载的字典选项若读不到会在字段说明里标明。",
    "封闭 Shadow DOM 与跨域 iframe 读不到；富文本只标记编辑器存在，不读取正文。"
  ];
  var blockedFrames = 0;
  var truncatedFields = false;
  var truncatedOptions = false;

  function normalize(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function clip(text, max) {
    var value = normalize(text);
    if (value.length <= max) return value;
    return value.slice(0, max) + "…";
  }

  function cssEscape(value) {
    if (typeof CSS !== "undefined" && CSS.escape) return CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function ownerDocument(el) {
    return el.ownerDocument || document;
  }

  function computed(el) {
    var view = ownerDocument(el).defaultView || window;
    return view.getComputedStyle(el);
  }

  /**
   * 无布局环境（例如测试用的 jsdom）里，根元素也没有盒子。
   * 这时不能把「没有 client rect」当成隐藏，否则所有字段都会被误判。
   * 真正的 Chrome 页面里 html 一定有盒子，隐藏判断仍会看占位。
   */
  function layoutUnavailable(doc) {
    var root = doc.documentElement;
    if (!root || typeof root.getClientRects !== "function") return true;
    if (root.getClientRects().length > 0) return false;
    try {
      return computed(root).display !== "none";
    } catch (err) {
      return true;
    }
  }

  function eachAncestor(el, visit) {
    var node = el;
    while (node) {
      var parent = node.parentElement;
      if (parent) {
        if (visit(parent)) return true;
        node = parent;
        continue;
      }
      var root = node.getRootNode && node.getRootNode();
      if (root && root.host) {
        if (visit(root.host)) return true;
        node = root.host;
        continue;
      }
      break;
    }
    return false;
  }

  function isFormItemNode(node) {
    if (!node || node.nodeType !== 1) return false;
    var i;
    for (i = 0; i < FORM_ITEM_RULES.length; i += 1) {
      try {
        if (node.matches && node.matches(FORM_ITEM_RULES[i].item)) return true;
      } catch (err) {}
    }
    return /(^|\s)(el-form-item|ant-form-item|n-form-item|ivu-form-item|arco-form-item|van-field|layui-form-item|form-item|form-group)(\s|$)/i.test(classBlob(node));
  }

  function isWidgetHost(el) {
    if (!el || el.nodeType !== 1 || isNativeControl(el)) return false;
    try {
      if (el.matches && el.matches(WIDGET_HOST_SELECTOR)) return true;
    } catch (err) {}
    var cls = classBlob(el);
    return /(^|\s)(el-select(?:-v2)?|el-date-editor|el-cascader|el-tree-select|el-color-picker|el-input-number|ant-select|ant-picker|ant-cascader|ant-tree-select|ant-input-number|n-select|n-date-picker|n-cascader|n-input-number|arco-select|arco-picker|arco-cascader|ivu-select|layui-form-select)(\s|$|--)/i.test(cls) ||
      ((el.getAttribute("role") || "").toLowerCase() === "combobox");
  }

  function widgetHostOf(el) {
    if (!el) return null;
    if (isWidgetHost(el)) return el;
    var found = null;
    eachAncestor(el, function (parent) {
      if (isFormItemNode(parent)) return true;
      if (isWidgetHost(parent)) {
        found = parent;
        return true;
      }
      return false;
    });
    return found;
  }

  function visibilitySurface(el) {
    if (!el) return null;
    var host = widgetHostOf(el);
    if (host) return host;
    var ctx = null;
    try { ctx = formItemContext(el); } catch (err) { ctx = null; }
    if (ctx && ctx.item) return ctx.item;
    return el;
  }

  function hardHiddenOn(el, checkAncestors) {
    if (!el || el.nodeType !== 1) return "";
    if (el.hidden || el.hasAttribute("hidden")) return "hidden 属性";
    var type = (el.getAttribute("type") || "").toLowerCase();
    if (el.tagName === "INPUT" && type === "hidden") return "type=hidden";

    var style;
    try { style = computed(el); } catch (err) { style = null; }
    if (style) {
      if (style.display === "none") return "display:none";
      if (style.visibility === "hidden" || style.visibility === "collapse") return "visibility 隐藏";
    }

    if (checkAncestors) {
      var ancestorReason = "";
      eachAncestor(el, function (parent) {
        if (parent.hidden || parent.hasAttribute("hidden")) {
          ancestorReason = "父级 hidden 属性";
          return true;
        }
        var parentStyle;
        try { parentStyle = computed(parent); } catch (err) { return false; }
        if (parentStyle.display === "none") {
          ancestorReason = "父级 display:none";
          return true;
        }
        if (parentStyle.visibility === "hidden" || parentStyle.visibility === "collapse") {
          ancestorReason = "父级 visibility 隐藏";
          return true;
        }
        return false;
      });
      if (ancestorReason) return ancestorReason;
    }

    if (style && (style.position === "absolute" || style.position === "fixed")) {
      var left = parseFloat(style.left);
      var top = parseFloat(style.top);
      if (left <= -800 || top <= -800) return "定位到页面外";
      try {
        var rect = el.getBoundingClientRect();
        if (rect.right < 0 || rect.bottom < -400 || rect.left < -800) return "定位到页面外";
      } catch (err) {}
    }
    return "";
  }

  function softHiddenOn(el, checkAncestors) {
    if (!el || el.nodeType !== 1) return "";
    var style;
    try { style = computed(el); } catch (err) { style = null; }
    if (style && style.opacity === "0") return "opacity 为 0";

    if (checkAncestors) {
      var ancestorReason = "";
      eachAncestor(el, function (parent) {
        var parentStyle;
        try { parentStyle = computed(parent); } catch (err) { return false; }
        if (parentStyle.opacity === "0") {
          ancestorReason = "父级透明";
          return true;
        }
        return false;
      });
      if (ancestorReason) return ancestorReason;
    }

    if (!layoutUnavailable(ownerDocument(el)) && el.getClientRects && el.getClientRects().length === 0) {
      return "不占位";
    }
    return "";
  }

  function hiddenReason(el) {
    if (!el || el.nodeType !== 1) return "";

    // type=hidden 若只是可见组件内部的绑定控件，不算整字段隐藏。
    var type = (el.getAttribute("type") || "").toLowerCase();
    if (el.tagName === "INPUT" && type === "hidden") {
      var hostForHidden = widgetHostOf(el);
      if (hostForHidden) {
        var hostHard = hardHiddenOn(hostForHidden, true);
        if (hostHard) return hostHard;
        var hostSoft = softHiddenOn(hostForHidden, true);
        if (hostSoft) return hostSoft;
        return "";
      }
      return "type=hidden";
    }

    var hard = hardHiddenOn(el, true);
    if (hard) return hard;

    var soft = softHiddenOn(el, true);
    if (!soft) return "";

    // 内部绑定层透明 / 不占位时，改看可见外壳或表单项。
    var surface = visibilitySurface(el);
    if (surface && surface !== el) {
      var surfaceHard = hardHiddenOn(surface, true);
      if (surfaceHard) return surfaceHard;
      var surfaceSoft = softHiddenOn(surface, true);
      if (surfaceSoft) return surfaceSoft;
      return "";
    }
    return soft;
  }

  function isControlDisabled(el) {
    if (!el) return false;
    var host = widgetHostOf(el) || (isWidgetHost(el) ? el : null);
    if (host) {
      if (host.getAttribute("aria-disabled") === "true") return true;
      if (/\bis-disabled\b/.test(classBlob(host))) return true;
      if (host.hasAttribute("disabled")) return true;
      // 只有内部绑定 input/select 带 disabled，外壳可点时，不算字段禁用。
      return false;
    }
    return !!(el.disabled || el.getAttribute("aria-disabled") === "true" || el.hasAttribute("disabled"));
  }

  /**
   * layui 的下拉是「隐藏的原生 select + 只读 input 显示」两个节点。
   * 显示用的 input 没有 name/id，要认回前面的 select 才能拿到字段身份和选项。
   */
  function layuiSelectFor(el) {
    if (!el || !el.closest) return null;
    var blob = classBlob(el);
    var wrap = null;
    if (el.tagName === "INPUT" && /\blayui-unselect\b/.test(blob)) {
      wrap = el.closest(".layui-form-select");
    } else if (/\blayui-form-select\b/.test(blob)) {
      wrap = el;
    } else if (el.closest(".xm-select-parent")) {
      // xm-select：select 在 .xm-select-parent 前面，显示框在里面。
      wrap = el.closest(".xm-select-parent");
    }
    if (!wrap) return null;
    var node = wrap.previousElementSibling;
    var hops = 0;
    while (node && hops < 2) {
      if (node.tagName === "SELECT") return node;
      hops += 1;
      node = node.previousElementSibling;
    }
    return null;
  }

  function bindingControl(el) {
    if (!el) return null;
    var layui = layuiSelectFor(el);
    if (layui) return layui;
    if (isNativeControl(el)) return el;
    if (!el.querySelector) return null;
    var named = el.querySelector("select[name], input[name], textarea[name]");
    if (named) return named;
    return el.querySelector("select, input, textarea");
  }

  function isAriaHidden(el) {
    if (el.getAttribute("aria-hidden") === "true") return true;
    return eachAncestor(el, function (parent) {
      return parent.getAttribute("aria-hidden") === "true";
    });
  }

  function plainText(node) {
    if (!node) return "";
    var clone = node.cloneNode(true);
    var junk = clone.querySelectorAll
      ? clone.querySelectorAll("script, style, input, textarea, select, button, svg")
      : [];
    Array.prototype.forEach.call(junk, function (item) {
      item.remove();
    });
    return clip(clone.textContent, MAX_TEXT);
  }

  function rootsOf(doc) {
    var roots = [doc];
    var stack = [doc];
    while (stack.length) {
      var root = stack.pop();
      var all = root.querySelectorAll ? root.querySelectorAll("*") : [];
      Array.prototype.forEach.call(all, function (el) {
        if (el.shadowRoot) {
          roots.push(el.shadowRoot);
          stack.push(el.shadowRoot);
        }
      });
    }
    return roots;
  }

  function byId(doc, id) {
    if (!id) return null;
    var roots = rootsOf(doc);
    for (var i = 0; i < roots.length; i += 1) {
      var found = roots[i].getElementById ? roots[i].getElementById(id) : null;
      if (found) return found;
      if (roots[i].querySelector) {
        try {
          found = roots[i].querySelector("#" + cssEscape(id));
        } catch (err) {
          found = null;
        }
        if (found) return found;
      }
    }
    return null;
  }

  function textFromIds(doc, idref) {
    if (!idref) return "";
    var parts = [];
    idref.split(/\s+/).forEach(function (id) {
      if (!id) return;
      var node = byId(doc, id);
      var text = plainText(node);
      if (text) parts.push(text);
    });
    return clip(parts.join(" "), MAX_TEXT);
  }

  function isNativeControl(el) {
    return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
  }

  function isIgnored(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.tagName === "BUTTON") return true;
    if (el.tagName === "INPUT") {
      var type = (el.getAttribute("type") || "text").toLowerCase();
      if (IGNORE_INPUT_TYPES[type]) return true;
      // xm-select 的隐藏镜像输入，真正提交的是它前面的 select。
      if (/\bxm-hide-input\b/.test(classBlob(el))) return true;
      // 表格行前面的勾选列不是字段。
      if (type === "checkbox" && el.closest && el.closest(".layui-table")) return true;
    }
    // 分页条里的页码、每页条数不是表单字段。
    if (el.closest && el.closest(".layui-table-page, .layui-laypage, .pagination, .pager, .dataTables_paginate")) return true;
    if (el.tagName === "BODY" || el.tagName === "HTML") return true;
    return false;
  }

  function insideNativeControl(el) {
    var parent = el.parentElement;
    while (parent) {
      if (isNativeControl(parent)) return true;
      var root = parent.getRootNode && parent.getRootNode();
      if (parent.parentElement) {
        parent = parent.parentElement;
        continue;
      }
      parent = root && root.host ? root.host : null;
    }
    return false;
  }

  function containsNativeControl(el) {
    return !!(el.querySelector && el.querySelector(NATIVE_SELECTOR));
  }

  function peerSurfaceControls(host) {
    if (!host || !host.querySelectorAll) return [];
    var list = [];
    Array.prototype.forEach.call(host.querySelectorAll(NATIVE_SELECTOR), function (node) {
      if (isIgnored(node) || insideNativeControl(node) || isOptionPopupControl(node)) return;
      var type = (node.getAttribute("type") || "text").toLowerCase();
      if (type === "hidden") return;
      // 完全透明且禁用的绑定 select/input 不当成并列表面控件。
      var soft = softHiddenOn(node, false);
      if (soft && (node.disabled || node.getAttribute("aria-disabled") === "true")) return;
      list.push(node);
    });
    return list;
  }

  function shouldPreferWidgetHost(host) {
    if (!host || !isWidgetHost(host)) return false;
    // 日期范围等一个外壳里多个并列输入：仍按多个字段输出，保持页面顺序。
    return peerSurfaceControls(host).length < 2;
  }

  function collectElements(doc) {
    var found = [];
    var seen = new Set();

    function markDescendantsSeen(host) {
      if (!host || !host.querySelectorAll) return;
      Array.prototype.forEach.call(host.querySelectorAll(NATIVE_SELECTOR), function (node) {
        seen.add(node);
      });
      Array.prototype.forEach.call(host.querySelectorAll(CUSTOM_SELECTOR), function (node) {
        if (node !== host) seen.add(node);
      });
      Array.prototype.forEach.call(host.querySelectorAll(WIDGET_HOST_SELECTOR), function (node) {
        if (node !== host) seen.add(node);
      });
    }

    function add(el) {
      if (!el || seen.has(el) || isIgnored(el) || insideNativeControl(el)) return;
      // 面板里的勾选框 / 搜索框不是表单项，避免级联被拆成多行。
      if (isOptionPopupControl(el)) return;

      // 原生控件若包在可见组件外壳里，且外壳不是多输入范围控件，改收外壳。
      if (isNativeControl(el)) {
        var host = widgetHostOf(el);
        if (host && host !== el && shouldPreferWidgetHost(host)) {
          add(host);
          return;
        }
      }

      if (!isNativeControl(el) && containsNativeControl(el)) {
        if (isWidgetHost(el)) {
          if (!shouldPreferWidgetHost(el)) return;
          seen.add(el);
          markDescendantsSeen(el);
          found.push(el);
          return;
        }
        return;
      }

      if (isWidgetHost(el) && !shouldPreferWidgetHost(el)) return;

      seen.add(el);
      if (isWidgetHost(el)) markDescendantsSeen(el);
      found.push(el);
    }

    function visit(root) {
      if (root.querySelectorAll) {
        // 先按原生控件的文档顺序收集；需要时再升级成外壳，这样可见字段顺序跟页面一致。
        Array.prototype.forEach.call(root.querySelectorAll(NATIVE_SELECTOR), add);
        Array.prototype.forEach.call(root.querySelectorAll(CUSTOM_SELECTOR), add);
        Array.prototype.forEach.call(root.querySelectorAll(WIDGET_HOST_SELECTOR), add);
        Array.prototype.forEach.call(root.querySelectorAll("*"), function (el) {
          if (el.shadowRoot) visit(el.shadowRoot);
        });
      }
    }

    visit(doc);
    return found;
  }

  function labelElements(el) {
    var result = [];
    var seen = new Set();

    function push(label) {
      if (!label || label.tagName !== "LABEL" || seen.has(label)) return;
      seen.add(label);
      result.push(label);
    }

    if (el.labels && el.labels.length) {
      Array.prototype.forEach.call(el.labels, push);
    }

    if (el.id) {
      var selector = "label[for='" + cssEscape(el.id).replace(/'/g, "\\'") + "']";
      rootsOf(ownerDocument(el)).forEach(function (root) {
        if (!root.querySelectorAll) return;
        try {
          Array.prototype.forEach.call(root.querySelectorAll(selector), push);
        } catch (err) {
          // 选择器拼不出来时，退回遍历 label。
        }
      });
    } else if (el.getAttribute && el.getAttribute("name")) {
      // layui 之类把 for 写成 name、控件本身没有 id：这个 for 指向不到任何元素时才按 name 认领。
      var name = el.getAttribute("name");
      var doc = ownerDocument(el);
      if (!byId(doc, name)) {
        rootsOf(doc).forEach(function (root) {
          if (!root.querySelectorAll) return;
          Array.prototype.forEach.call(root.querySelectorAll("label[for]"), function (label) {
            var target = label.htmlFor || label.getAttribute("for") || "";
            if (target === name) push(label);
          });
        });
      }
    }

    var wrapped = el.closest ? el.closest("label") : null;
    push(wrapped);
    return result;
  }

  function decodeCssContent(raw) {
    var value = String(raw == null ? "" : raw).trim();
    if (!value || /^(none|normal|initial|unset|inherit)$/i.test(value)) return "";
    value = value.replace(/\\([0-9a-fA-F]{1,6})(?:\s|(?![0-9a-fA-F]))/g, function (_, hex) {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch (err) {
        return "";
      }
    });
    value = value.replace(/\\([^0-9a-fA-F])/g, "$1");
    return value.replace(/["']/g, "");
  }

  var REQUIRED_CHAR_RE = /[＊*\uFF0A\uFE61\u2731\u066D\u2217\u204E\u2732\u271A]/;
  var REQUIRED_WORD_RE = /必填/;

  function textHasRequiredCue(text) {
    var value = String(text || "");
    return REQUIRED_WORD_RE.test(value) || REQUIRED_CHAR_RE.test(value);
  }

  function isRequiredMarkText(text) {
    var value = normalize(text);
    if (!value) return false;
    if (/^[＊*\uFF0A\uFE61\u2731\u066D\u2217\u204E\u2732\u271A]+$/.test(value)) return true;
    if (/^[（(【\[]?\s*必填\s*[)）】\]]?$/.test(value)) return true;
    if (/^[＊*\uFF0A\uFE61\u2731]?\s*必填$/.test(value)) return true;
    return false;
  }

  function classTokenLooksRequired(token) {
    var value = String(token || "").trim();
    if (!value) return false;
    if (/not-required|un-?required|non-required|optional/i.test(value)) return false;
    if (/^(required|req|must|star|asterisk|necessary|mandatory|必填|require)$/i.test(value)) return true;
    if (/^(is-required|isrequired|required-mark|requiredmark|has-required|form-item-required)$/i.test(value)) return true;
    if (/ant-form-item-required|ant-form-item-item-required/.test(value)) return true;
    if (/(^|-)(required|mandatory|必填)(-|$)/i.test(value)) return true;
    if (/^is-required$/.test(value) || /\bis-required\b/.test(value)) return true;
    return false;
  }

  function classLooksRequired(el) {
    if (!el) return false;
    var raw = el.className;
    if (!raw) return false;
    var cls = String(raw.baseVal != null ? raw.baseVal : raw);
    return cls.split(/\s+/).some(classTokenLooksRequired);
  }

  function titleLooksRequired(el) {
    if (!el || !el.getAttribute) return false;
    var title = el.getAttribute("title") || el.getAttribute("aria-label") || "";
    return /^(required|必填)$/i.test(title.trim()) || isRequiredMarkText(title);
  }

  function dataLooksRequired(el) {
    if (!el || !el.hasAttribute) return false;
    var names = ["data-required", "data-must", "data-mandatory", "data-necessary", "data-star", "data-require"];
    for (var i = 0; i < names.length; i++) {
      if (!el.hasAttribute(names[i])) continue;
      var value = String(el.getAttribute(names[i]) || "").trim().toLowerCase();
      if (value === "" || value === "true" || value === "1" || value === "yes" || value === "required" || value === "必填") {
        return true;
      }
    }
    return false;
  }

  function wrapperHasRequiredFlag(el) {
    if (!el || !el.hasAttribute) return false;
    if (el.hasAttribute("required") || el.getAttribute("aria-required") === "true") return true;
    return false;
  }

  function computedPseudo(el, pseudo) {
    try {
      var view = ownerDocument(el).defaultView || window;
      if (!view || typeof view.getComputedStyle !== "function") return null;
      return view.getComputedStyle(el, pseudo);
    } catch (err) {
      return null;
    }
  }

  function pseudoLooksRequired(el) {
    if (!el) return false;
    var pseudos = ["::before", "::after", ":before", ":after"];
    for (var i = 0; i < pseudos.length; i++) {
      var style = computedPseudo(el, pseudos[i]);
      if (!style) continue;
      var content = decodeCssContent(style.content);
      if (textHasRequiredCue(content) || isRequiredMarkText(content)) return true;
      var attrMatch = /attr\(\s*([-\w]+)\s*\)/i.exec(String(style.content || ""));
      if (attrMatch && el.getAttribute) {
        if (textHasRequiredCue(el.getAttribute(attrMatch[1]) || "")) return true;
      }
    }
    return false;
  }

  function isReddish(el) {
    try {
      var style = computed(el);
      var color = style && style.color;
      var match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color || "");
      if (!match) return false;
      var r = Number(match[1]);
      var g = Number(match[2]);
      var b = Number(match[3]);
      return r >= 160 && r > g + 30 && r > b + 30;
    } catch (err) {
      return false;
    }
  }

  function isMarkishTag(el) {
    if (!el || el.nodeType !== 1) return false;
    return /^(SPAN|I|EM|B|STRONG|ABBR|SUP|SUB|S|U|SMALL|FONT|LABEL|CITE|MARK)$/.test(el.tagName);
  }

  function isFieldControl(el) {
    if (!el || el.nodeType !== 1) return false;
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName)) return true;
    if (el.isContentEditable || el.getAttribute("contenteditable") === "true" || el.getAttribute("contenteditable") === "") return true;
    var role = el.getAttribute("role") || "";
    return /^(textbox|searchbox|combobox|listbox|spinbutton|slider|checkbox|radio|switch)$/.test(role);
  }

  function elementCue(el) {
    if (!el || el.nodeType !== 1) return "";
    if (classLooksRequired(el)) return "class";
    if (dataLooksRequired(el)) return "data";
    if (titleLooksRequired(el) || (el.matches && el.matches("abbr[title='required'], abbr[title='必填']"))) return "title";
    if (wrapperHasRequiredFlag(el) && !isFieldControl(el)) return "wrapper-attr";
    if (pseudoLooksRequired(el)) return "css-pseudo";
    if (isRequiredMarkText(plainText(el) || el.textContent)) return "adjacent-star";
    if (isMarkishTag(el) && REQUIRED_CHAR_RE.test(el.textContent || "") && (isReddish(el) || classLooksRequired(el))) {
      return "adjacent-star";
    }
    return "";
  }

  function walkCue(el, depth) {
    if (!el || el.nodeType !== 1 || depth > 5) return "";
    if (isFieldControl(el)) return "";
    var cue = elementCue(el);
    if (cue) return cue;
    var children = el.children || [];
    for (var i = 0; i < children.length; i++) {
      if (isFieldControl(children[i])) continue;
      var childCue = walkCue(children[i], depth + 1);
      if (childCue) return childCue;
    }
    return "";
  }

  function siblingCue(el) {
    if (!el) return "";
    var nodes = [el.previousElementSibling, el.nextElementSibling];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!node || isFieldControl(node)) continue;
      var cue = walkCue(node, 0);
      if (cue) return cue;
    }
    return "";
  }

  function requiredMarkNoteFor(source) {
    if (source === "css-pseudo") return "CSS 伪元素（::before/::after）含必填标记";
    if (source === "adjacent-star") return "标签旁有必填星号";
    if (source === "class" || source === "data" || source === "wrapper-attr") return "样式类或数据属性标明必填";
    if (source === "title") return "标签提示标明必填";
    if (source === "label-text") return "标签文字含必填标记";
    return "页面上有必填标记";
  }

  function inspectRequiredMarks(el, labelText, labelElementsFound) {
    var sources = [];
    var notes = [];

    function add(source) {
      if (!source) return;
      if (sources.indexOf(source) === -1) sources.push(source);
      var note = requiredMarkNoteFor(source);
      if (notes.indexOf(note) === -1) notes.push(note);
    }

    if (textHasRequiredCue(labelText)) add("label-text");

    (labelElementsFound || []).forEach(function (label) {
      add(walkCue(label, 0) || elementCue(label));
      add(siblingCue(label));
      if (label.parentElement && !isFieldControl(label.parentElement)) {
        add(elementCue(label.parentElement));
        add(siblingCue(label.parentElement));
      }
    });

    add(elementCue(el));
    add(siblingCue(el));
    add(pseudoLooksRequired(el) ? "css-pseudo" : "");

    var box = wrapper(el);
    var node = el.parentElement;
    var hops = 0;
    while (node && hops < 6 && node.tagName !== "FORM" && node.tagName !== "FIELDSET" && node.tagName !== "BODY") {
      add(elementCue(node));
      add(pseudoLooksRequired(node) ? "css-pseudo" : "");
      if (box && node === box) break;
      // 常见表单项容器：自身带 required 类，或标签伪元素画星号
      if (/form-item|form-group|field-item|formitem/i.test(String(node.className || ""))) {
        add(elementCue(node));
        Array.prototype.forEach.call(node.children || [], function (child) {
          if (isFieldControl(child) || (el.contains && child.contains(el))) return;
          add(walkCue(child, 0));
        });
      }
      node = node.parentElement;
      hops += 1;
    }

    return {
      found: sources.length > 0,
      markSources: sources,
      markNotes: notes
    };
  }

  function labelLooksRequired(text, elements, fieldEl) {
    return inspectRequiredMarks(fieldEl, text, elements || []).found;
  }


  var FORM_ITEM_RULES = [
    { item: ".el-form-item", label: ".el-form-item__label" },
    { item: ".ant-form-item", label: ".ant-form-item-label label, .ant-form-item-label" },
    { item: ".n-form-item", label: ".n-form-item-label" },
    { item: ".ivu-form-item", label: ".ivu-form-item-label" },
    { item: ".arco-form-item", label: ".arco-form-item-label" },
    { item: ".van-field", label: ".van-field__label" },
    { item: ".layui-form-item", label: ".layui-form-label" },
    { item: ".form-group", label: "label.control-label, .control-label, > label" },
    { item: ".form-item", label: ".form-item-label, .form-label, > label" }
  ];

  function classBlob(el) {
    if (!el) return "";
    var raw = el.className;
    if (raw == null) return "";
    return String(raw.baseVal != null ? raw.baseVal : raw);
  }

  function countSiblingControls(container, el) {
    if (!container || !container.querySelectorAll) return 0;
    var controls = container.querySelectorAll(NATIVE_SELECTOR + ", " + CUSTOM_SELECTOR);
    var count = 0;
    Array.prototype.forEach.call(controls, function (item) {
      if (item === el || el.contains(item) || (item.contains && item.contains(el))) return;
      // 下拉/级联面板里的勾选框不是并列字段，不能拿来改写字段名。
      if (isOptionPopupControl(item)) return;
      count += 1;
    });
    return count;
  }

  /**
   * 一个表单项里可能并排放两组「标签 + 控件」（layui 的申请日期 / 申请人就是）。
   * 优先取控件前面最近的那个有文字的标签，取不到再退回第一个。
   */
  function nearestLabelFor(parent, el, selectors) {
    var cands = [];
    try {
      Array.prototype.forEach.call(parent.querySelectorAll(selectors), function (cand) {
        if (!cand || cand === el) return;
        if (cand.contains && cand.contains(el)) return;
        if (isNativeControl(cand)) return;
        if (!plainText(cand)) return;
        cands.push(cand);
      });
    } catch (err) {
      return null;
    }
    var best = null;
    for (var i = 0; i < cands.length; i += 1) {
      var before = false;
      try {
        before = !!(cands[i].compareDocumentPosition(el) & 4);
      } catch (err) {
        before = false;
      }
      if (before) best = cands[i];
    }
    return best || cands[0] || null;
  }

  function formItemContext(el) {
    var node = el;
    var hops = 0;
    while (node && hops < 10) {
      var parent = node.parentElement;
      if (!parent) {
        var root = node.getRootNode && node.getRootNode();
        parent = root && root.host ? root.host : null;
        node = parent;
        hops += 1;
        continue;
      }

      var matched = null;
      for (var i = 0; i < FORM_ITEM_RULES.length; i += 1) {
        var rule = FORM_ITEM_RULES[i];
        try {
          if (parent.matches && parent.matches(rule.item)) {
            matched = rule;
            break;
          }
        } catch (err) {}
      }

      var cls = classBlob(parent);
      // 只认真正的表单项容器，不要误匹配 el-form-item__content / __label 等子节点。
      if (!matched && /(^|\s)(el-form-item|ant-form-item|n-form-item|ivu-form-item|arco-form-item|van-field|layui-form-item|form-item|form-group)(\s|$)/i.test(cls)) {
        matched = { item: "*", label: "[class*='label'], label, .layui-form-label" };
      }

      if (matched) {
        var labelNode = null;
        var labelText = "";
        try {
          if (matched.label && parent.querySelector) {
            var picked = nearestLabelFor(parent, el, matched.label);
            if (picked) {
              labelText = plainText(picked);
              labelNode = picked;
            }
          }
        } catch (err) {}
        if (!labelText && parent.querySelector) {
          var fallback = nearestLabelFor(parent, el, "label, [class*='form-item__label'], [class*='form-item-label'], [class*='FormItem-label'], .layui-form-label");
          if (fallback) {
            labelText = plainText(fallback);
            labelNode = fallback;
          }
        }
        return {
          item: parent,
          label: clip(labelText, MAX_TEXT),
          labelNode: labelNode,
          siblingCount: countSiblingControls(parent, el)
        };
      }

      node = parent;
      hops += 1;
    }
    return null;
  }

  function qualifyFormItemLabel(baseLabel, placeholder, siblingCount) {
    var base = normalize(baseLabel);
    var ph = normalize(placeholder);
    if (!base && ph) return { text: ph, source: "placeholder" };
    if (!base) return { text: "", source: "none" };
    if (!ph) return { text: base, source: "form-item" };
    if (base.indexOf(ph) !== -1) return { text: base, source: "form-item" };
    // 同一表单项里多个控件（如日期范围）才用占位符区分；单个控件保留表单项标题。
    if (siblingCount > 0) {
      return { text: clip(base + "（" + ph + "）", MAX_TEXT), source: "form-item+placeholder" };
    }
    return { text: base, source: "form-item" };
  }

  function ancestorSignal(el, maxHops) {
    var parts = [];
    var node = el;
    var hops = 0;
    while (node && hops < (maxHops || 7)) {
      parts.push(classBlob(node));
      if (node.getAttribute) {
        parts.push(node.getAttribute("role") || "");
        parts.push(node.getAttribute("data-type") || "");
      }
      var root = node.getRootNode && node.getRootNode();
      if (node.parentElement) node = node.parentElement;
      else if (root && root.host) node = root.host;
      else break;
      hops += 1;
    }
    return parts.join(" ").toLowerCase();
  }

  function detectWidgetKind(el, nativeKind) {
    var strong = {
      password: 1, email: 1, tel: 1, url: 1, number: 1, range: 1,
      date: 1, "datetime-local": 1, time: 1, month: 1, week: 1, color: 1,
      file: 1, checkbox: 1, radio: 1, textarea: 1, select: 1, hidden: 1,
      contenteditable: 1, "radio-group": 1, "checkbox-group": 1
    };
    // 先看外层组件，再决定是否保留原生 type（开关里的 checkbox、上传里的 file 等）。
    var blob = ancestorSignal(el, 8);
    var selfBlob = (classBlob(el) + " " + ((el.getAttribute && el.getAttribute("role")) || "")).toLowerCase();
    var role = ((el.getAttribute && el.getAttribute("role")) || "").toLowerCase();
    var readonly = !!(el.readOnly || (el.hasAttribute && el.hasAttribute("readonly")) || (el.getAttribute && el.getAttribute("aria-readonly") === "true"));

    if (nativeKind && /^(password|email|tel|url|hidden|textarea)$/.test(nativeKind)) return nativeKind;

    if (/ql-editor|tox-edit-area|w-e-text|ck-editor__editable|tinymce|wangEditor|wangeditor|ueditor|CodeMirror|cm-editor|monaco-editor/.test(blob + " " + selfBlob)) {
      return /CodeMirror|cm-editor|monaco-editor/.test(blob + " " + selfBlob) ? "code-editor" : "contenteditable";
    }
    if (/el-upload|ant-upload|upload-dragger|el-upload-dragger/.test(blob + " " + selfBlob) || nativeKind === "file") {
      if (/el-upload|ant-upload|upload/.test(blob + " " + selfBlob)) return "upload";
    }
    if (/el-tree-select|ant-tree-select|tree-select|n-tree-select/.test(blob)) return "tree-select";
    if (/el-transfer|ant-transfer|transfer-panel|穿梭/.test(blob + " " + selfBlob)) return "transfer";
    if (/el-rate|ant-rate|rate-/.test(blob + " " + selfBlob) || role === "radiogroup" && /rate/.test(blob)) return "rate";
    if (/el-color-picker|ant-color-picker|color-picker/.test(blob) || nativeKind === "color") return "color";
    if (/el-slider|ant-slider|n-slider|arco-slider/.test(blob) || role === "slider" || nativeKind === "range") return "range";
    if (/tag-input|el-select--multiple.*tag|ant-select-selection-overflow|tags-input|input-tag/.test(blob)) return "tag-input";
    if (/el-cascader|ant-cascader|n-cascader|arco-cascader|cascader/.test(blob)) return "cascader";
    if (/daterange|date-range|datetimerange|datetime-range|el-date-editor--daterange|el-date-editor--datetimerange|el-range-editor|range-separator/.test(blob)) {
      return /datetime/.test(blob) ? "datetime-range" : "date-range";
    }
    if (/el-date-editor--datetime|datetime-picker|datetimepicker|ant-picker-datetime|picker-datetime/.test(blob)) return "datetime-local";
    if (/el-date-editor--time|time-picker|timepicker|el-time-picker|ant-picker-time|picker-time/.test(blob) || role === "timer") return "time";
    if (/el-date-editor|date-picker|datepicker|el-picker|ant-picker|n-date-picker|arco-picker|van-calendar|layui-laydate|picker-date/.test(blob)) return "date";
    if (/el-select|ant-select|n-select|ivu-select|arco-select|van-dropdown|layui-form-select|select-trigger|el-select-v2/.test(blob) || role === "combobox" || role === "listbox") {
      return "select";
    }
    if (/el-input-number|ant-input-number|n-input-number|arco-input-number|input-number/.test(blob) || role === "spinbutton" || nativeKind === "number") return "number";
    if (/el-switch|ant-switch|n-switch|arco-switch|van-switch/.test(blob + " " + selfBlob) || role === "switch") return "switch";
    if (/el-radio|ant-radio|n-radio|arco-radio|van-radio/.test(blob + " " + selfBlob) || role === "radio") return "radio";
    if (/el-checkbox|ant-checkbox|n-checkbox|arco-checkbox|van-checkbox/.test(blob + " " + selfBlob) || role === "checkbox") return "checkbox";
    if (/el-textarea|ant-input-textarea|n-input--textarea/.test(blob)) return "textarea";

    if ((nativeKind === "text" || nativeKind === "search" || !nativeKind) && readonly) {
      if (/tree-select/.test(blob)) return "tree-select";
      if (/cascader/.test(blob)) return "cascader";
      if (/date/.test(blob) && /range/.test(blob)) return "date-range";
      if (/date/.test(blob)) return "date";
      if (/time/.test(blob)) return "time";
      if (/select|combobox|picker/.test(blob)) return "select";
    }
    if (nativeKind && strong[nativeKind]) return nativeKind;
    return nativeKind || "text";
  }

  function pushOption(list, omittedRef, value, label, disabled) {
    var lab = clip(label != null ? label : value, 80);
    var val = value != null && value !== "" ? String(value) : lab;
    if (!lab && !val) return;
    if (list.some(function (item) { return item.value === val && item.label === lab; })) return;
    if (list.length >= MAX_OPTIONS) {
      omittedRef.count += 1;
      truncatedOptions = true;
      return;
    }
    list.push({
      value: val,
      label: lab || val,
      disabled: !!disabled
    });
  }

  function readOptionsArray(raw, list, omittedRef, depth) {
    if (raw == null || (depth || 0) > 4) return;
    if (Array.isArray(raw)) {
      raw.forEach(function (item) {
        if (item == null) return;
        if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
          pushOption(list, omittedRef, String(item), String(item), false);
          return;
        }
        if (typeof item !== "object") return;
        var label = item.label != null ? item.label
          : item.name != null ? item.name
          : item.text != null ? item.text
          : item.title != null ? item.title
          : item.dictLabel != null ? item.dictLabel
          : item.currentLabel != null ? item.currentLabel
          : null;
        var value = item.value != null ? item.value
          : item.id != null ? item.id
          : item.key != null ? item.key
          : item.dictValue != null ? item.dictValue
          : null;
        if (label != null || value != null) {
          pushOption(list, omittedRef, value != null ? value : label, label != null ? label : value, !!(item.disabled || item.disable));
        }
        if (item.children) readOptionsArray(item.children, list, omittedRef, (depth || 0) + 1);
        if (item.options) readOptionsArray(item.options, list, omittedRef, (depth || 0) + 1);
      });
      return;
    }
    if (typeof raw === "object") {
      Object.keys(raw).forEach(function (key) {
        var val = raw[key];
        if (val != null && typeof val !== "object") pushOption(list, omittedRef, key, String(val), false);
      });
    }
  }

  function optionsFromListbox(node, list, omittedRef) {
    if (!node || !node.querySelectorAll) return;
    var selector = [
      "[role='option']",
      "[role='treeitem']",
      "li.el-select-dropdown__item",
      ".el-select-dropdown__item",
      ".el-cascader-node",
      ".el-cascader-menu__item",
      ".ant-select-item-option",
      ".ant-cascader-menu-item",
      ".n-base-select-option",
      ".arco-select-option",
      ".layui-anim dd",
      "li[data-value]",
      "div[data-value]"
    ].join(", ");
    var items;
    try {
      items = node.querySelectorAll(selector);
    } catch (err) {
      items = [];
    }
    Array.prototype.forEach.call(items, function (item) {
      var label = clip(
        item.getAttribute("aria-label") ||
        item.getAttribute("title") ||
        plainText(item),
        80
      );
      var value = item.getAttribute("data-value");
      if (value == null || value === "") value = item.getAttribute("data-key");
      if (value == null || value === "") value = item.getAttribute("data-id");
      if (value == null || value === "") value = label;
      var disabled = item.getAttribute("aria-disabled") === "true" ||
        !!(item.disabled) ||
        /\bis-disabled\b|\bdisabled\b|\bant-select-item-option-disabled\b/.test(classBlob(item));
      if (label || value) pushOption(list, omittedRef, value, label || value, disabled);
    });
  }

  function collectComponentOptions(el, list, omittedRef) {
    if (!el) return;
    var keys = ["options", "data", "dictData", "dictOptions", "list", "items", "treeData", "cascaderOptions", "selectOptions"];

    function takeBag(bag) {
      if (!bag || typeof bag !== "object") return;
      keys.forEach(function (key) {
        try {
          if (bag[key] != null) readOptionsArray(bag[key], list, omittedRef, 0);
        } catch (err) {}
      });
      try {
        if (bag.generatedOptions) readOptionsArray(bag.generatedOptions, list, omittedRef, 0);
      } catch (err) {}
      try {
        if (bag.cachedOptions && Array.isArray(bag.cachedOptions)) {
          readOptionsArray(bag.cachedOptions.map(function (opt) {
            if (!opt || typeof opt !== "object") return opt;
            return {
              value: opt.value,
              label: opt.currentLabel != null ? opt.currentLabel : opt.label,
              disabled: opt.disabled
            };
          }), list, omittedRef, 0);
        }
      } catch (err) {}
    }

    try {
      var vnode = el.__vueParentComponent;
      if (vnode) {
        takeBag(vnode.props);
        takeBag(vnode.setupState);
        takeBag(vnode.ctx);
        if (vnode.proxy) takeBag(vnode.proxy);
      }
    } catch (err) {}

    try {
      var vue2 = el.__vue__;
      if (vue2) {
        takeBag(vue2);
        takeBag(vue2.$props);
        takeBag(vue2.$data);
        if (vue2.$options) takeBag(vue2.$options.propsData);
      }
    } catch (err) {}

    try {
      var fiberKey = null;
      Object.keys(el).some(function (key) {
        if (key.indexOf("__reactFiber") === 0 || key.indexOf("__reactInternalInstance") === 0) {
          fiberKey = key;
          return true;
        }
        return false;
      });
      if (fiberKey) {
        var fiber = el[fiberKey];
        var hops = 0;
        while (fiber && hops < 8) {
          takeBag(fiber.memoizedProps);
          takeBag(fiber.pendingProps);
          fiber = fiber.return;
          hops += 1;
        }
      }
    } catch (err) {}
  }

  function collectAssociatedOptions(el) {
    var options = [];
    var omittedRef = { count: 0 };
    var doc = ownerDocument(el);

    function takeIds(idref) {
      if (!idref) return;
      String(idref).split(/\s+/).forEach(function (id) {
        if (!id) return;
        var node = byId(doc, id);
        if (node) optionsFromListbox(node, options, omittedRef);
      });
    }

    takeIds(el.getAttribute("aria-controls"));
    takeIds(el.getAttribute("aria-owns"));

    var combo = el.closest ? el.closest("[role='combobox'], .el-select, .el-cascader, .ant-select, .ant-cascader, .n-select, .arco-select, .ivu-select") : null;
    if (combo) {
      takeIds(combo.getAttribute("aria-controls"));
      takeIds(combo.getAttribute("aria-owns"));
      optionsFromListbox(combo, options, omittedRef);
      collectComponentOptions(combo, options, omittedRef);
      var comboInput = combo.querySelector && combo.querySelector("input");
      if (comboInput && comboInput !== el) {
        takeIds(comboInput.getAttribute("aria-controls"));
        takeIds(comboInput.getAttribute("aria-owns"));
      }
    }

    var activeId = el.getAttribute("aria-activedescendant");
    if (activeId) {
      var active = byId(doc, activeId);
      if (active) {
        var listbox = active.closest ? active.closest("[role='listbox'], [role='tree'], .el-select-dropdown, .el-cascader-panel, .el-cascader-menu, .ant-select-dropdown, .ant-cascader-menus") : null;
        if (listbox) optionsFromListbox(listbox, options, omittedRef);
      }
    }

    // 已挂到文档里、且能通过 aria-controls 关联的弹层（即使 display:none）上面已覆盖。
    // 再扫一遍控件附近残留的 listbox，避免漏掉未 teleport 的面板。
    var wrap = formItemContext(el);
    if (wrap && wrap.item) optionsFromListbox(wrap.item, options, omittedRef);

    collectComponentOptions(el, options, omittedRef);
    if (el.parentElement) collectComponentOptions(el.parentElement, options, omittedRef);

    return {
      options: options,
      omitted: omittedRef.count,
      found: options.length > 0
    };
  }

  function collectUnrenderedSchemaFields(doc) {
    var extras = [];
    var seen = {};
    function addExtra(item) {
      if (!item || !item.label && !item.name) return;
      var key = (item.name || "") + "|" + (item.label || "");
      if (seen[key]) return;
      seen[key] = 1;
      extras.push(item);
    }

    function walkSchema(fields, prefix) {
      if (!Array.isArray(fields)) return;
      fields.forEach(function (field) {
        if (!field || typeof field !== "object") return;
        var name = field.prop || field.name || field.field || field.key || "";
        var label = field.label || field.title || field.text || "";
        var show = field.vif != null ? field.vif
          : field.vIf != null ? field.vIf
          : field.if != null ? field.if
          : field.show != null ? field.show
          : field.hidden != null ? !field.hidden
          : field.visible != null ? field.visible
          : null;
        var conditional = show === false || show === 0 || (typeof show === "string" && show.length > 0) || typeof show === "function";
        // 仅在能看出「有条件」或明确隐藏时记一笔；真实 DOM 已有的字段不在这里重复。
        if (conditional || field.hidden === true || field.visible === false) {
          addExtra({
            kind: "schema",
            type: "schema",
            name: String(name || ""),
            id: "",
            label: clip(String(label || name || "未命名条件字段"), MAX_TEXT),
            labelSource: "schema",
            placeholder: "",
            required: !!(field.required),
            requiredSources: field.required ? ["schema"] : [],
            labelSuggestsRequired: false,
            requiredMarkNote: "",
            disabled: false,
            readOnly: false,
            hidden: true,
            hiddenReason: "组件 schema 中的条件字段，当前 DOM 未渲染",
            ariaHidden: false,
            legend: prefix || "",
            help: [{ text: "来自组件 schema，页面上尚未渲染；未点击选项展开。", source: "schema" }],
            constraints: {},
            options: [],
            optionsOmitted: 0,
            suggestions: [],
            custom: true,
            unrendered: true
          });
        }
        if (field.children) walkSchema(field.children, label || prefix);
        if (field.fields) walkSchema(field.fields, label || prefix);
        if (field.columns) walkSchema(field.columns, label || prefix);
      });
    }

    function inspect(el) {
      if (!el || extras.length >= 40) return;
      try {
        var bags = [];
        if (el.__vueParentComponent) {
          var vc = el.__vueParentComponent;
          bags.push(vc.props, vc.setupState, vc.ctx, vc.proxy);
        }
        if (el.__vue__) {
          bags.push(el.__vue__, el.__vue__.$props, el.__vue__.$data);
        }
        bags.forEach(function (bag) {
          if (!bag || typeof bag !== "object") return;
          ["fields", "formFields", "schema", "columns", "items", "rules"].forEach(function (key) {
            if (bag[key]) walkSchema(bag[key], "");
          });
          if (bag.form && bag.form.fields) walkSchema(bag.form.fields, "");
        });
      } catch (err) {}
    }

    try {
      var roots = doc.querySelectorAll ? doc.querySelectorAll("form, .el-form, .ant-form, .n-form, .arco-form, [class*='form']") : [];
      Array.prototype.forEach.call(roots, inspect);
    } catch (err) {}
    return extras;
  }


  function looksLikeLabelText(text) {
    var value = normalize(text);
    if (!value) return false;
    if (value.length > 40) return false;
    if (/^(提交|保存|取消|重置|查询|搜索|删除|编辑|新增|添加|确定|关闭|返回|下一步|上一步)$/.test(value)) return false;
    return true;
  }

  function attrLabel(el) {
    if (!el || !el.getAttribute) return "";
    var names = ["data-label", "data-field", "data-title", "data-name", "title"];
    for (var i = 0; i < names.length; i += 1) {
      var value = clip(el.getAttribute(names[i]), MAX_TEXT);
      if (value && looksLikeLabelText(value) && names[i] !== "title") return value;
      if (names[i] === "title" && value && looksLikeLabelText(value) && value.length <= 30) return value;
    }
    var cls = classBlob(el);
    if (/\blabel\b|__label|form-label|field-label/i.test(cls)) {
      var text = plainText(el);
      if (looksLikeLabelText(text)) return text;
    }
    return "";
  }

  function layoutLabel(el) {
    // table: 同一行前面的 th，或上一列像标签的 td
    var td = el.closest ? el.closest("td, th") : null;
    if (td) {
      var tr = td.parentElement;
      if (tr) {
        var cells = Array.prototype.filter.call(tr.children || [], function (cell) {
          return cell.tagName === "TD" || cell.tagName === "TH";
        });
        var index = cells.indexOf(td);
        if (index > 0) {
          var prev = cells[index - 1];
          var prevText = plainText(prev);
          // 表格里的纯数字多半是序号，不是字段名。
          if (/^\d+$/.test(prevText.trim())) prevText = "";
          if (prevText && (prev.tagName === "TH" || /label|name|title/i.test(classBlob(prev)) || prevText.length <= 20) && looksLikeLabelText(prevText)) {
            return { text: prevText, source: "table", elements: [prev] };
          }
        }
        // 列头：同一列的 thead th
        var table = td.closest && td.closest("table");
        if (table && index >= 0) {
          var th = table.querySelector("thead tr th:nth-child(" + (index + 1) + "), tr th:nth-child(" + (index + 1) + ")");
          if (th && !td.contains(th)) {
            var thText = plainText(th);
            if (looksLikeLabelText(thText)) return { text: thText, source: "table-th", elements: [th] };
          }
        }
      }
    }

    // dl/dt/dd
    var dd = el.closest ? el.closest("dd") : null;
    if (dd && dd.previousElementSibling && dd.previousElementSibling.tagName === "DT") {
      var dtText = plainText(dd.previousElementSibling);
      if (looksLikeLabelText(dtText)) {
        return { text: dtText, source: "dt", elements: [dd.previousElementSibling] };
      }
    }

    // 祖先或自身的 data-label 等
    var node = el;
    var hops = 0;
    while (node && hops < 5) {
      var fromAttr = attrLabel(node);
      if (fromAttr) return { text: fromAttr, source: "data-label", elements: [node] };
      node = node.parentElement;
      hops += 1;
    }
    return null;
  }

  function adjacentTextLabel(el) {
    function take(node) {
      if (!node || node.nodeType !== 1) return null;
      if (node.tagName === "LABEL" || node.tagName === "LEGEND") return null;
      if (isNativeControl(node)) return null;
      if (node.querySelector && node.querySelector(NATIVE_SELECTOR + ", " + CUSTOM_SELECTOR)) return null;
      var text = plainText(node);
      if (!looksLikeLabelText(text)) return null;
      if (text.length > 24) return null;
      return { text: text, source: "adjacent-text", elements: [node] };
    }
    return take(el.previousElementSibling) || take(el.parentElement && el.parentElement.previousElementSibling);
  }

  function inactivePanelInfo(el) {
    var node = el;
    var hops = 0;
    while (node && hops < 14) {
      if (node.tagName === "DETAILS" && node.open === false) {
        return { inactive: true, reason: "当前在未激活的折叠面板中" };
      }
      var cls = classBlob(node).toLowerCase();
      var role = ((node.getAttribute && node.getAttribute("role")) || "").toLowerCase();
      var style = null;
      try { style = computed(node); } catch (err) { style = null; }
      var displayNone = style && style.display === "none";
      var ariaHidden = node.getAttribute && node.getAttribute("aria-hidden") === "true";

      var tabPane = /el-tab-pane|ant-tabs-tabpane|n-tab-pane|tab-pane|tabpane/.test(cls) || role === "tabpanel";
      if (tabPane) {
        var activeTab = /\bis-active\b|ant-tabs-tabpane-active|n-tab-pane--active|active/.test(cls) && !ariaHidden && !displayNone;
        if (!activeTab && (ariaHidden || displayNone || /\bis-inactive\b/.test(cls) || !/\bis-active\b|ant-tabs-tabpane-active|active/.test(cls))) {
          return { inactive: true, reason: "当前在未激活页签/折叠面板中" };
        }
      }

      var collapse = /el-collapse-item|ant-collapse-item|el-collapse-item__wrap|accordion|collapse-panel/.test(cls);
      if (collapse) {
        var activeCollapse = /\bis-active\b|ant-collapse-item-active|is-opened|open/.test(cls);
        var wrapHidden = displayNone || ariaHidden;
        if (/__wrap|content|panel/.test(cls) && wrapHidden) {
          return { inactive: true, reason: "当前在未激活页签/折叠面板中" };
        }
        if (!activeCollapse && wrapHidden) {
          return { inactive: true, reason: "当前在未激活页签/折叠面板中" };
        }
      }

      var step = /el-step|ant-steps-item|step-content|stepper/.test(cls);
      if (step && (displayNone || ariaHidden) && !/\bis-active\b|ant-steps-item-active|current/.test(cls)) {
        return { inactive: true, reason: "当前在未激活页签/折叠面板中" };
      }

      node = node.parentElement;
      hops += 1;
    }
    return { inactive: false, reason: "" };
  }

  function looksLikeOptionApiPath(value) {
    var s = String(value == null ? "" : value).trim();
    if (!s || s.length > 180) return "";
    if (/password|passwd|secret|token|apikey|api[_-]?key|authorization|bearer/i.test(s)) return "";
    if (/^https?:\/\//i.test(s)) {
      try {
        var u = new URL(s);
        return clip(u.pathname + (u.search || ""), 120);
      } catch (err) {
        return "";
      }
    }
    if (s.charAt(0) === "/" && /^\/[A-Za-z0-9._~\-\/\?=&#%]+$/.test(s)) return clip(s, 120);
    if (/^(api|dict|system|admin|base)\//i.test(s)) return clip("/" + s.replace(/^\//, ""), 120);
    return "";
  }

  function truthyOptionFlag(value) {
    if (value === true || value === 1 || value === "1" || value === "true") return true;
    if (value === "" || value === "remote" || value === "dynamic" || value === "ajax") return true;
    return false;
  }

  function hasStaticOptionsArray(value) {
    if (!Array.isArray(value) || !value.length) return false;
    // 排除明显是字段映射配置的短数组
    if (value.length <= 3 && value.every(function (item) {
      return typeof item === "string" && isOptionKeyName(item);
    })) return false;
    return true;
  }

  function readOptionSourceFromBag(bag, info, depth) {
    if (!bag || typeof bag !== "object" || (depth || 0) > 4) return;
    try {
      if (truthyOptionFlag(bag.remote)) info.remote = true;
      if (bag.remoteMethod != null && bag.remoteMethod !== false && bag.remoteMethod !== "false") info.remote = true;
      if (bag["remote-method"] != null && bag["remote-method"] !== false) info.remote = true;
      if (typeof bag.remoteMethod === "function" || typeof bag["remote-method"] === "function") info.remote = true;
      if (typeof bag.lazyLoad === "function" || typeof bag.loadData === "function" || typeof bag.loadMethod === "function") {
        info.remote = true;
      }
      if (truthyOptionFlag(bag.lazy) && (bag.lazyLoad || bag.loadData || bag.loadMethod || bag.lazyLoad === "" )) {
        info.remote = true;
      }
      if (truthyOptionFlag(bag.filterable) || truthyOptionFlag(bag.allowSearch) || truthyOptionFlag(bag.showSearch) ||
          truthyOptionFlag(bag["allow-search"]) || truthyOptionFlag(bag["show-search"]) || truthyOptionFlag(bag.allowClear && bag.filterable)) {
        info.filterable = true;
      }
      if (truthyOptionFlag(bag.filterable) || truthyOptionFlag(bag.allowSearch) || truthyOptionFlag(bag.showSearch)) {
        info.filterable = true;
      }

      var urlKeys = ["dictUrl", "dict-url", "url", "api", "ajax", "request", "action", "dataUrl", "data-url", "fetchUrl", "requestUrl", "listUrl", "dictApi", "dict-api"];
      var ui;
      for (ui = 0; ui < urlKeys.length; ui += 1) {
        var key = urlKeys[ui];
        if (bag[key] == null) continue;
        if (typeof bag[key] === "string") {
          var path = looksLikeOptionApiPath(bag[key]);
          if (path) {
            info.remote = true;
            if (!info.url) info.url = path;
          }
        } else if (typeof bag[key] === "object") {
          var nestedPath = looksLikeOptionApiPath(bag[key].url || bag[key].href || bag[key].path || bag[key].api);
          if (nestedPath) {
            info.remote = true;
            if (!info.url) info.url = nestedPath;
          }
        }
      }

      var config = bag.__config__ || bag.config;
      if (config && typeof config === "object" && config !== bag) {
        var dataType = String(config.dataType || config["data-type"] || config.data_type || "").toLowerCase();
        if (dataType === "dynamic" || dataType === "remote" || dataType === "ajax" || dataType === "api") info.remote = true;
        if (dataType === "static") info.staticHint = true;
        var configUrl = looksLikeOptionApiPath(config.url || config.dictUrl || config.action || config.api || config.requestUrl);
        if (configUrl) {
          info.remote = true;
          if (!info.url) info.url = configUrl;
        }
        if (config.method && configUrl) info.remote = true;
        readOptionSourceFromBag(config, info, (depth || 0) + 1);
      }

      var staticKeys = ["options", "dictData", "dictOptions", "selectOptions", "cascaderOptions", "treeData", "list", "items", "data"];
      var si;
      for (si = 0; si < staticKeys.length; si += 1) {
        if (hasStaticOptionsArray(bag[staticKeys[si]])) {
          info.staticArray = true;
        }
      }

      // 扫一遍带 url 的键（含 kebab-case），避免 attrs["dict-url"] 漏网
      try {
        Object.keys(bag).forEach(function (key) {
          if (!/url|api|ajax|request|action/i.test(key)) return;
          if (typeof bag[key] === "string") {
            var p = looksLikeOptionApiPath(bag[key]);
            if (p) {
              info.remote = true;
              if (!info.url) info.url = p;
            }
          }
        });
      } catch (err) {}
    } catch (err) {}
  }

  function looksLikeRemoteSearchPlaceholder(ph) {
    var s = normalize(ph);
    if (!s) return false;
    // 「请输入机构名称 / 企业名称 / 关键词」这类，几乎总是远程搜索下拉。
    if (/^请输入/.test(s) && /(名称|关键词|关键字|搜索|查询|单位|机构|企业|人员|姓名|用户)/.test(s)) return true;
    if (/输入.*(?:搜索|查找|检索)/.test(s)) return true;
    return false;
  }

  function readPlaceholderNear(el) {
    if (!el) return "";
    var ph = "";
    try { ph = el.getAttribute && el.getAttribute("placeholder") || ""; } catch (err) { ph = ""; }
    if (ph) return ph;
    var bind = bindingControl(el);
    if (bind && bind !== el) {
      try { ph = bind.getAttribute("placeholder") || ""; } catch (err) { ph = ""; }
      if (ph) return ph;
    }
    if (el.querySelector) {
      var inp = el.querySelector("input[placeholder], textarea[placeholder]");
      if (inp) {
        try { return inp.getAttribute("placeholder") || ""; } catch (err) { return ""; }
      }
    }
    return "";
  }

  function walkOptionSourceHosts(el, visit) {
    if (!el) return;
    var seen = [];
    function push(node) {
      if (!node || seen.indexOf(node) !== -1) return;
      seen.push(node);
      visit(node);
    }
    push(el);
    var bind = bindingControl(el);
    if (bind && bind !== el) push(bind);
    var host = widgetHostOf(el);
    if (host) push(host);
    var ctx = null;
    try { ctx = formItemContext(el); } catch (err) { ctx = null; }
    if (ctx && ctx.item) push(ctx.item);
    var hops = 0;
    var node = el.parentElement;
    while (node && hops < 8) {
      push(node);
      if (isFormItemNode(node)) {
        // form-item 外层再看一层父级（表单生成器常把 __config__ 挂在更外）
        if (node.parentElement) push(node.parentElement);
        break;
      }
      node = node.parentElement;
      hops += 1;
    }
  }

  function takeVueOptionBags(vc, info) {
    if (!vc || typeof vc !== "object") return;
    readOptionSourceFromBag(vc.props, info, 0);
    readOptionSourceFromBag(vc.attrs, info, 0);
    readOptionSourceFromBag(vc.setupState, info, 0);
    readOptionSourceFromBag(vc.ctx, info, 0);
    if (vc.proxy) {
      readOptionSourceFromBag(vc.proxy, info, 0);
      try { if (vc.proxy.$attrs) readOptionSourceFromBag(vc.proxy.$attrs, info, 0); } catch (err) {}
      try { if (vc.proxy.$props) readOptionSourceFromBag(vc.proxy.$props, info, 0); } catch (err) {}
    }
    if (vc.vnode && vc.vnode.props) readOptionSourceFromBag(vc.vnode.props, info, 0);
    if (vc.type) readOptionSourceFromBag(vc.type, info, 0);
    // 父组件 / 表单项组件上的远程配置
    var parent = vc.parent;
    var ph = 0;
    while (parent && ph < 4) {
      readOptionSourceFromBag(parent.props, info, 0);
      readOptionSourceFromBag(parent.attrs, info, 0);
      readOptionSourceFromBag(parent.setupState, info, 0);
      if (parent.proxy) readOptionSourceFromBag(parent.proxy, info, 0);
      parent = parent.parent;
      ph += 1;
    }
  }

  function inspectOptionSource(el) {
    var info = { remote: false, staticHint: false, staticArray: false, filterable: false, url: "" };

    walkOptionSourceHosts(el, function (node) {
      try {
        if (node.__vueParentComponent) takeVueOptionBags(node.__vueParentComponent, info);
      } catch (err) {}
      try {
        if (node.__vue__) {
          var v2 = node.__vue__;
          readOptionSourceFromBag(v2, info, 0);
          readOptionSourceFromBag(v2.$props, info, 0);
          readOptionSourceFromBag(v2.$attrs, info, 0);
          readOptionSourceFromBag(v2.$data, info, 0);
          if (v2.$options) readOptionSourceFromBag(v2.$options.propsData, info, 0);
          if (v2.$parent) {
            readOptionSourceFromBag(v2.$parent.$props, info, 0);
            readOptionSourceFromBag(v2.$parent.$attrs, info, 0);
            readOptionSourceFromBag(v2.$parent, info, 1);
          }
        }
      } catch (err) {}
      try {
        if (node.__config__) readOptionSourceFromBag(node.__config__, info, 0);
        if (node.getAttribute) {
          var dataType = (node.getAttribute("data-type") || node.getAttribute("data-datatype") || "").toLowerCase();
          if (dataType === "dynamic" || dataType === "remote" || dataType === "ajax") info.remote = true;
          if (dataType === "static") info.staticHint = true;
          var attrUrl = looksLikeOptionApiPath(node.getAttribute("data-url") || node.getAttribute("data-dict-url") || node.getAttribute("dict-url") || node.getAttribute("data-api"));
          if (attrUrl) {
            info.remote = true;
            if (!info.url) info.url = attrUrl;
          }
          if (truthyOptionFlag(node.getAttribute("remote"))) info.remote = true;
          if (node.getAttribute("remote-method") || node.getAttribute("remotemethod")) info.remote = true;
          if (truthyOptionFlag(node.getAttribute("filterable")) || truthyOptionFlag(node.getAttribute("allow-search")) || truthyOptionFlag(node.getAttribute("show-search"))) {
            info.filterable = true;
          }
        }
      } catch (err) {}
      try {
        var fiberKey = null;
        Object.keys(node).some(function (key) {
          if (key.indexOf("__reactFiber") === 0 || key.indexOf("__reactInternalInstance") === 0) {
            fiberKey = key;
            return true;
          }
          return false;
        });
        if (fiberKey) {
          var fiber = node[fiberKey];
          var fh = 0;
          while (fiber && fh < 8) {
            readOptionSourceFromBag(fiber.memoizedProps, info, 0);
            readOptionSourceFromBag(fiber.pendingProps, info, 0);
            fiber = fiber.return;
            fh += 1;
          }
        }
      } catch (err) {}
    });

    var blob = ancestorSignal(el, 8);
    if (/el-select--remote|remote-select|is-remote|select-remote/.test(blob)) info.remote = true;
    if (/filterable|allow-search|show-search|el-select--filterable|ant-select-show-search/.test(blob)) info.filterable = true;

    var ph = readPlaceholderNear(el);
    // 可搜索 + 「请输入…名称/关键词」：高置信远程搜索，不当成单纯 filterable。
    if (info.filterable && looksLikeRemoteSearchPlaceholder(ph)) info.remote = true;
    // 即便类名没写出 filterable，远程搜索框占位也常长这样。
    if (looksLikeRemoteSearchPlaceholder(ph) && (/el-select|ant-select|combobox|n-select|arco-select/.test(blob) || isWidgetHost(el) || widgetHostOf(el))) {
      info.remote = true;
      info.filterable = true;
    }

    var source = "unknown";
    if (info.remote) source = "remote";
    else if (info.staticHint || info.staticArray) source = "static";

    return {
      source: source,
      filterable: !!info.filterable,
      url: info.url || "",
      staticArray: !!info.staticArray
    };
  }

  function isRemoteOrSearchSelect(el) {
    // 兼容旧调用：仅表示「接口获取」，不再把可搜索当成远程。
    return inspectOptionSource(el).source === "remote";
  }

  function isVirtualizedOptions(el) {
    var blob = ancestorSignal(el, 8);
    return /virtual|rc-virtual-list|el-vl__|el-select-dropdown__list|vue-virtual|recycle-scroller/.test(blob);
  }

  function repeaterNote(el) {
    var root = (el.closest && (el.closest("form") || el.closest(".el-form") || el.closest(".ant-form") || el.closest("table") || el.closest("[class*='list']") || el.closest("[class*='table']"))) || (el.parentElement && el.parentElement.parentElement);
    if (!root || !root.querySelectorAll) return "";
    var buttons = root.querySelectorAll("button, a, [role='button'], .el-button, .ant-btn");
    for (var i = 0; i < buttons.length && i < 40; i += 1) {
      var text = normalize(plainText(buttons[i]) || buttons[i].getAttribute("aria-label") || buttons[i].getAttribute("title") || "");
      if (/^(新增一行|添加一行|增行|加一行|添加|新增|新増|Add row|Add another)$/i.test(text) || /增行|添加一行|新增一行|add\s*row/i.test(text)) {
        return "可动态增行（页面上有添加行控件；未点击）";
      }
    }
    var clsRoot = classBlob(root).toLowerCase();
    if (/dynamic|repeater|form-list|formlist/.test(clsRoot)) {
      return "可能为动态增行区域（按当前已渲染行抓取）";
    }
    return "";
  }

  function looksLikeOtpInput(el) {
    if (!el || el.tagName !== "INPUT") return false;
    var type = (el.getAttribute("type") || "text").toLowerCase();
    if (!(type === "text" || type === "tel" || type === "number" || type === "password")) return false;
    var max = el.getAttribute("maxlength") || (el.constraints && el.constraints.maxlength);
    if (String(max) === "1") return true;
    var pattern = el.getAttribute("pattern") || "";
    if (/^\\d$|^[0-9]$/.test(pattern)) return true;
    var autocomplete = (el.getAttribute("autocomplete") || "").toLowerCase();
    if (autocomplete === "one-time-code") return true;
    var name = (el.getAttribute("name") || el.id || "").toLowerCase();
    if (/otp|pin|code[-_]?\d|digit/.test(name) && String(max) === "1") return true;
    return false;
  }

  function isOptionKeyName(text) {
    return /^(label|value|name|title|id|key|text|dictLabel|dictValue|currentLabel|optionLabel|optionValue)$/i.test(String(text || "").trim());
  }

  function isWidgetTypeName(text) {
    var value = normalize(text);
    if (!value) return false;
    if (/[\u4e00-\u9fff]/.test(value)) return false;
    if (/^(radio-group|checkbox-group|radio_group|checkbox_group|radiogroup|checkboxgroup)$/i.test(value)) return true;
    if (/^(RadioGroup|CheckboxGroup|ElRadioGroup|ElCheckboxGroup|ElSelect|ElFormItem|AntSelect|FormItem)$/.test(value)) return true;
    if (/^(select|input|textarea|switch|cascader|transfer|upload|rate|slider|datepicker|date-picker|time-picker|tree-select|tag-input|form-item|formitem|combobox|listbox)$/i.test(value)) return true;
    if (/^(el|ant|a|n|van|ivu|arco|layui)[-_][a-z0-9_-]+$/i.test(value)) return true;
    if (/Group$/i.test(value) && !/\s/.test(value)) return true;
    return false;
  }

  function sanitizeFieldTitle(text) {
    var value = normalize(text);
    if (!value) return "";
    if (isWidgetTypeName(value) || isOptionKeyName(value)) return "";
    if (/^(true|false|undefined|null)$/i.test(value)) return "";
    if (/^el-id-|^el-\d|^ant-id-/.test(value)) return "";
    return value;
  }

  function usableTitle(text) {
    var value = normalize(text);
    if (!looksLikeLabelText(value)) return "";
    return sanitizeFieldTitle(value);
  }

  function usableHumanTitle(text, allowIdentifier) {
    var value = usableTitle(text);
    if (!value) return "";
    if (/[\u4e00-\u9fff]/.test(value)) return value;
    if (/\s/.test(value)) return value;
    if (!allowIdentifier) return "";
    if (/[_$]/.test(value)) return "";
    if (/^[a-z]+[A-Z]/.test(value)) return "";
    return value;
  }

  function componentTypeName(inst) {
    if (!inst) return "";
    try {
      var type = inst.type || inst.$options || inst.constructor;
      if (typeof type === "function") return String(type.name || type.__name || "");
      if (type && typeof type === "object") {
        return String(type.name || type.__name || type.displayName || "");
      }
      return String(inst.name || "");
    } catch (err) {
      return "";
    }
  }

  function isFormItemLike(node, typeName) {
    if (/FormItem|form-?item|FormField|VanField|SchemaField|FormSchemaItem/i.test(typeName || "")) return true;
    if (!node) return false;
    var i;
    for (i = 0; i < FORM_ITEM_RULES.length; i += 1) {
      try {
        if (node.matches && node.matches(FORM_ITEM_RULES[i].item)) return true;
      } catch (err) {}
    }
    return /(^|\s)(el-form-item|ant-form-item|n-form-item|ivu-form-item|arco-form-item|van-field|layui-form-item|form-item|form-group)(\s|$)/i.test(classBlob(node));
  }

  function titleFromConfigBag(bag, allowIdentifier) {
    if (!bag || typeof bag !== "object") return "";
    return usableHumanTitle(bag.label, allowIdentifier) ||
      usableHumanTitle(bag.title, allowIdentifier) ||
      usableHumanTitle(bag.fieldLabel, true) ||
      usableHumanTitle(bag.legend, true) ||
      usableHumanTitle(bag.caption, true);
  }

  function titleFromBag(bag, formItemLike) {
    if (!bag || typeof bag !== "object") return "";
    if (formItemLike) {
      var direct = titleFromConfigBag(bag, true);
      if (direct) return direct;
    }
    var configs = [bag.__config__, bag.config, bag.formItemProps, bag.formItem, bag.fieldProps, bag.schema, bag.item, bag.widget, bag.column];
    var i;
    for (i = 0; i < configs.length; i += 1) {
      var nested = titleFromConfigBag(configs[i], true);
      if (nested) return nested;
    }
    if (bag.options && typeof bag.options === "object" && !Array.isArray(bag.options)) {
      var optionTitle = titleFromConfigBag(bag.options, false);
      if (optionTitle) return optionTitle;
    }
    return "";
  }

  function inspectNodeForTitle(node) {
    if (!node) return "";
    try {
      if (node.getAttribute) {
        var attr = usableHumanTitle(node.getAttribute("label"), true) ||
          usableHumanTitle(node.getAttribute("data-label"), true) ||
          usableHumanTitle(node.getAttribute("data-title"), true) ||
          usableHumanTitle(node.getAttribute("data-field-label"), true);
        if (attr) return attr;
      }
    } catch (err) {}

    function fromInst(inst, host) {
      if (!inst || typeof inst !== "object") return "";
      var name = componentTypeName(inst);
      var formItemLike = isFormItemLike(host || node, name);
      var bags = [inst.props, inst.$props, inst.attrs, inst.$attrs, inst.ctx, inst.setupState];
      var i;
      for (i = 0; i < bags.length; i += 1) {
        var found = titleFromBag(bags[i], formItemLike);
        if (found) return found;
      }
      return "";
    }

    try {
      if (node.__vueParentComponent) {
        var vue3 = fromInst(node.__vueParentComponent, node);
        if (vue3) return vue3;
      }
    } catch (err) {}
    try {
      if (node.__vue__) {
        var vue2 = fromInst(node.__vue__, node);
        if (vue2) return vue2;
      }
    } catch (err) {}
    try {
      var keys = Object.keys(node);
      var fiberKey = "";
      var k;
      for (k = 0; k < keys.length; k += 1) {
        if (keys[k].indexOf("__reactFiber") === 0 || keys[k].indexOf("__reactInternalInstance") === 0) {
          fiberKey = keys[k];
          break;
        }
      }
      if (fiberKey) {
        var fiber = node[fiberKey];
        var hops = 0;
        while (fiber && hops < 8) {
          var memo = fiber.memoizedProps || fiber.pendingProps;
          var fiberName = "";
          try {
            fiberName = (fiber.type && (fiber.type.displayName || fiber.type.name)) || "";
          } catch (err2) {}
          var formItemLike = /FormItem|Form\.Item|Field/i.test(fiberName) || isFormItemLike(node, fiberName);
          var reactTitle = titleFromBag(memo, formItemLike);
          if (reactTitle) return reactTitle;
          fiber = fiber.return;
          hops += 1;
        }
      }
    } catch (err) {}
    return "";
  }

  function componentLabel(el, formItem) {
    var node = el;
    var hops = 0;
    while (node && node.nodeType === 1 && hops < 12) {
      var text = inspectNodeForTitle(node);
      if (text) return { text: text, source: "component", elements: [node] };
      if (formItem && formItem.item && node === formItem.item) break;
      node = node.parentElement;
      hops += 1;
    }
    return null;
  }

  function gridColumnLabel(el) {
    if (!el || !el.closest) return null;
    var col = null;
    try {
      col = el.closest(".el-col, .ant-col, .n-col, .arco-col, .ivu-col, [class*='el-col-'], [class*='ant-col-']");
    } catch (err) {
      col = null;
    }
    if (!col || !col.parentElement) return null;
    var prev = col.previousElementSibling;
    if (!prev) return null;
    var labelNode = null;
    try {
      labelNode = prev.querySelector(".el-form-item__label, .ant-form-item-label, .n-form-item-label, .ivu-form-item-label, .arco-form-item-label, label, .form-label, .field-label");
    } catch (err) {}
    var text = labelNode ? plainText(labelNode) : plainText(prev);
    if (labelNode && !text) text = plainText(prev);
    var controls = 0;
    try {
      controls = prev.querySelectorAll ? prev.querySelectorAll(NATIVE_SELECTOR + ", " + CUSTOM_SELECTOR).length : 0;
    } catch (err) {
      controls = 0;
    }
    if (controls && !labelNode) return null;
    if (looksLikeLabelText(text) && text.length <= 24) {
      return { text: text, source: "grid-label", elements: labelNode ? [labelNode] : [prev] };
    }
    return null;
  }

  function accessibleLabel(el) {
    var doc = ownerDocument(el);
    var fromIds = sanitizeFieldTitle(textFromIds(doc, el.getAttribute("aria-labelledby")));
    if (fromIds) return { text: fromIds, source: "aria-labelledby", elements: [], formItem: formItemContext(el) };

    var aria = sanitizeFieldTitle(clip(el.getAttribute("aria-label"), MAX_TEXT));
    if (aria) return { text: aria, source: "aria-label", elements: [], formItem: formItemContext(el) };

    var elements = labelElements(el);
    var parts = [];
    elements.forEach(function (label) {
      var text = sanitizeFieldTitle(plainText(label));
      if (text && parts.indexOf(text) === -1) parts.push(text);
    });
    if (parts.length) {
      var source = "label";
      if (el.id && elements.some(function (label) { return label.htmlFor === el.id || label.getAttribute("for") === el.id; })) {
        source = "for";
      } else if (elements.some(function (label) { return label.contains(el); })) {
        source = "wrapping-label";
      }
      return { text: clip(parts.join(" "), MAX_TEXT), source: source, elements: elements, formItem: formItemContext(el) };
    }

    var formItem = formItemContext(el);
    if (formItem && formItem.label) {
      var fiLabel = sanitizeFieldTitle(formItem.label);
      if (fiLabel) {
        return {
          text: fiLabel,
          source: "form-item",
          elements: formItem.labelNode ? [formItem.labelNode] : [],
          formItem: formItem
        };
      }
    }

    var fromComponent = componentLabel(el, formItem);
    if (fromComponent && fromComponent.text) {
      fromComponent.formItem = formItem;
      return fromComponent;
    }

    var layout = layoutLabel(el);
    if (layout && layout.text) {
      layout.formItem = formItem;
      return layout;
    }

    var fromGrid = gridColumnLabel(el);
    if (fromGrid && fromGrid.text) {
      fromGrid.formItem = formItem;
      return fromGrid;
    }

    var adjacent = adjacentTextLabel(el);
    if (adjacent && adjacent.text) {
      adjacent.formItem = formItem;
      return adjacent;
    }

    var placeholder = clip(el.getAttribute("placeholder"), MAX_TEXT);
    if (placeholder) return { text: placeholder, source: "placeholder", elements: [], formItem: formItem };
    return { text: "", source: "none", elements: elements, formItem: formItem };
  }

  function elementHidden(node) {
    return !!hiddenReason(node);
  }

  function pushHelp(list, text, source) {
    var value = clip(text, MAX_TEXT);
    if (!value) return;
    var exists = list.some(function (item) { return item.text === value; });
    if (exists || list.length >= MAX_HELP) return;
    list.push({ text: value, source: source });
  }

  function describedNodes(el, attrName) {
    var idref = el.getAttribute(attrName);
    if (!idref) return;
    var doc = ownerDocument(el);
    idref.split(/\s+/).forEach(function (id) {
      if (!id) return;
      var node = byId(doc, id);
      if (!node || node === el) return;
      var source = attrName === "aria-describedby" ? "aria-describedby" : "aria-errormessage";
      if (elementHidden(node)) source += "（当前隐藏）";
      pushHelp(el.__help, plainText(node), source);
    });
  }

  function wrapper(el) {
    // 停在 form / fieldset 之前。直接挂在 form 上的控件没有自己的容器，
    // 不能把整个表单的提示都算到它头上，那种提示改由相邻元素或 fieldset 子级处理。
    var chosen = null;
    var node = el.parentElement;
    while (node && node.tagName !== "FORM" && node.tagName !== "FIELDSET" && node.tagName !== "BODY") {
      var controls = node.querySelectorAll ? node.querySelectorAll(NATIVE_SELECTOR + ", " + CUSTOM_SELECTOR) : [];
      var others = Array.prototype.filter.call(controls, function (item) {
        return item !== el && !el.contains(item);
      });
      if (others.length) break;
      chosen = node;
      node = node.parentElement;
    }
    return chosen;
  }

  function collectHelp(el, labelText) {
    var help = [];
    el.__help = help;
    describedNodes(el, "aria-describedby");
    describedNodes(el, "aria-errormessage");

    function takeHints(container, deep) {
      if (!container) return;
      var nodes = [];
      if (deep && container.querySelectorAll) {
        nodes = Array.prototype.slice.call(container.querySelectorAll(HINT_SELECTOR));
      } else if (container.children) {
        Array.prototype.forEach.call(container.children, function (child) {
          var isHint = child.matches && (child.matches(HINT_SELECTOR) || child.tagName === "SMALL" || child.tagName === "P");
          if (isHint) nodes.push(child);
        });
      }
      nodes.forEach(function (node) {
        if (node === el || el.contains(node) || node.contains(el)) return;
        if (node.querySelector && node.querySelector(NATIVE_SELECTOR)) return;
        if (elementHidden(node)) return;
        var text = plainText(node);
        if (!text || text === labelText) return;
        pushHelp(help, text, "附近提示");
      });
    }

    // 字段自己的容器用深层查找；fieldset 只看直接子级，避免把别的字段的提示借过来。
    takeHints(wrapper(el), true);
    var fieldset = el.closest ? el.closest("fieldset") : null;
    if (fieldset) takeHints(fieldset, false);

    function siblingHelp(node) {
      if (!node || node.nodeType !== 1) return;
      if (node.tagName === "LABEL" || node.tagName === "LEGEND" || node.tagName === "FIELDSET" || node.tagName === "FORM") return;
      if (isNativeControl(node) || node.getAttribute("for")) return;
      if (node.querySelector && node.querySelector(NATIVE_SELECTOR + ", " + CUSTOM_SELECTOR)) return;
      if (elementHidden(node)) return;
      var hintLike = node.matches && (
        node.matches(HINT_SELECTOR) ||
        node.tagName === "SMALL" ||
        node.tagName === "P" ||
        node.tagName === "SPAN" ||
        node.tagName === "DIV"
      );
      if (!hintLike) return;
      // 「昵称」这种紧挨在控件前、又不像提示的文字，是替代标签，不是帮助文案。
      var followedByControl = node.nextElementSibling && isNativeControl(node.nextElementSibling);
      if (followedByControl && node.matches && !node.matches(HINT_SELECTOR) && node.tagName !== "SMALL" && node.tagName !== "P") return;
      var text = plainText(node);
      if (!text || text === labelText || text.length > 160) return;
      pushHelp(help, text, "相邻文字");
    }

    siblingHelp(el.nextElementSibling);
    siblingHelp(el.previousElementSibling);

    if (!help.length) {
      var title = clip(el.getAttribute("title"), MAX_TEXT);
      if (title && title !== labelText) pushHelp(help, title, "title");
    }
    delete el.__help;
    return help;
  }

  function cleanSectionTitle(text) {
    // 调用方有时传入标题节点，有时传入已经取出的字符串。
    if (text && typeof text === "object" && text.nodeType) text = plainText(text);
    text = clip(text, 40);
    if (!text) return "";
    // 去掉折叠箭头、多余空白；不要把整段说明当标题。
    text = String(text).replace(/\s+/g, " ").trim();
    if (text.length > 24) {
      var short = text.split(/[：:\n]/)[0].trim();
      if (short && short.length <= 24) text = short;
    }
    if (text.length < 2 || text.length > 24) return "";
    if (/^(表单|form|fieldset|card|section)$/i.test(text)) return "";
    if (/^(提交|保存|取消|重置|查询|搜索|删除|编辑|新增|添加|确定|关闭|返回|下一步|上一步|展开|收起|更多|选填|必填|可选|必选)$/.test(text)) return "";
    if (/^(请选择|请输入|请填写|例如|提示)/.test(text)) return "";
    if (/^[*\s＊·•.。,，、]+$/.test(text)) return "";
    if (isWidgetTypeName(text)) return "";
    return text;
  }

  function isOptionPopupControl(el) {
    if (!el || !el.closest) return false;
    var role = ((el.getAttribute && el.getAttribute("role")) || "").toLowerCase();
    // 触发器本身可能套在弹层结构外，不能因为子孙面板被丢掉。
    if (role === "combobox" || role === "searchbox") return false;
    try {
      return !!el.closest(OPTION_POPUP_SELECTOR);
    } catch (err) {
      return false;
    }
  }

  function hasFieldControl(node) {
    if (!node || !node.querySelector) return false;
    try {
      return !!node.querySelector("input, textarea, select, [role='combobox'], [role='radio'], [role='checkbox'], .el-form-item, .ant-form-item, .el-select, .el-cascader, .el-radio-group, .el-checkbox-group");
    } catch (err) {
      return false;
    }
  }

  function isFieldSurface(node) {
    if (!node || node.nodeType !== 1) return false;
    if (isNativeControl(node) || isWidgetHost(node) || isFieldControl(node)) return true;
    try {
      if (node.matches && node.matches(".el-form-item__content, .ant-form-item-control, .ant-form-item-control-input, .el-input, .ant-input, .n-input")) return true;
    } catch (err) {}
    return false;
  }

  function isDialogChrome(node) {
    if (!node || !node.matches) return false;
    try {
      return node.matches([
        ".el-dialog__header",
        ".el-dialog__footer",
        ".el-dialog__title",
        ".el-drawer__header",
        ".el-drawer__footer",
        ".el-message-box__header",
        ".ant-modal-header",
        ".ant-modal-footer",
        ".ant-modal-title",
        ".ant-drawer-header",
        ".ant-drawer-title",
        ".n-modal-header",
        ".n-drawer-header"
      ].join(", "));
    } catch (err) {
      return false;
    }
  }

  function classLooksLikeSectionTitle(node) {
    var cls = classBlob(node).toLowerCase();
    if (!cls) return false;
    // 字段标签、窗口标题、气泡，不是表单区块。
    if (/form-item__label|form-item-label|item-label|dialog__title|drawer__title|drawer-title|modal-title|tooltip|popper|popover|breadcrumb|message-box|page-header/.test(cls)) return false;
    return /title|header|heading|headline|caption|divider|title-bar|section-bar|block-head|form-head/.test(cls);
  }

  function insideFormItem(node) {
    if (!node || !node.closest) return false;
    try {
      var item = node.closest(".el-form-item, .ant-form-item, .n-form-item, .arco-form-item, .ivu-form-item, .form-item, .form-group");
      return !!(item && item !== node);
    } catch (err) {
      return false;
    }
  }

  function findTitleElement(node) {
    if (!node) return null;
    var selfKnown = false;
    try {
      selfKnown = (node.matches && node.matches(SECTION_TITLE_SELECTOR)) || classLooksLikeSectionTitle(node);
    } catch (err) { selfKnown = false; }
    if (selfKnown && !insideFormItem(node)) return node;
    if (hasFieldControl(node) || !node.querySelectorAll) return null;
    var found = null;
    try {
      var list = node.querySelectorAll(SECTION_TITLE_SELECTOR + ", [class*='title'], [class*='header'], [class*='divider'], [class*='Title'], [class*='Header']");
      Array.prototype.forEach.call(list, function (cand) {
        if (found || cand === node) return;
        if (insideFormItem(cand)) return;
        var tagged = false;
        try { tagged = cand.matches && cand.matches(SECTION_TITLE_SELECTOR); } catch (err) { tagged = false; }
        if (tagged || classLooksLikeSectionTitle(cand)) found = cand;
      });
    } catch (err) { found = null; }
    return found;
  }

  /**
   * 从一个兄弟节点读区块标题。
   * skipPlainText：紧挨控件的纯文本通常是字段名（昵称），不是「基本信息」这种区块名。
   */
  function titleFromNode(node, skipPlainText) {
    if (!node || node.nodeType !== 1 || isDialogChrome(node)) return "";
    var tag = String(node.tagName || "").toLowerCase();
    if (tag === "label" || tag === "button" || tag === "a" || tag === "option" || tag === "script" || tag === "style") return "";
    if (isNativeControl(node) || isWidgetHost(node)) return "";
    try {
      if (node.matches && node.matches(".el-form-item__label, .el-form-item__content, .ant-form-item-label, .ant-form-item-control, .form-item-label, " + HINT_SELECTOR)) return "";
    } catch (err) {}

    // 只有标签、没有控件的表单项，常见于「基本信息」这种整行标题。
    if (isFormItemNode(node)) {
      if (hasFieldControl(node)) return "";
      var lab = null;
      try {
        lab = node.querySelector(".el-form-item__label, .ant-form-item-label label, .ant-form-item-label, .n-form-item-label, label");
      } catch (err) { lab = null; }
      return cleanSectionTitle(lab || node);
    }

    var known = findTitleElement(node);
    if (known) {
      var knownText = cleanSectionTitle(known);
      if (knownText) return knownText;
    }

    if (skipPlainText || hasFieldControl(node)) return "";
    // small 上的短文案多半是提示。span/strong 要嘛带标题类，要嘛是纯短中文（表单项上方的小标题）。
    if (/^(small|em|i|font|abbr|cite|mark|sup|sub|u|s)$/.test(tag) && !classLooksLikeSectionTitle(node)) return "";
    if (/^(span|strong|b)$/.test(tag) && !classLooksLikeSectionTitle(node)) {
      var inlineText = cleanSectionTitle(node);
      if (!inlineText || !/^[\u4e00-\u9fff]{2,8}$/.test(inlineText)) return "";
      return inlineText;
    }
    var plain = cleanSectionTitle(node);
    if (!plain || /[，,。！？；;]/.test(plain)) return "";
    return plain;
  }

  function tabTitleOf(node) {
    if (!node || !node.getAttribute) return "";
    var cls = classBlob(node).toLowerCase();
    var role = (node.getAttribute("role") || "").toLowerCase();
    var isPane = role === "tabpanel" || /el-tab-pane|ant-tabs-tabpane|n-tab-pane|arco-tab-pane|ivu-tabs-tabpane|tab-pane/.test(cls);
    if (!isPane) return "";
    var labelled = textFromIds(ownerDocument(node), node.getAttribute("aria-labelledby"));
    var title = cleanSectionTitle(labelled);
    if (title) return title;
    var id = node.id || "";
    if (id && node.ownerDocument && node.ownerDocument.querySelector) {
      var tab = null;
      try { tab = node.ownerDocument.querySelector("[aria-controls='" + cssEscape(id) + "']"); } catch (err) { tab = null; }
      title = cleanSectionTitle(tab);
      if (title) return title;
    }
    // 没有 aria 关联时，按页签和面板的顺序对齐。只认已经写在页签上的文字。
    var tabsRoot = null;
    try {
      tabsRoot = node.closest(".el-tabs, .ant-tabs, .n-tabs, .arco-tabs, .ivu-tabs");
    } catch (err) { tabsRoot = null; }
    if (!tabsRoot || !tabsRoot.querySelectorAll) return "";
    var panes = [];
    var tabs = [];
    try {
      panes = tabsRoot.querySelectorAll(".el-tab-pane, .ant-tabs-tabpane, .n-tab-pane, .arco-tabs-pane, .ivu-tabs-tabpane, [role='tabpanel']");
      tabs = tabsRoot.querySelectorAll(".el-tabs__item, .ant-tabs-tab, .n-tabs-tab, .arco-tabs-tab, .ivu-tabs-tab, [role='tab']");
    } catch (err) { return ""; }
    var index = Array.prototype.indexOf.call(panes, node);
    if (index >= 0 && tabs[index]) {
      title = cleanSectionTitle(tabs[index]);
      if (title) return title;
    }
    return "";
  }

  function walkSectionTitle(el) {
    var node = el;
    var depth = 0;
    while (node && depth < 14) {
      var tabTitle = tabTitleOf(node);
      if (tabTitle) return tabTitle;

      var skipPlain = isFieldSurface(node);
      var prev = node.previousElementSibling;
      var guard = 0;
      while (prev && guard < 40) {
        if (isDialogChrome(prev)) {
          prev = prev.previousElementSibling;
          guard += 1;
          continue;
        }
        var title = titleFromNode(prev, skipPlain);
        if (title) return title;
        var prevTag = String(prev.tagName || "").toLowerCase();
        var prevText = plainText(prev);
        // 长说明、引用段落后面才是页面大标题，不要翻过去。
        // 表单项要跳过，标题常常在连续字段的前面。
        if ((prevTag === "p" || prevTag === "blockquote") && prevText.length > 24) break;
        if (!hasFieldControl(prev) && !isFormItemNode(prev) && prevText.length > 40 && prevTag !== "div" && prevTag !== "section" && prevTag !== "header") break;
        prev = prev.previousElementSibling;
        guard += 1;
      }

      var parent = node.parentElement;
      if (!parent) break;
      var parentTag = String(parent.tagName || "").toLowerCase();
      if (parentTag === "body" || parentTag === "html") break;
      // 窗口外壳到此为止，避免把「编辑」「新增」对话框标题套到每个区块上。
      // 不在 form / .el-form 停：区块标题常常包在表单外面的 head 里。
      try {
        if (parent.matches && parent.matches("[role='dialog'], .el-dialog, .el-drawer, .ant-modal, .ant-drawer, .n-modal, .n-drawer")) break;
      } catch (err) {}
      if (isDialogChrome(parent)) break;
      node = parent;
      depth += 1;
    }
    return "";
  }

  function containerHeaderTitle(el) {
    if (!el || !el.closest) return "";
    var card = null;
    try {
      card = el.closest(".el-card, .ant-card, .ant-pro-card, .n-card, .arco-card, .ivu-card, .box-card, .box, .panel, .el-collapse-item, .ant-collapse-item, .el-step, .ant-steps-item, .el-descriptions, .ant-descriptions, .form-section, .form-block, .section-card, .form-panel");
    } catch (err) { card = null; }
    if (!card) return "";
    var header = null;
    try {
      header = card.querySelector(".el-card__header, .ant-card-head-title, .ant-pro-card-title, .n-card-header, .arco-card-header, .ivu-card-head, .card-header, .box-header, .box-title, .panel-heading, .panel-header, .el-collapse-item__header, .el-collapse-item__title, .ant-collapse-header, .ant-collapse-header-text, .el-step__title, .ant-steps-item-title, .el-descriptions__title, .ant-descriptions-title, .section-title, .form-block-title, .block-title, .card-title, .panel-title");
    } catch (err) { header = null; }
    return cleanSectionTitle(header);
  }

  function fieldsetLegend(el) {
    var fieldset = el && el.closest ? el.closest("fieldset") : null;
    if (!fieldset) return "";
    var legend = null;
    try { legend = fieldset.querySelector(":scope > legend") || fieldset.querySelector("legend"); } catch (err) { legend = fieldset.querySelector("legend"); }
    return cleanSectionTitle(legend);
  }

  function legendOf(el) {
    // 先找离字段最近的分割线 / 小标题 / 页签。fieldset 和卡片头只在外面没有更近标题时用。
    // 没有依据就留空，不编造。
    var walked = walkSectionTitle(el);
    if (walked) return walked;
    var fromFieldset = fieldsetLegend(el);
    if (fromFieldset) return fromFieldset;
    return containerHeaderTitle(el);
  }

  function explicitChoiceRoot(el) {
    if (!el || !el.closest) return null;
    try { return el.closest(CHOICE_GROUP_SELECTOR); } catch (err) { return null; }
  }

  function choiceControlType(el) {
    if (!el || el.nodeType !== 1 || isOptionPopupControl(el)) return "";
    var selfAndParent = classBlob(el) + " " + classBlob(el.parentElement);
    if (/el-switch|ant-switch|n-switch|arco-switch|van-switch/.test(selfAndParent)) return "";
    var host = null;
    try { host = widgetHostOf(el); } catch (err) { host = null; }
    if (host && /switch/i.test(classBlob(host))) return "";
    var type = (el.getAttribute("type") || "").toLowerCase();
    var role = (el.getAttribute("role") || "").toLowerCase();
    if ((el.tagName === "INPUT" && type === "radio") || role === "radio") return "radio";
    if ((el.tagName === "INPUT" && type === "checkbox") || role === "checkbox") return "checkbox";
    return "";
  }

  function countChoice(root, ctype) {
    if (!root || !root.querySelectorAll || !ctype) return 0;
    var nodes = [];
    try { nodes = root.querySelectorAll("input, [role='radio'], [role='checkbox']"); } catch (err) { return 0; }
    var count = 0;
    Array.prototype.forEach.call(nodes, function (node) {
      if (choiceControlType(node) === ctype) count += 1;
    });
    return count;
  }

  function formItemChoiceRoot(el, ctype) {
    var ctx = null;
    try { ctx = formItemContext(el); } catch (err) { ctx = null; }
    if (!ctx || !ctx.item) return null;
    return countChoice(ctx.item, ctype) >= 2 ? ctx.item : null;
  }

  // 没有 radio-group / 表单项时，用包住这一组选项的最近父节点（例如 fieldset）。
  function implicitChoiceRoot(el, ctype) {
    var node = el && el.parentElement;
    var hops = 0;
    while (node && hops < 6) {
      var tag = String(node.tagName || "").toUpperCase();
      if (tag === "FORM" || tag === "BODY" || tag === "HTML") return null;
      if (isFormItemNode(node)) return null;
      var count = countChoice(node, ctype);
      var stray = 0;
      var formItems = 0;
      try {
        Array.prototype.forEach.call(node.querySelectorAll("label, .el-form-item__label, .ant-form-item-label"), function (lab) {
          if (!lab.querySelector("input, [role='radio'], [role='checkbox']")) stray += 1;
        });
        formItems = node.querySelectorAll(".el-form-item, .ant-form-item, .n-form-item, .arco-form-item, .ivu-form-item, .van-field, .form-item").length;
      } catch (err) {}
      // 中间夹着别的字段名时，不要把两道题并成一组。
      if (count >= 2 && formItems <= 1 && stray === 0) return node;
      node = node.parentElement;
      hops += 1;
    }
    return null;
  }

  function choiceOptionLabel(el, field) {
    if (!el) return (field && field.label) || "（无标签）";
    if (!isNativeControl(el)) {
      var own = normalize(plainText(el));
      if (own && own.length <= 40 && !isWidgetTypeName(own)) return clip(own, 80);
    }
    var labels = [];
    try { labels = labelElements(el); } catch (err) { labels = []; }
    var i;
    for (i = 0; i < labels.length; i += 1) {
      if (labels[i].contains && labels[i].contains(el)) {
        var wrapped = normalize(plainText(labels[i]));
        if (wrapped && !isWidgetTypeName(wrapped)) return clip(wrapped, 80);
      }
    }
    var ctxLabel = "";
    try {
      var ctx = formItemContext(el);
      ctxLabel = ctx && ctx.label ? normalize(ctx.label) : "";
    } catch (err) { ctxLabel = ""; }
    var fieldLabel = normalize((field && field.label) || "");
    if (ctxLabel && fieldLabel === ctxLabel) {
      var value = controlValue(el);
      if (value && value !== "on") return clip(value, 80);
    }
    return (field && (field.label || field.placeholder)) || controlValue(el) || "（无标签）";
  }

  function groupLabel(members) {
    var first = members[0];
    var doc = ownerDocument(first);
    var parent = explicitChoiceRoot(first);
    if (!parent && first.closest) {
      try { parent = first.closest("[role='group']"); } catch (err) { parent = null; }
    }
    if (parent && members.every(function (item) { return parent.contains(item); })) {
      var fromIds = sanitizeFieldTitle(textFromIds(doc, parent.getAttribute("aria-labelledby")));
      if (fromIds) return { text: fromIds, source: "aria-labelledby" };
      var aria = sanitizeFieldTitle(clip(parent.getAttribute("aria-label"), MAX_TEXT));
      if (aria) return { text: aria, source: "aria-label" };
      var formItem = formItemContext(parent) || formItemContext(first);
      if (formItem && formItem.label) {
        var fi = sanitizeFieldTitle(formItem.label);
        if (fi) return { text: fi, source: "form-item" };
      }
      var fromComp = componentLabel(parent) || componentLabel(first);
      if (fromComp && fromComp.text) {
        var ct = sanitizeFieldTitle(fromComp.text);
        if (ct) return { text: ct, source: fromComp.source || "component" };
      }
      var layout = layoutLabel(parent) || layoutLabel(first) || gridColumnLabel(parent) || gridColumnLabel(first);
      if (layout && layout.text) {
        var lt = sanitizeFieldTitle(layout.text);
        if (lt) return { text: lt, source: layout.source || "layout" };
      }
    }

    // 表单项标签才是组名。区块标题（基本信息）不能拿来当字段名。
    var formItem2 = formItemContext(first);
    if (formItem2 && formItem2.label) {
      var fi2 = sanitizeFieldTitle(formItem2.label);
      if (fi2) return { text: fi2, source: "form-item" };
    }

    var fieldset = first.closest && first.closest("fieldset");
    if (fieldset) {
      var legendNode = null;
      try { legendNode = fieldset.querySelector(":scope > legend") || fieldset.querySelector("legend"); } catch (err) { legendNode = fieldset.querySelector("legend"); }
      var legendText = sanitizeFieldTitle(cleanSectionTitle(legendNode));
      if (legendText) return { text: legendText, source: "legend" };
    }
    return { text: "", source: "none" };
  }

  function attr(el, name) {
    if (!el.hasAttribute(name)) return "";
    return el.getAttribute(name) || "";
  }

  function constraintsOf(el) {
    var constraints = {};
    ["min", "max", "step", "minlength", "maxlength", "pattern", "inputmode", "accept"].forEach(function (name) {
      var value = attr(el, name);
      if (value !== "") constraints[name] = value;
    });
    if (el.hasAttribute("autocomplete")) constraints.autocomplete = el.getAttribute("autocomplete") || "";
    if (el.hasAttribute("multiple") || el.multiple) constraints.multiple = true;
    return constraints;
  }

  function suggestionsOf(el) {
    var listId = el.getAttribute("list");
    if (!listId) return [];
    var list = byId(ownerDocument(el), listId);
    if (!list || list.tagName !== "DATALIST") return [];
    var items = [];
    Array.prototype.forEach.call(list.querySelectorAll("option"), function (option) {
      if (items.length >= MAX_OPTIONS) {
        truncatedOptions = true;
        return;
      }
      var label = clip(option.label || option.textContent, 80);
      var value = option.value || label;
      items.push({ value: value, label: label || value });
    });
    return items;
  }

  function selectOptions(el) {
    var options = [];
    var omitted = 0;
    Array.prototype.forEach.call(el.options || [], function (option) {
      var group = "";
      var groupDisabled = false;
      if (option.parentElement && option.parentElement.tagName === "OPTGROUP") {
        group = option.parentElement.getAttribute("label") || plainText(option.parentElement);
        groupDisabled = !!option.parentElement.disabled;
      }
      if (options.length >= MAX_OPTIONS) {
        omitted += 1;
        truncatedOptions = true;
        return;
      }
      options.push({
        value: option.value,
        label: clip(option.label || option.textContent, 80) || option.value,
        disabled: !!(option.disabled || groupDisabled),
        selected: !!option.selected,
        group: clip(group, 80)
      });
    });
    return { options: options, omitted: omitted };
  }

  function requiredInfo(el, labelText, labelElementsFound) {
    var sources = [];
    if (el.required || el.hasAttribute("required")) sources.push("required");
    if (el.getAttribute("aria-required") === "true") sources.push("aria-required");
    var marks = inspectRequiredMarks(el, labelText, labelElementsFound || []);
    if (marks.found) {
      marks.markSources.forEach(function (source) {
        if (sources.indexOf(source) === -1) sources.push(source);
      });
    }
    return {
      required: sources.length > 0,
      requiredSources: sources,
      labelSuggestsRequired: marks.found,
      requiredMarkNote: marks.markNotes.join("；")
    };
  }

  function isSensitiveValueField(kind, el) {
    if (kind === "password" || kind === "hidden") return true;
    var type = ((el && el.getAttribute && el.getAttribute("type")) || "").toLowerCase();
    if (type === "password" || type === "hidden") return true;
    var name = ((el && (el.getAttribute && el.getAttribute("name"))) || (el && el.id) || "").toLowerCase();
    if (/csrf|token|secret|password|passwd|api[_-]?key|authorization|honeypot|trap/.test(name)) return true;
    return false;
  }

  function readSchemaDefaultValue(el) {
    var found = "";
    function take(bag, depth) {
      if (found || !bag || typeof bag !== "object" || (depth || 0) > 3) return;
      try {
        ["defaultValue", "default", "initialValue", "initValue"].forEach(function (key) {
          if (found || bag[key] == null || bag[key] === "") return;
          var val = bag[key];
          if (typeof val === "boolean") found = val ? "是" : "否";
          else if (typeof val === "number" || typeof val === "string") found = String(val);
        });
        if (bag.__config__) take(bag.__config__, (depth || 0) + 1);
        if (bag.config && bag.config !== bag) take(bag.config, (depth || 0) + 1);
      } catch (err) {}
    }
    try {
      walkOptionSourceHosts(el, function (node) {
        if (found) return;
        try {
          if (node.__vueParentComponent) {
            var vc = node.__vueParentComponent;
            take(vc.props, 0);
            take(vc.attrs, 0);
            take(vc.setupState, 0);
            if (vc.proxy) take(vc.proxy, 0);
          }
        } catch (err) {}
        try {
          if (node.__vue__) {
            take(node.__vue__.$props, 0);
            take(node.__vue__.$attrs, 0);
            take(node.__vue__, 0);
          }
        } catch (err) {}
        try {
          if (node.__config__) take(node.__config__, 0);
          if (node.getAttribute) {
            var attrDef = node.getAttribute("data-default") || node.getAttribute("data-default-value");
            if (attrDef) found = attrDef;
          }
        } catch (err) {}
      });
    } catch (err) {}
    return clip(found, 80);
  }

  function readControlDefaultValue(el, kind, bind) {
    var node = bind && isNativeControl(bind) ? bind : el;
    if (isSensitiveValueField(kind, node) || isSensitiveValueField(kind, el)) return "";

    var schema = readSchemaDefaultValue(el);
    if (schema) return schema;

    try {
      if (kind === "checkbox" || kind === "switch") {
        if (node.defaultChecked || (node.hasAttribute && node.hasAttribute("checked"))) {
          return node.defaultChecked || node.hasAttribute("checked") ? "是" : "";
        }
        return "";
      }
      if (kind === "radio") {
        if (node.defaultChecked || (node.hasAttribute && node.hasAttribute("checked"))) {
          return clip(node.getAttribute("value") || "on", 80);
        }
        return "";
      }
      if (node.tagName === "SELECT") {
        var picked = null;
        Array.prototype.forEach.call(node.options || [], function (opt) {
          if (picked) return;
          if (opt.defaultSelected || (opt.selected && opt.getAttribute("selected") != null)) picked = opt;
        });
        if (!picked) {
          Array.prototype.forEach.call(node.options || [], function (opt) {
            if (picked) return;
            if (opt.selected && opt.value !== "") picked = opt;
          });
        }
        if (picked) return clip(picked.label || picked.textContent || picked.value || "", 80);
        return "";
      }
      // 原生 defaultValue / value 属性（不是用户刚敲的内容；脚本注入时通常等于初始值）
      if (typeof node.defaultValue === "string" && node.defaultValue !== "") {
        // 文本类只用 defaultValue，避免把已填敏感内容当默认值
        if (/^(text|textarea|email|tel|url|search|contenteditable)$/.test(kind)) {
          return clip(node.defaultValue, 80);
        }
      }
      if (/^(number|date|datetime-local|time|month|week|range|color|select|date-range|datetime-range)$/.test(kind)) {
        if (node.hasAttribute && node.hasAttribute("value") && node.getAttribute("value") !== "") {
          return clip(node.getAttribute("value"), 80);
        }
        if (node.value != null && String(node.value) !== "") {
          return clip(String(node.value), 80);
        }
      }
      // 组件展示文本（如已选标签），仅非敏感、非密码
      if (/^(select|cascader|tree-select|switch)$/.test(kind)) {
        var shown = "";
        try {
          var host = widgetHostOf(el) || el;
          var tag = host.querySelector && host.querySelector(".el-select__selected-item, .el-select__tags-text, .ant-select-selection-item, .el-switch__label.is-active");
          if (tag) shown = plainText(tag);
          if (!shown && host.getAttribute) shown = host.getAttribute("data-value") || "";
        } catch (err) { shown = ""; }
        if (shown && shown !== "请选择" && !/^请选择/.test(shown)) return clip(shown, 80);
      }
    } catch (err) {}
    return "";
  }

  function baseField(el) {
    var bind = bindingControl(el);
    var labelling = accessibleLabel(el);
    if ((!labelling || !labelling.text) && bind && bind !== el) {
      var bindLabel = accessibleLabel(bind);
      if (bindLabel && bindLabel.text) labelling = bindLabel;
    }
    var formCtx = (labelling && labelling.formItem) || formItemContext(el) || (bind ? formItemContext(bind) : null);
    var placeholder = clip(
      el.getAttribute("placeholder") ||
      (bind && bind !== el ? bind.getAttribute("placeholder") : "") ||
      "",
      MAX_TEXT
    );
    // layui 显示框里的「请选择」是空选项文案，不是填写提示，别拿它当字段名或后缀。
    if (layuiSelectFor(el)) placeholder = "";
    var labelText = (labelling && labelling.text) || "";
    var labelSource = (labelling && labelling.source) || "none";

    if (labelSource === "form-item") {
      var qualified = qualifyFormItemLabel(labelText, placeholder, formCtx ? formCtx.siblingCount : 0);
      labelText = qualified.text;
      labelSource = qualified.source;
    } else if ((labelSource === "none" || !labelText) && formCtx && formCtx.label) {
      var qualified2 = qualifyFormItemLabel(formCtx.label, placeholder, formCtx.siblingCount);
      labelText = qualified2.text;
      labelSource = qualified2.source;
    } else if ((labelSource === "none" || !labelText) && placeholder) {
      labelText = placeholder;
      labelSource = "placeholder";
    } else if (labelSource === "placeholder") {
      labelText = labelling.text;
      labelSource = "placeholder";
    }

    // 绝不把 radio-group / el-select 这类组件名当成字段名称
    if (isWidgetTypeName(labelText) || isOptionKeyName(labelText)) {
      labelText = "";
      labelSource = "none";
      if (formCtx && formCtx.label && sanitizeFieldTitle(formCtx.label)) {
        var recovered = qualifyFormItemLabel(formCtx.label, placeholder, formCtx.siblingCount);
        labelText = recovered.text;
        labelSource = recovered.source;
      } else if (placeholder && !isWidgetTypeName(placeholder)) {
        labelText = placeholder;
        labelSource = "placeholder";
      }
    }
    labelText = sanitizeFieldTitle(labelText) || (labelSource === "placeholder" || labelSource === "form-item+placeholder" ? normalize(labelText) : "");
    if (isWidgetTypeName(labelText)) {
      labelText = "";
      labelSource = "none";
    }

    var reason = hiddenReason(el);
    var requirement = requiredInfo(el, labelText, (labelling && labelling.elements) || labelElements(el));
    var kind = "text";
    var kindSource = el;
    if (el.tagName === "TEXTAREA") kind = "textarea";
    else if (el.tagName === "SELECT") kind = "select";
    else if (el.tagName === "INPUT") kind = (el.getAttribute("type") || "text").toLowerCase();
    else if (el.isContentEditable || el.getAttribute("contenteditable") === "true" || el.getAttribute("contenteditable") === "") {
      kind = "contenteditable";
    } else {
      var role = (el.getAttribute("role") || "").toLowerCase();
      if (role === "combobox" || role === "listbox") kind = "select";
      else if (role === "spinbutton") kind = "number";
      else if (role === "slider") kind = "range";
      else if (role === "checkbox") kind = "checkbox";
      else if (role === "switch") kind = "switch";
      else if (role === "radio") kind = "radio";
      else if (role === "textbox" || role === "searchbox") kind = "text";
      else kind = "custom";
    }
    kind = detectWidgetKind(el, kind);
    if (layuiSelectFor(el)) {
      // 显示框代表的就是前面那个 select，类型统一按下拉算，才能和原 select 合并成一行。
      kind = "select";
      kindSource = bind || el;
    }
    if (kind === "custom" && bind && bind !== el) {
      kind = detectWidgetKind(bind, bind.tagName === "SELECT" ? "select" : (bind.getAttribute("type") || "text").toLowerCase());
      kindSource = bind;
    }

    var readOnlyEl = bind || el;
    var field = {
      kind: kind,
      tag: el.tagName.toLowerCase(),
      type: kind,
      name: (bind && bind.getAttribute("name")) || el.getAttribute("name") || "",
      id: (bind && bind.id) || el.id || "",
      label: labelText,
      labelSource: labelSource,
      placeholder: placeholder,
      required: requirement.required,
      requiredSources: requirement.requiredSources,
      labelSuggestsRequired: requirement.labelSuggestsRequired,
      requiredMarkNote: requirement.requiredMarkNote || "",
      disabled: isControlDisabled(el),
      readOnly: !!(readOnlyEl.readOnly || readOnlyEl.hasAttribute("readonly") || readOnlyEl.getAttribute("aria-readonly") === "true"),
      hidden: !!reason,
      hiddenReason: reason,
      ariaHidden: isAriaHidden(el),
      legend: legendOf(el),
      help: collectHelp(el, labelText),
      constraints: constraintsOf(bind && bind !== el && isNativeControl(bind) ? bind : el),
      options: [],
      optionsOmitted: 0,
      suggestions: suggestionsOf(bind && bind !== el ? bind : el),
      custom: kind === "custom" || kind === "contenteditable",
      checked: kind === "checkbox" || kind === "radio" ? !!(bind || el).checked : undefined,
      defaultValue: ""
    };

    field.defaultValue = readControlDefaultValue(el, kind, bind);
    // 隐藏 / 蜜罐字段不导出默认值或当前值
    if (field.hidden || field.ariaHidden) field.defaultValue = "";

    if (labelSource === "placeholder") {
      field.nameFromPlaceholder = true;
      pushHelp(field.help, "名称来自占位符", "名称来源");
    } else if (labelSource === "form-item+placeholder") {
      pushHelp(field.help, "名称来自表单项标签，并用占位符区分同组控件", "名称来源");
    }

    var selectEl = el.tagName === "SELECT" ? el : (bind && bind.tagName === "SELECT" ? bind : null);
    if (kind === "select" && selectEl) {
      var selected = selectOptions(selectEl);
      field.options = selected.options;
      field.optionsOmitted = selected.omitted;
      if (selectEl.multiple || selectEl.hasAttribute("multiple")) field.constraints.multiple = true;
    }

    var optionMeta = null;
    if (kind === "select" || kind === "cascader" || kind === "tree-select" || kind === "tag-input") {
      optionMeta = inspectOptionSource(el);
      field.optionSource = optionMeta.source;
      if (optionMeta.url) field.optionSourceUrl = optionMeta.url;
      if (optionMeta.filterable) field.filterableSelect = true;
    }

    if (kind === "select" && selectEl && field.options && field.options.length) {
      // 原生 <select> 带 option：前端固定
      if (field.optionSource !== "remote") field.optionSource = "static";
    }

    if ((kind === "select" || kind === "cascader" || kind === "tree-select" || kind === "tag-input") && (!field.options || !field.options.length)) {
      var assoc = collectAssociatedOptions(el);
      field.options = assoc.options;
      field.optionsOmitted = (field.optionsOmitted || 0) + assoc.omitted;
      if (!assoc.found) {
        field.optionsNotRendered = true;
        if ((optionMeta && optionMeta.source === "remote") || isRemoteOrSearchSelect(el)) {
          field.optionSource = "remote";
          field.remoteSelect = true;
          pushHelp(field.help, "选项需调用接口获取；当前尚未加载", "选项");
        } else if (optionMeta && optionMeta.source === "static") {
          field.staticOptionsPending = true;
          pushHelp(field.help, "选项为前端固定；当前未展开", "选项");
        } else {
          field.optionSource = field.optionSource || "unknown";
          pushHelp(field.help, "选项来源从页面无法判断；当前未渲染", "选项");
        }
      } else {
        // 从组件 props 读到静态数组时，inspectOptionSource 会标 static；否则不臆造。
        if (optionMeta && optionMeta.source === "remote") {
          field.optionSource = "remote";
          field.remoteSelect = true;
        } else if (optionMeta && optionMeta.source === "static") {
          field.optionSource = "static";
        } else if (optionMeta && optionMeta.staticArray) {
          field.optionSource = "static";
        }
        if (isVirtualizedOptions(el)) {
          field.optionsPossiblyIncomplete = true;
          pushHelp(field.help, "选项列表可能为虚拟滚动，当前只列出已渲染项", "选项");
        }
      }
    } else if ((kind === "select" || kind === "cascader" || kind === "tree-select") && field.options && field.options.length) {
      if (optionMeta && optionMeta.source === "remote") {
        field.optionSource = "remote";
        field.remoteSelect = true;
      } else if (field.optionSource !== "remote" && optionMeta && (optionMeta.source === "static" || optionMeta.staticArray)) {
        field.optionSource = "static";
      }
      if (isVirtualizedOptions(el)) {
        field.optionsPossiblyIncomplete = true;
        pushHelp(field.help, "选项列表可能为虚拟滚动，当前只列出已渲染项", "选项");
      }
    }

    if (kind === "transfer" || kind === "tree-select" || kind === "rate" || kind === "upload" || kind === "tag-input") {
      var more = collectAssociatedOptions(el);
      if (more.found && (!field.options || !field.options.length)) {
        field.options = more.options;
        field.optionsOmitted = (field.optionsOmitted || 0) + more.omitted;
      }
    }

    var panel = inactivePanelInfo(el);
    if (panel.inactive) {
      field.inInactivePanel = true;
      if (!reason) {
        field.hidden = true;
        field.hiddenReason = panel.reason;
        reason = panel.reason;
      } else if (field.hiddenReason && field.hiddenReason.indexOf("未激活") === -1) {
        field.hiddenReason = panel.reason + "；" + field.hiddenReason;
      }
      pushHelp(field.help, panel.reason, "可见性");
    }

    var repeat = repeaterNote(el);
    if (repeat) pushHelp(field.help, repeat, "结构");

    if (reason && !panel.inactive) {
      pushHelp(field.help, "当前隐藏，可能为条件显示", "可见性");
    } else if (reason && panel.inactive) {
      pushHelp(field.help, "当前隐藏，可能为条件显示", "可见性");
    }

    return field;
  }

  var formKeys = new WeakMap();
  var formSerial = 0;

  function formKey(form) {
    if (!form) return "none";
    if (!formKeys.has(form)) {
      formSerial += 1;
      formKeys.set(form, "form-" + formSerial);
    }
    return formKeys.get(form);
  }

  function formInfo(form) {
    if (!form) {
      return { key: "none", id: "", name: "", label: "", outside: true };
    }
    var doc = ownerDocument(form);
    var label = clip(form.getAttribute("aria-label"), 120) || textFromIds(doc, form.getAttribute("aria-labelledby"));
    return {
      key: formKey(form),
      id: form.id || "",
      name: form.getAttribute("name") || "",
      label: label || "",
      outside: false
    };
  }

  // 单选、多选的 value 是控件定义，不是用户在文本框里打的内容。
  // 没写 value 时，HTML 默认提交 "on"。
  function controlValue(el) {
    if (!el || !el.getAttribute) return "";
    if (el.tagName !== "INPUT") return el.getAttribute("value") || el.getAttribute("data-value") || "";
    if (el.hasAttribute("value")) return el.getAttribute("value");
    var type = (el.getAttribute("type") || "").toLowerCase();
    if (type === "checkbox" || type === "radio") return "on";
    return "";
  }

  function choiceChecked(el) {
    if (!el) return false;
    if (el.checked) return true;
    if (el.getAttribute && el.getAttribute("aria-checked") === "true") return true;
    if (/\bis-checked\b/.test(classBlob(el))) return true;
    return false;
  }

  function mergeHelp(members) {
    var help = [];
    members.forEach(function (field) {
      (field.help || []).forEach(function (item) {
        pushHelp(help, item.text, item.source);
      });
    });
    return help;
  }

  function makeGroup(kind, members, elements) {
    var labelling = groupLabel(elements);
    var options = [];
    var omitted = 0;
    members.forEach(function (field, index) {
      var el = elements[index];
      if (options.length >= MAX_OPTIONS) {
        omitted += 1;
        truncatedOptions = true;
        return;
      }
      options.push({
        value: controlValue(el),
        label: choiceOptionLabel(el, field),
        disabled: field.disabled,
        checked: choiceChecked(el) || !!field.checked,
        hidden: field.hidden,
        hiddenReason: field.hiddenReason
      });
    });

    var sources = [];
    members.forEach(function (field) {
      (field.requiredSources || []).forEach(function (source) {
        if (sources.indexOf(source) === -1) sources.push(source);
      });
    });
    var markNotes = [];
    members.forEach(function (field) {
      if (field.requiredMarkNote && markNotes.indexOf(field.requiredMarkNote) === -1) {
        markNotes.push(field.requiredMarkNote);
      }
    });
    var groupLabelEls = [];
    var fieldset = elements[0].closest && elements[0].closest("fieldset");
    if (fieldset) {
      var legend = fieldset.querySelector("legend");
      if (legend) groupLabelEls.push(legend);
    }
    var groupParent = elements[0].closest && elements[0].closest("[role='radiogroup'], [role='group']");
    if (groupParent) groupLabelEls.push(groupParent);
    var groupMarks = inspectRequiredMarks(elements[0], labelling.text, groupLabelEls);
    if (groupMarks.found) {
      groupMarks.markSources.forEach(function (source) {
        if (sources.indexOf(source) === -1) sources.push(source);
      });
      groupMarks.markNotes.forEach(function (note) {
        if (markNotes.indexOf(note) === -1) markNotes.push(note);
      });
    }
    var labelSuggestsRequired = members.some(function (field) { return field.labelSuggestsRequired; }) || groupMarks.found || textHasRequiredCue(labelling.text);

    var allHidden = members.every(function (field) { return field.hidden; });
    var hiddenField = members.filter(function (field) { return field.hidden; })[0];
    var first = members[0];
    var groupTitle = sanitizeFieldTitle(labelling.text);
    var groupSource = labelling.source;
    if (!groupTitle) {
      groupSource = "none";
    }
    var groupField = {
      kind: kind,
      tag: "input",
      type: kind === "radio-group" ? "radio" : "checkbox",
      name: first.name,
      id: first.id,
      label: groupTitle,
      labelSource: groupSource,
      placeholder: "",
      required: sources.length > 0 || labelSuggestsRequired,
      requiredSources: sources,
      labelSuggestsRequired: labelSuggestsRequired,
      requiredMarkNote: markNotes.join("；"),
      disabled: members.every(function (field) { return field.disabled; }),
      readOnly: false,
      hidden: allHidden,
      hiddenReason: allHidden && hiddenField ? hiddenField.hiddenReason : "",
      ariaHidden: members.every(function (field) { return field.ariaHidden; }),
      legend: labelling.source === "legend" ? labelling.text : first.legend,
      help: mergeHelp(members),
      constraints: {},
      options: options,
      optionsOmitted: omitted,
      // 选项就写在页面上，值来源是前端固定，不必再等模型猜。
      optionSource: options.length ? "static" : "",
      suggestions: [],
      custom: false,
      defaultValue: ""
    };
    var checkedLabels = [];
    members.forEach(function (field, index) {
      var node = elements[index];
      if (choiceChecked(node) || field.checked) {
        checkedLabels.push(normalize(choiceOptionLabel(node, field)));
      }
    });
    checkedLabels = checkedLabels.filter(Boolean);
    if (checkedLabels.length) groupField.defaultValue = clip(checkedLabels.join("、"), 80);
    return groupField;
  }

  function groupFields(raw, elements) {
    var domIds = new WeakMap();
    var domSerial = 0;
    function domId(node) {
      if (!node) return "0";
      if (!domIds.has(node)) {
        domSerial += 1;
        domIds.set(node, String(domSerial));
      }
      return domIds.get(node);
    }

    // 先按组容器 / 表单项合并，没有 name 的 Element 单选也能收成一行。
    var assigned = new Set();
    var choiceGroups = [];
    function consumeChoice(rootOf, minLen) {
      var map = new Map();
      raw.forEach(function (field, index) {
        if (assigned.has(index)) return;
        var el = elements[index];
        var ctype = choiceControlType(el);
        if (!ctype) return;
        var root = rootOf(el, ctype);
        if (!root) return;
        var key = ctype + "|" + domId(root);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push({ field: field, el: el, index: index, ctype: ctype });
      });
      map.forEach(function (items) {
        if (items.length < minLen) return;
        items.sort(function (a, b) { return a.index - b.index; });
        items.forEach(function (item) { assigned.add(item.index); });
        choiceGroups.push({
          kind: items[0].ctype === "radio" ? "radio-group" : "checkbox-group",
          items: items
        });
      });
    }
    consumeChoice(function (el) { return explicitChoiceRoot(el); }, 2);
    consumeChoice(function (el, ctype) { return formItemChoiceRoot(el, ctype); }, 2);
    consumeChoice(function (el, ctype) { return implicitChoiceRoot(el, ctype); }, 2);

    var nameMap = new Map();
    raw.forEach(function (field, index) {
      if (assigned.has(index) || !field.name) return;
      var el = elements[index];
      var ctype = choiceControlType(el);
      if (!ctype) return;
      var key = formKey(el.form || (el.closest && el.closest("form"))) + "|" + ctype + "|" + field.name;
      if (!nameMap.has(key)) nameMap.set(key, []);
      nameMap.get(key).push({ field: field, el: el, index: index, ctype: ctype });
    });
    nameMap.forEach(function (items) {
      if (items[0].ctype === "checkbox" && items.length < 2) return;
      items.sort(function (a, b) { return a.index - b.index; });
      items.forEach(function (item) { assigned.add(item.index); });
      choiceGroups.push({
        kind: items[0].ctype === "radio" ? "radio-group" : "checkbox-group",
        items: items
      });
    });
    var groupAt = new Map();
    choiceGroups.forEach(function (group) {
      groupAt.set(group.items[0].index, group);
    });

    // OTP / PIN：相邻的单字符输入合成一个字段
    var otpBuckets = [];
    var otpUsed = new Set();
    for (var i = 0; i < elements.length; i += 1) {
      if (otpUsed.has(i) || !looksLikeOtpInput(elements[i])) continue;
      var run = [{ field: raw[i], el: elements[i], index: i }];
      otpUsed.add(i);
      var j = i + 1;
      while (j < elements.length && looksLikeOtpInput(elements[j])) {
        var prev = run[run.length - 1].el;
        var next = elements[j];
        var close = false;
        try {
          if (prev.parentElement && prev.parentElement === next.parentElement) close = true;
          else if (prev.nextElementSibling === next) close = true;
          else if (prev.parentElement && prev.parentElement.nextElementSibling && prev.parentElement.nextElementSibling.contains(next)) close = true;
        } catch (err) {}
        if (!close) break;
        run.push({ field: raw[j], el: next, index: j });
        otpUsed.add(j);
        j += 1;
      }
      if (run.length >= 2) otpBuckets.push(run);
      else run.forEach(function (item) { otpUsed.delete(item.index); });
    }

    var skip = new Set();
    var ordered = [];

    otpBuckets.forEach(function (run) {
      run.forEach(function (item) { skip.add(item.index); });
      var first = run[0].field;
      var otpField = {
        kind: "otp",
        tag: "input",
        type: "otp",
        name: first.name || "",
        id: first.id || "",
        label: first.label || "验证码",
        labelSource: first.labelSource || "group",
        placeholder: first.placeholder || "",
        required: run.some(function (item) { return item.field.required; }),
        requiredSources: first.requiredSources || [],
        labelSuggestsRequired: run.some(function (item) { return item.field.labelSuggestsRequired; }),
        requiredMarkNote: first.requiredMarkNote || "",
        disabled: run.every(function (item) { return item.field.disabled; }),
        readOnly: false,
        hidden: run.every(function (item) { return item.field.hidden; }),
        hiddenReason: first.hiddenReason || "",
        ariaHidden: false,
        legend: first.legend || "",
        help: [{ text: "由 " + run.length + " 个单字符输入框组成；未读取已填内容", source: "结构" }],
        constraints: { maxlength: String(run.length), inputmode: "numeric" },
        options: [],
        optionsOmitted: 0,
        suggestions: [],
        custom: false,
        otpLength: run.length
      };
      ordered.push({ field: otpField, el: run[0].el, index: run[0].index });
    });

    raw.forEach(function (field, index) {
      if (skip.has(index)) return;
      var group = groupAt.get(index);
      if (group) {
        ordered.push({
          field: makeGroup(
            group.kind,
            group.items.map(function (item) { return item.field; }),
            group.items.map(function (item) { return item.el; })
          ),
          el: group.items[0].el,
          index: index
        });
        return;
      }
      if (assigned.has(index)) return;
      ordered.push({ field: field, el: elements[index], index: index });
    });

    // 稳定一点：按首次出现顺序
    ordered.sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
    return ordered;
  }

  function pageUrl(doc) {
    try {
      var url = new URL(doc.location.href);
      return url.origin + url.pathname;
    } catch (err) {
      return "";
    }
  }

  function extractDocument(doc) {
    var elements = collectElements(doc);
    var raw = elements.map(function (el) {
      try {
        var field = baseField(el);
        field.formKey = formKey(el.form || (el.closest && el.closest("form")));
        return field;
      } catch (err) {
        return {
          kind: "custom",
          tag: (el.tagName || "").toLowerCase(),
          type: "custom",
          name: el.getAttribute ? (el.getAttribute("name") || "") : "",
          id: el.id || "",
          label: "",
          labelSource: "none",
          placeholder: "",
          required: false,
          requiredSources: [],
          labelSuggestsRequired: false,
          requiredMarkNote: "",
          disabled: false,
          readOnly: false,
          hidden: false,
          hiddenReason: "",
          ariaHidden: false,
          legend: "",
          help: [{ text: "这个控件没有完整读出。", source: "抽取" }],
          constraints: {},
          options: [],
          optionsOmitted: 0,
          suggestions: [],
          custom: true,
          formKey: "none"
        };
      }
    });

    var ordered = groupFields(raw, elements);
    var forms = [];
    var formIndex = new Map();

    function bucketFor(el) {
      var form = (el && (el.form || (el.closest && el.closest("form")))) || null;
      var info = formInfo(form);
      if (!formIndex.has(info.key)) {
        var entry = {
          id: info.id,
          name: info.name,
          label: info.label,
          outside: info.outside,
          fields: [],
          hiddenFields: []
        };
        formIndex.set(info.key, entry);
        forms.push(entry);
      }
      return formIndex.get(info.key);
    }

    // 同名/同 id 可见与隐藏副本优先留可见；同一组件外壳与其内部绑定控件也只留外壳。
    var preferred = [];
    var bestByKey = {};

    function scoreItem(item) {
      var field = item.field;
      var score = 0;
      if (!field.hidden) score += 8;
      if (isWidgetHost(item.el)) score += 4;
      if (field.label) score += 2;
      if (field.name) score += 1;
      return score;
    }

    ordered.forEach(function (item, orderIndex) {
      var field = item.field;
      var key = "";
      if (field.name) key = "name:" + (field.formKey || "") + ":" + field.name + ":" + (field.kind || "");
      else if (field.id) key = "id:" + field.id;
      if (!key) {
        preferred.push(item);
        return;
      }
      var prev = bestByKey[key];
      if (!prev) {
        bestByKey[key] = { item: item, orderIndex: orderIndex };
        return;
      }
      if (scoreItem(item) > scoreItem(prev.item)) bestByKey[key] = { item: item, orderIndex: orderIndex };
      else if (scoreItem(item) === scoreItem(prev.item) && orderIndex < prev.orderIndex) {
        bestByKey[key] = { item: item, orderIndex: orderIndex };
      }
    });
    Object.keys(bestByKey).forEach(function (key) {
      preferred.push(bestByKey[key].item);
    });

    // 无 name/id 的可见外壳 vs 其内部绑定层：仅当一个 DOM 包含另一个时合并。
    // 同一 date-editor 里的开始/结束输入不要合并。
    var merged = [];
    preferred.forEach(function (item) {
      var replaced = false;
      for (var i = 0; i < merged.length; i += 1) {
        var other = merged[i];
        var related = false;
        try {
          related = (item.el.contains && item.el.contains(other.el)) ||
            (other.el.contains && other.el.contains(item.el));
        } catch (err) { related = false; }
        if (!related) continue;
        if (scoreItem(item) > scoreItem(other)) merged[i] = item;
        replaced = true;
        break;
      }
      if (!replaced) merged.push(item);
    });
    preferred = merged;
    preferred.sort(function (a, b) {
      return elements.indexOf(a.el) - elements.indexOf(b.el);
    });

    function humanLabelOf(field) {
      var lab = sanitizeFieldTitle(field && field.label || "");
      if (lab) return lab;
      if (field && (field.labelSource === "placeholder" || field.labelSource === "form-item+placeholder")) {
        var ph = normalize(field.label || field.placeholder || "");
        if (ph && !isWidgetTypeName(ph)) return ph;
      }
      return "";
    }

    function optionSignature(field) {
      return (field.options || []).map(function (opt) {
        return normalize(opt.label || "") + "=" + normalize(String(opt.value == null ? "" : opt.value));
      }).join("|");
    }

    // 丢掉没有人读标题的隐藏残留（内部绑定层 / 孤儿节点），避免刷出一堆「（无标签）」
    preferred = preferred.filter(function (item) {
      var field = item.field;
      if (!field.hidden) return true;
      if (humanLabelOf(field)) return true;
      if (field.unrendered) return true;
      // 有稳定 name 的隐藏域（csrf 等）保留；生成的 el-id 不算
      if (field.name && !/^el[-_]/i.test(field.name) && field.name.length < 80) return true;
      if (field.kind === "hidden" || field.hiddenReason === "type=hidden") return true;
      var ctx = null;
      try { ctx = formItemContext(item.el); } catch (err) { ctx = null; }
      if (ctx && sanitizeFieldTitle(ctx.label)) {
        field.label = sanitizeFieldTitle(ctx.label);
        field.labelSource = "form-item";
        return true;
      }
      // 无表单项标签、无人类标题、也无业务 name：隐藏孤儿，不输出
      return false;
    });

    // 同名中文标题 + 相同 是/否 选项：丢掉无标题/组件名残留的 radio-group 副本
    var kept = [];
    preferred.forEach(function (item) {
      var field = item.field;
      var sig = optionSignature(field);
      var human = humanLabelOf(field);
      var drop = false;
      if (!human && (field.kind === "radio-group" || field.kind === "checkbox-group" || field.kind === "radio" || field.kind === "select")) {
        for (var i = 0; i < kept.length; i += 1) {
          var other = kept[i].field;
          var otherHuman = humanLabelOf(other);
          if (!otherHuman) continue;
          if (optionSignature(other) === sig && sig) {
            drop = true;
            break;
          }
          // 是否对接到总部 vs 无名 是/否
          if ((field.kind === "radio-group" || field.kind === "select") &&
              /是/.test(sig) && /否/.test(sig) &&
              (other.kind === "radio-group" || other.kind === "select" || other.kind === "radio") &&
              /是/.test(optionSignature(other)) && /否/.test(optionSignature(other))) {
            drop = true;
            break;
          }
        }
      }
      if (!drop) kept.push(item);
    });
    preferred = kept;

    // 同一表单项，或同标签 + 同类型 + 同选项签名：只留一条。
    // 级联外壳、内部输入、以及无 name/id 的重复挂载会撞在这里。
    function sameFormItem(a, b) {
      try {
        var left = formItemContext(a.el);
        var right = formItemContext(b.el);
        return !!(left && right && left.item && left.item === right.item);
      } catch (err) {
        return false;
      }
    }

    function isDuplicateField(a, b) {
      var fa = a.field;
      var fb = b.field;
      if (!fa || !fb || (fa.kind || "") !== (fb.kind || "")) return false;
      var leftLabel = humanLabelOf(fa);
      var rightLabel = humanLabelOf(fb);
      if (!leftLabel || leftLabel !== rightLabel) return false;
      var leftPlaceholder = normalize(fa.placeholder);
      var rightPlaceholder = normalize(fb.placeholder);
      if (leftPlaceholder && rightPlaceholder && leftPlaceholder !== rightPlaceholder) return false;
      var leftLegend = normalize(fa.legend);
      var rightLegend = normalize(fb.legend);
      if (leftLegend && rightLegend && leftLegend !== rightLegend) return false;
      if (fa.name && fb.name && fa.name !== fb.name) return false;
      var leftSig = optionSignature(fa);
      var rightSig = optionSignature(fb);
      if (leftSig && rightSig && leftSig !== rightSig) return false;
      var sameSignature = !!(leftSig && leftSig === rightSig);
      var contained = false;
      try {
        contained = !!(a.el && b.el && ((a.el.contains && a.el.contains(b.el)) || (b.el.contains && b.el.contains(a.el))));
      } catch (err) { contained = false; }
      return sameSignature || contained || sameFormItem(a, b);
    }

    function betterDuplicate(a, b) {
      var preferB = false;
      if (!!a.field.hidden !== !!b.field.hidden) preferB = !!a.field.hidden;
      else if ((a.field.options || []).length !== (b.field.options || []).length) {
        preferB = (b.field.options || []).length > (a.field.options || []).length;
      } else if (isWidgetHost(a.el) !== isWidgetHost(b.el)) preferB = isWidgetHost(b.el);
      else preferB = elements.indexOf(b.el) >= 0 && (elements.indexOf(a.el) < 0 || elements.indexOf(b.el) < elements.indexOf(a.el));
      var winner = preferB ? b : a;
      var loser = preferB ? a : b;
      // 可见那条若没读到选项，把重复副本上已经读到的选项补上。
      if ((winner.field.options || []).length === 0 && (loser.field.options || []).length) {
        winner.field.options = loser.field.options;
        winner.field.optionsOmitted = loser.field.optionsOmitted || 0;
        if (!winner.field.optionSource && loser.field.optionSource) winner.field.optionSource = loser.field.optionSource;
      }
      return winner;
    }

    var deduped = [];
    preferred.forEach(function (item) {
      var matchAt = -1;
      var i;
      for (i = 0; i < deduped.length; i += 1) {
        if (isDuplicateField(deduped[i], item)) {
          matchAt = i;
          break;
        }
      }
      if (matchAt === -1) deduped.push(item);
      else deduped[matchAt] = betterDuplicate(deduped[matchAt], item);
    });
    preferred = deduped;

    preferred.forEach(function (item) {
      // 输出前再清一次组件名标题
      if (isWidgetTypeName(item.field.label)) {
        item.field.label = "";
        item.field.labelSource = "none";
      }
      if (forms.reduce(function (sum, form) {
        return sum + form.fields.length + form.hiddenFields.length;
      }, 0) >= MAX_FIELDS) {
        truncatedFields = true;
        return;
      }
      var entry = bucketFor(item.el);
      if (item.field.hidden) entry.hiddenFields.push(item.field);
      else entry.fields.push(item.field);
    });

    // 便宜读取组件 schema 里尚未渲染的条件字段；读不到就跳过，绝不编造。
    try {
      var renderedKeys = {};
      forms.forEach(function (form) {
        (form.fields || []).concat(form.hiddenFields || []).forEach(function (field) {
          if (field.name) renderedKeys["n:" + field.name] = 1;
          if (field.label) renderedKeys["l:" + field.label] = 1;
          if (field.id) renderedKeys["i:" + field.id] = 1;
        });
      });
      var schemaFields = collectUnrenderedSchemaFields(doc);
      schemaFields.forEach(function (field) {
        if (field.name && renderedKeys["n:" + field.name]) return;
        if (field.label && renderedKeys["l:" + field.label]) return;
        if (forms.reduce(function (sum, form) {
          return sum + form.fields.length + form.hiddenFields.length;
        }, 0) >= MAX_FIELDS) {
          truncatedFields = true;
          return;
        }
        var entry = forms[0] || bucketFor(null);
        entry.hiddenFields.push(field);
      });
    } catch (err) {}

    return {
      url: pageUrl(doc),
      title: clip(doc.title, 120),
      forms: forms
    };
  }

  function frameLooksLikeEditor(frame) {
    var blob = [
      frame.id || "",
      frame.name || "",
      classBlob(frame),
      frame.getAttribute && frame.getAttribute("title") || "",
      frame.getAttribute && frame.getAttribute("src") || "",
      classBlob(frame.parentElement)
    ].join(" ").toLowerCase();
    return /tinymce|tox|ckeditor|cke_|quill|wangeditor|w-e-|ueditor|monaco|codemirror|editor/.test(blob);
  }

  function syntheticEditorField(frame) {
    var labelling = accessibleLabel(frame) || { text: "", source: "none" };
    if (!labelling.text) {
      var formItem = formItemContext(frame);
      if (formItem && formItem.label) labelling = { text: formItem.label, source: "form-item" };
    }
    return {
      kind: "contenteditable",
      tag: "iframe",
      type: "contenteditable",
      name: frame.getAttribute("name") || "",
      id: frame.id || "",
      label: labelling.text || "富文本编辑器",
      labelSource: labelling.source || "editor",
      placeholder: "",
      required: false,
      requiredSources: [],
      labelSuggestsRequired: false,
      requiredMarkNote: "",
      disabled: false,
      readOnly: false,
      hidden: !!hiddenReason(frame),
      hiddenReason: hiddenReason(frame),
      ariaHidden: isAriaHidden(frame),
      legend: "",
      help: [{ text: "识别为富文本/代码编辑器框架；未读取正文内容", source: "编辑器" }],
      constraints: {},
      options: [],
      optionsOmitted: 0,
      suggestions: [],
      custom: true,
      editorFrame: true,
      formKey: formKey(frame.closest && frame.closest("form"))
    };
  }

  var pendingEditorFields = [];

  function walk(doc, depth, out) {
    out.push(doc);
    if (depth >= 3 || !doc.querySelectorAll) return;
    Array.prototype.forEach.call(doc.querySelectorAll("iframe, frame"), function (frame) {
      try {
        var child = frame.contentDocument;
        var srcdoc = frame.getAttribute && frame.getAttribute("srcdoc");
        var hasControls = child && child.querySelector && child.querySelector("input, textarea, select, [contenteditable='true']");
        // Chrome 会把 srcdoc 同步放进 contentDocument。个别环境文档还是空的，就解析 srcdoc 本身。
        if (!hasControls && srcdoc && typeof DOMParser !== "undefined") {
          var parsed = new DOMParser().parseFromString(srcdoc, "text/html");
          if (parsed && parsed.querySelector && parsed.querySelector("input, textarea, select, [contenteditable='true']")) {
            walk(parsed, depth + 1, out);
            return;
          }
        }
        if (child) walk(child, depth + 1, out);
        else {
          blockedFrames += 1;
          if (frameLooksLikeEditor(frame)) pendingEditorFields.push({ doc: doc, field: syntheticEditorField(frame), el: frame });
        }
      } catch (err) {
        blockedFrames += 1;
        if (frameLooksLikeEditor(frame)) pendingEditorFields.push({ doc: doc, field: syntheticEditorField(frame), el: frame });
      }
    });
  }

  var docs = [];
  try {
    walk(document, 0, docs);
  } catch (err) {
    docs = [document];
    notes.push("遍历框架时出错，只保留了主文档。");
  }

  var seenDoc = new Set();
  var pages = [];
  docs.forEach(function (doc) {
    if (seenDoc.has(doc)) return;
    seenDoc.add(doc);
    try {
      pages.push(extractDocument(doc));
    } catch (err) {
      notes.push("有一个文档没有读完。");
    }
  });

  // 把跨域/读不到的编辑器 iframe 挂到对应文档的表单结果里
  try {
    pendingEditorFields.forEach(function (item) {
      pages.forEach(function (page) {
        // extractDocument 已按文档生成；这里只能再扫一次同文档补充
      });
    });
  } catch (err) {}

  var forms = [];
  pages.forEach(function (page) {
    page.forms.forEach(function (form) {
      if (page.url && page.url !== pages[0].url) form.frameUrl = page.url;
      forms.push(form);
    });
  });

  try {
    if (pendingEditorFields.length) {
      pendingEditorFields.forEach(function (item) {
        var target = forms[0];
        if (!target) {
          target = { id: "", name: "", label: "", outside: true, fields: [], hiddenFields: [] };
          forms.push(target);
        }
        if (item.field.hidden) target.hiddenFields.push(item.field);
        else target.fields.push(item.field);
      });
      notes.push("有富文本/编辑器框架未能进入内容文档，已按外层标记为富文本，未读取正文。");
    }
  } catch (err) {}

  if (blockedFrames) {
    notes.push("有 " + blockedFrames + " 个跨域或无法访问的框架没有读取。");
  }
  if (truncatedFields) notes.push("控件过多，只保留了前 " + MAX_FIELDS + " 个。");
  if (truncatedOptions) notes.push("有的选项列表过长，已截断，不能把没列出的选项补全。");

  var main = pages[0] || { title: "", url: "" };
  return {
    ok: true,
    page: { title: main.title || "", url: main.url || "" },
    notes: notes,
    forms: forms
  };
}
