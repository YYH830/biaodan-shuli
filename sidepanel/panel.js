/**
 * 三标签：表单梳理（抓表格+下载）/ 表单模版（保存与快速录入）/ AI对话。
 * 「抓取当前表单」与对话工具 extract_current_form 共用 readForms() → extractFormFields()。
 * 模版写入仅在用户于「表单模版」中点选后执行；不自动填、不提交。
 */
(function () {
  var PAGE_ASK_RE = /当前页|这个页面|本页|网页|页面上|抓取|提取|读取|看看|有什么|标题|列表|按钮|链接|表格|内容|正文|摘要|总结/;
  var FORM_ASK_RE = /表单|字段|必填|下拉|选项|梳理表单|抓取当前表单|表单规则|隐藏字段|条件显示/;

  var state = {
    config: null,
    permission: "unknown",
    tab: "form",
    extraction: null,
    writeup: null,
    formNotice: null,
    templateNotice: null,
    templateRanked: [],
    templateDraftName: "",
    templateCapture: null,
    turns: [],
    pageSnapshot: null,
    chatNotice: null,
    busy: false,
    busyMode: "",
    abort: null,
    restored: false,
    activeTabUrl: "",
    view: "setup",
    setupKey: ""
  };

  var progress = document.getElementById("progress");
  var paneSetup = document.getElementById("paneSetup");
  var setupBackBtn = document.getElementById("setupBackBtn");
  var setupBaseUrl = document.getElementById("setupBaseUrl");
  var setupModel = document.getElementById("setupModel");
  var setupApiKey = document.getElementById("setupApiKey");
  var setupKeyHint = document.getElementById("setupKeyHint");
  var setupToggleKey = document.getElementById("setupToggleKey");
  var setupSaveBtn = document.getElementById("setupSaveBtn");
  var setupTestBtn = document.getElementById("setupTestBtn");
  var setupStatus = document.getElementById("setupStatus");
  var appBar = document.getElementById("appBar");
  var tabForm = document.getElementById("tabForm");
  var tabChat = document.getElementById("tabChat");
  var paneForm = document.getElementById("paneForm");
  var paneChat = document.getElementById("paneChat");
  var formScroll = document.getElementById("formScroll");
  var formIntro = document.getElementById("formIntro");
  var formResult = document.getElementById("formResult");
  var formNotice = document.getElementById("formNotice");
  var formHint = document.getElementById("formHint");
  var captureFormBtn = document.getElementById("captureFormBtn");
  var exportPackBtn = document.getElementById("exportPackBtn");
  var formSettingsBtn = document.getElementById("formSettingsBtn");
  var tabTemplates = document.getElementById("tabTemplates");
  var paneTemplates = document.getElementById("paneTemplates");
  var templatePanel = document.getElementById("templatePanel");
  var templateNotice = document.getElementById("templateNotice");
  var saveTemplateBtn = document.getElementById("saveTemplateBtn");
  var refreshTemplatesBtn = document.getElementById("refreshTemplatesBtn");
  var templateSettingsBtn = document.getElementById("templateSettingsBtn");
  var thread = document.getElementById("thread");
  var threadScroll = document.getElementById("threadScroll");
  var clearBtn = document.getElementById("clearBtn");
  var settingsBtn = document.getElementById("settingsBtn");
  var composer = document.getElementById("composer");
  var input = document.getElementById("input");
  var sendBtn = document.getElementById("sendBtn");

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function setButtonLabel(btn, text) {
    if (!btn) return;
    var label = btn.querySelector(".btn-label");
    if (label) label.textContent = text;
    else btn.textContent = text;
  }

  var OP_ICONS = {
    download: '<path d="M12 4v10"/><path d="m8 10 4 4 4-4"/><path d="M5 18h14"/>',
    clear: '<path d="M5 7h14"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M8 7l.8 12.2A1.5 1.5 0 0 0 10.3 20.5h3.4a1.5 1.5 0 0 0 1.5-1.3L16 7"/>',
    apply: '<path d="M5 12.5 9.5 17 19 7"/>',
    rename: '<path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13 7l4 4"/>',
    trash: '<path d="M5 7h14"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M8 7l.8 12.2A1.5 1.5 0 0 0 10.3 20.5h3.4a1.5 1.5 0 0 0 1.5-1.3L16 7"/>'
  };

  function opButton(className, icon, label, action) {
    var btn = el("button", className || "op-btn");
    btn.type = "button";
    if (action) btn.dataset.action = action;
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "op-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = OP_ICONS[icon] || "";
    btn.appendChild(svg);
    btn.appendChild(el("span", "btn-label", label));
    return btn;
  }

  function isConfigured() {
    return FormTool.isConfigured(state.config);
  }

  function countFields(extraction) {
    var visible = 0;
    var hidden = 0;
    (extraction && extraction.forms || []).forEach(function (form) {
      visible += (form.fields || []).length;
      hidden += (form.hiddenFields || []).length;
    });
    return { visible: visible, hidden: hidden, total: visible + hidden };
  }

  function pageKey(url) {
    if (!url) return "";
    try {
      var parsed = new URL(url);
      return parsed.origin + parsed.pathname;
    } catch (err) {
      return String(url).split("?")[0].split("#")[0];
    }
  }

  function pageHost(url) {
    try {
      return new URL(url).host;
    } catch (err) {
      return "";
    }
  }

  function friendlyTabError(err) {
    var message = (err && err.message) || String(err || "");
    var url = (err && err.tabUrl) || state.activeTabUrl || "";
    if (/^file:/i.test(url) || /file URL|Cannot access contents of url ["']file:/i.test(message)) {
      return "这是本地文件，Chrome 默认不让扩展读取。请到 chrome://extensions 打开本扩展的「允许访问文件网址」，或把页面放到普通网页上再抓取。";
    }
    if (/^(chrome|chrome-extension|edge|about|devtools|view-source|chrome-untrusted):/i.test(url) ||
        /Cannot access|cannot be scripted|extensions gallery|chromewebstore|The extensions gallery/i.test(message)) {
      return "这个地址不能读取。浏览器内置页（chrome://）、应用商店、开发者工具和扩展自己的页面都会拒绝访问。请打开普通的 http 或 https 网页再试。";
    }
    if (/No tab with id|Frame with ID|Cannot access contents/i.test(message)) {
      return "还读不到当前标签页。请先点一次工具栏上的「表单梳理」，回到目标网页后再抓取。";
    }
    if (message === "restricted") {
      return friendlyTabError({ message: "Cannot access", tabUrl: url });
    }
    return message || "没有读到当前页。";
  }

  function getActiveTab() {
    return chrome.windows.getCurrent().then(function (win) {
      return chrome.tabs.query({ active: true, windowId: win.id });
    }).then(function (tabs) {
      var tab = tabs && tabs[0];
      if (tab && tab.url && tab.url.indexOf("chrome-extension://") !== 0) return tab;
      return chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(function (fallback) {
        var next = (fallback || []).filter(function (item) {
          return item.url && item.url.indexOf("chrome-extension://") !== 0;
        })[0];
        return next || tab || (fallback && fallback[0]) || null;
      });
    });
  }

  function compact(value) {
    if (Array.isArray(value)) {
      return value.map(compact).filter(function (item) { return item !== undefined; });
    }
    if (value && typeof value === "object") {
      var out = {};
      Object.keys(value).forEach(function (key) {
        var next = compact(value[key]);
        if (next === undefined || next === "" || next === false) return;
        if (Array.isArray(next) && !next.length) return;
        out[key] = next;
      });
      return Object.keys(out).length ? out : undefined;
    }
    if (value === null || value === undefined || value === "") return undefined;
    return value;
  }

  function stripSecretsForModel(extraction) {
    var cloned = compact(JSON.parse(JSON.stringify(extraction || {}))) || {};
    function scrubField(field) {
      if (!field || typeof field !== "object") return;
      var kind = String(field.kind || field.type || "").toLowerCase();
      if (kind === "password" || kind === "hidden") {
        if (field.defaultValue) field.defaultValue = "";
        if (field.value) field.value = "";
      }
      if (/password|passwd|csrf|token|secret|honeypot|trap|api[_-]?key/i.test(String(field.name || "") + " " + String(field.id || ""))) {
        if (field.defaultValue) field.defaultValue = "";
        if (field.value) field.value = "";
      }
    }
    (cloned.forms || []).forEach(function (form) {
      (form.fields || []).forEach(scrubField);
      (form.hiddenFields || []).forEach(scrubField);
    });
    return cloned;
  }

  function requestPageAccessNow() {
    try {
      return Promise.resolve(chrome.permissions.request({
        origins: ["http://*/*", "https://*/*"]
      })).catch(function () { return true; });
    } catch (err) {
      return Promise.resolve(true);
    }
  }

  function setSetupStatus(text, tone) {
    setupStatus.textContent = text || "";
    setupStatus.className = "setup-status" + (tone ? " " + tone : "");
  }

  function loadSetupFields() {
    var config = FormTool.defaultConfig(state.config || {});
    setupBaseUrl.value = config.apiBaseUrl;
    setupModel.value = config.model;
    state.setupKey = config.apiKey || "";
    setupApiKey.value = "";
    setupApiKey.type = "password";
    setupToggleKey.setAttribute("aria-label", "显示密钥");
    setupToggleKey.title = "显示密钥";
    if (state.setupKey) {
      setupKeyHint.textContent = FormTool.keyHint(state.setupKey) + "。留空不更换。";
    } else {
      setupKeyHint.textContent = "密钥只保存在这台浏览器。";
    }
    setButtonLabel(setupSaveBtn, isConfigured() ? "保存" : "保存并开始使用");
    setSetupStatus("");
  }

  function openSettings() {
    state.view = "setup";
    loadSetupFields();
    renderShell();
  }

  function closeSetup() {
    if (!isConfigured()) return;
    state.view = "app";
    render();
  }

  function setupConfigFromForm() {
    var base = FormTool.parseBaseUrl(setupBaseUrl.value);
    var model = setupModel.value.trim();
    var typedKey = setupApiKey.value.trim();
    var apiKey = typedKey || state.setupKey;
    if (!model) throw new Error("请填写模型名称。");
    if (!apiKey) throw new Error("请填写 API 密钥。");
    return { apiBaseUrl: base, model: model, apiKey: apiKey };
  }

  function saveSetup() {
    var config;
    try {
      config = setupConfigFromForm();
    } catch (err) {
      setSetupStatus(err.message, "error");
      return;
    }
    setupSaveBtn.disabled = true;
    FormTool.saveConfig(config).then(function () {
      state.config = config;
      state.setupKey = config.apiKey;
      setupApiKey.value = "";
      setupKeyHint.textContent = FormTool.keyHint(state.setupKey) + "。留空不更换。";
      setSetupStatus("已保存。", "ok");
      state.view = "app";
      return refreshPermission();
    }).catch(function (err) {
      setSetupStatus((err && err.message) || "没有保存。", "error");
    }).finally(function () {
      setupSaveBtn.disabled = false;
    });
  }

  function testSetup() {
    var config;
    try {
      config = setupConfigFromForm();
    } catch (err) {
      setSetupStatus(err.message, "error");
      return;
    }
    setupTestBtn.disabled = true;
    setSetupStatus("正在测试…");
    FormTool.testConnection(config).then(function (message) {
      setSetupStatus(message, "ok");
    }).catch(function (err) {
      setSetupStatus((err && err.message) || "连接失败。", "error");
    }).finally(function () {
      setupTestBtn.disabled = false;
    });
  }

  function renderShell() {
    var configured = isConfigured();
    if (!configured) state.view = "setup";
    var setup = state.view === "setup" || !configured;
    paneSetup.hidden = !setup;
    appBar.hidden = setup;
    if (setup) {
      paneForm.hidden = true;
      paneTemplates.hidden = true;
      paneChat.hidden = true;
      setupBackBtn.hidden = !configured;
      setButtonLabel(setupSaveBtn, configured ? "保存" : "保存并开始使用");
    } else {
      var isForm = state.tab === "form";
      var isTemplates = state.tab === "templates";
      var isChat = state.tab === "chat";
      paneForm.hidden = !isForm;
      paneTemplates.hidden = !isTemplates;
      paneChat.hidden = !isChat;
    }
  }

  function setBusy(busy, mode) {
    state.busy = busy;
    state.busyMode = busy ? (mode || "") : "";
    progress.classList.toggle("on", busy);
    progress.setAttribute("aria-hidden", busy ? "false" : "true");
    captureFormBtn.disabled = busy;
    setButtonLabel(captureFormBtn, busy && state.busyMode === "form" ? "正在抓取…" : "抓取当前表单");
    if (exportPackBtn) {
      exportPackBtn.disabled = busy;
      setButtonLabel(exportPackBtn, busy && state.busyMode === "export" ? "正在导出…" : "导出前端");
    }
    setButtonLabel(saveTemplateBtn, busy && state.busyMode === "template-save" ? "正在保存…" : "保存为模版");
    if (saveTemplateBtn) saveTemplateBtn.disabled = busy;
    if (refreshTemplatesBtn) refreshTemplatesBtn.disabled = busy;
    sendBtn.disabled = busy || !input.value.trim();
    input.disabled = busy;
  }

  function persist() {
    chrome.storage.session.set({
      panelState: {
        tab: state.tab,
        extraction: state.extraction,
        writeup: state.writeup,
        formNotice: state.formNotice,
        turns: state.turns,
        pageSnapshot: state.pageSnapshot,
        chatNotice: state.chatNotice
      }
    }).catch(function () {});
  }

  function normalizeTab(name) {
    if (name === "chat") return "chat";
    if (name === "templates") return "templates";
    return "form";
  }

  function switchTab(name) {
    state.tab = normalizeTab(name);
    var isForm = state.tab === "form";
    var isTemplates = state.tab === "templates";
    var isChat = state.tab === "chat";
    tabForm.classList.toggle("active", isForm);
    tabTemplates.classList.toggle("active", isTemplates);
    tabChat.classList.toggle("active", isChat);
    tabForm.setAttribute("aria-selected", isForm ? "true" : "false");
    tabTemplates.setAttribute("aria-selected", isTemplates ? "true" : "false");
    tabChat.setAttribute("aria-selected", isChat ? "true" : "false");
    if (state.view === "app" && isConfigured()) {
      paneForm.hidden = !isForm;
      paneTemplates.hidden = !isTemplates;
      paneChat.hidden = !isChat;
      if (isTemplates) refreshTemplatePanel();
    }
    persist();
  }

  function remarkFor(index) {
    if (!state.writeup || !state.writeup.rules) return "";
    return state.writeup.rules[index] || "";
  }

  function fillFor(index) {
    if (!state.writeup || !state.writeup.fills) return null;
    return state.writeup.fills[index] || null;
  }

  function buildResultCard() {
    var counts = countFields(state.extraction);
    var card = el("div", "result-view");
    var head = el("div", "result-head");
    var titles = el("div", "");
    var page = (state.extraction && state.extraction.page) || {};
    titles.appendChild(el("h2", "doc-title", page.title || "当前页面"));
    var metaBits = [];
    var host = pageHost(page.url || state.extraction.tabUrl || "");
    if (host) metaBits.push(host);
    if (counts.total) {
      metaBits.push(counts.visible + " 个可见字段" + (counts.hidden ? " · " + counts.hidden + " 个隐藏" : ""));
    } else {
      metaBits.push("没有找到表单控件");
    }
    titles.appendChild(el("p", "doc-meta", metaBits.join("  ·  ")));
    head.appendChild(titles);
    card.appendChild(head);
    // 单独占满一行，避免和「下载 Markdown / 清空历史」挤在 nowrap 行里被侧栏裁掉。
    card.appendChild(opButton("op-btn export-pack-btn", "download", "导出前端", "export-pack"));
    var headActions = el("div", "action-row result-actions");
    if (counts.total) {
      headActions.appendChild(opButton("op-btn", "download", "下载 Markdown", "download"));
    }
    headActions.appendChild(opButton("op-btn", "clear", "清空历史", "clear-history"));
    card.appendChild(headActions);

    if (!counts.total) {
      card.appendChild(el("p", "doc-summary", "没有找到表单控件。"));
      return card;
    }

    function appendAiCell(tr, text, isAi, className) {
      var td = el("td", className || "");
      var value = String(text || "").trim();
      if (!value) {
        td.textContent = "—";
        tr.appendChild(td);
        return;
      }
      if (isAi) {
        td.classList.add("ai-fill");
        var span = el("span", "ai-fill-text", value);
        var badge = el("span", "ai-fill-badge", "AI补全");
        td.appendChild(span);
        td.appendChild(badge);
      } else {
        td.textContent = value;
      }
      tr.appendChild(td);
    }

    FormTable.sections(state.extraction, state.writeup).forEach(function (section) {
      card.appendChild(el("h3", "kicker", section.title));
      var scroller = el("div", "table-scroll");
      var table = el("table", "rule-table");
      var thead = el("thead");
      var headRow = el("tr");
      FormTable.HEADERS.forEach(function (header) {
        headRow.appendChild(el("th", header === "AI理解" ? "col-note" : "", header));
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      var tbody = el("tbody");
      section.rows.forEach(function (row) {
        var tr = el("tr");
        var marks = row.marks || {};
        appendAiCell(tr, row.name, !!marks.name, "");
        appendAiCell(tr, row.id, false, "");
        appendAiCell(tr, row.type, false, "");
        appendAiCell(tr, row.required, false, "col-required" + (row.required === "是" ? " is-yes" : ""));
        appendAiCell(tr, row.defaultValue, false, "");
        appendAiCell(tr, row.valueSource, !!marks.valueSource, row.valueSource ? "col-source" : "");
        appendAiCell(tr, row.exampleFormat, !!marks.exampleFormat, "");
        appendAiCell(tr, row.description, !!marks.description, "");
        var noteText = FormTable.noteText(row.note || remarkFor(row.index));
        appendAiCell(tr, noteText, !!noteText, "col-note");
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      scroller.appendChild(table);
      card.appendChild(scroller);
    });

    return card;
  }

  function clearFormHistory() {
    if (state.busy) return;
    state.extraction = null;
    state.writeup = null;
    state.formNotice = null;
    renderFormPane();
    persist();
  }

  function renderFormPane() {
    var hasResult = !!state.extraction;
    formIntro.hidden = hasResult;
    formResult.hidden = !hasResult;
    formResult.replaceChildren();
    if (hasResult) formResult.appendChild(buildResultCard());

    formNotice.hidden = !state.formNotice;
    formNotice.replaceChildren();
    if (state.formNotice) {
      var box = el("div", "msg " + (state.formNotice.tone === "error" ? "error" : "system"));
      var bubble = el("div", "bubble");
      var body = el("div", "bubble-body");
      body.appendChild(el("p", "", state.formNotice.text));
      bubble.appendChild(body);
      box.appendChild(bubble);
      formNotice.appendChild(box);
    }

    if (state.busy) {
      document.querySelectorAll("#exportPackBtn, [data-action='export-pack']").forEach(function (btn) {
        btn.disabled = true;
        if (state.busyMode === "export") setButtonLabel(btn, "正在导出…");
      });
    }
    if (state.permission === "missing") {
      formHint.hidden = false;
      formHint.className = "pane-hint";
      formHint.textContent = "还不能访问模型接口，请检查模型配置。";
    } else {
      formHint.hidden = true;
    }
  }

  function appendTextBubble(role, text, extraClass) {
    var msg = el("div", "msg " + role + (extraClass ? " " + extraClass : ""));
    msg.appendChild(el("div", "msg-meta", role === "user" ? "你" : "表单梳理"));
    var bubble = el("div", "bubble");
    var body = el("div", "bubble-body");
    if (role === "assistant" || role === "system") FormMarkdown.renderInto(body, text);
    else body.textContent = text;
    bubble.appendChild(body);
    msg.appendChild(bubble);
    thread.appendChild(msg);
  }

  function appendChatWelcome() {
    var msg = el("div", "msg assistant");
    msg.appendChild(el("div", "msg-meta", "表单梳理"));
    var bubble = el("div", "bubble");
    var body = el("div", "bubble-body");
    body.appendChild(el("p", "", "你好。直接告诉我要抓当前页的什么——标题、正文、列表、按钮、链接文案都可以。"));
    body.appendChild(el("p", "", "配好模型后，我会调用「读取当前页」工具去读标签页，再按你的要求整理。不要编造页面上没有的内容。"));
    if (!isConfigured()) {
      body.appendChild(el("p", "", "需要先配置模型才能对话。请填写接口地址、模型名和密钥。"));
      var row = el("div", "action-row");
      var settings = opButton("op-btn primary", "clear", "去配置模型", "settings");
      settings.querySelector("svg").innerHTML = '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M4.6 7.2l1.9 1.1M17.5 15.7l1.9 1.1M4.6 16.8l1.9-1.1M17.5 8.3l1.9-1.1"/>';
      row.appendChild(settings);
      body.appendChild(row);
    } else if (state.permission === "missing") {
      body.appendChild(el("p", "", "还不能访问模型接口，请检查模型配置。"));
    }
    bubble.appendChild(body);
    msg.appendChild(bubble);
    thread.appendChild(msg);
  }

  function visibleTurns() {
    return state.turns.filter(function (turn) {
      return !turn.hidden && (turn.role === "user" || turn.role === "assistant" || turn.role === "system");
    });
  }

  function isChatEmpty() {
    return visibleTurns().length === 0 && !state.chatNotice;
  }

  function renderChatPane() {
    thread.replaceChildren();
    if (isChatEmpty()) {
      appendChatWelcome();
    } else {
      if (state.chatNotice) {
        appendTextBubble("system", state.chatNotice.text, state.chatNotice.tone === "error" ? "error" : "system");
      }
      visibleTurns().forEach(function (turn) {
        var isToolNote = turn.kind === "page-read" || turn.kind === "form-read";
        var role = turn.role === "user" ? "user" : (isToolNote ? "system" : "assistant");
        appendTextBubble(role, turn.display || turn.content, isToolNote ? "system" : "");
      });
    }
    clearBtn.hidden = isChatEmpty();
    sendBtn.disabled = state.busy || !input.value.trim();
  }

  function render() {
    renderShell();
    if (!paneForm.hidden) renderFormPane();
    if (!paneTemplates.hidden) renderTemplatePane();
    if (!paneChat.hidden) renderChatPane();
  }

  function scrollFormTop() {
    requestAnimationFrame(function () {
      formScroll.scrollTop = 0;
    });
  }

  function scrollChatBottom() {
    requestAnimationFrame(function () {
      threadScroll.scrollTop = threadScroll.scrollHeight;
    });
  }

  function fieldCatalog() {
    return FormTable.rows(state.extraction).map(function (row) {
      var kind = String((row.field && (row.field.kind || row.field.type)) || row.type || "").toLowerCase();
      var bits = [row.name, row.type];
      if (row.required === "是") bits.push("必填");
      if (row.valueSource) bits.push("值来源=" + row.valueSource);
      else bits.push("值来源=空(可补)");
      if (!row.name || row.name === "（无标签）") bits.push("名称=空(可补)");
      var line = (row.index + 1) + ". " + bits.join(" · ");
      if (row.description) line += "；已有说明：" + row.description;
      else line += "；说明=空(可补)";
      if (row.exampleFormat) line += "；示例/格式：" + row.exampleFormat;
      else line += "；示例/格式=空(可补)";
      if (row.defaultValue && kind !== "password") line += "；默认值：" + row.defaultValue;
      if (kind === "password") line += "；密码字段(不要输出密码)";
      return line;
    }).join("\n");
  }

  function applyModelText(text) {
    var parsed = FormWriteup.parse(text);
    var total = FormTable.rows(state.extraction).length;
    var prevRules = (state.writeup && state.writeup.rules) || {};
    var prevFills = (state.writeup && state.writeup.fills) || {};
    if (!parsed.matched) {
      state.writeup = {
        summary: parsed.summary || (state.writeup && state.writeup.summary) || "",
        rules: prevRules,
        fills: prevFills,
        matched: 0
      };
      return;
    }
    var full = parsed.matched >= Math.max(1, total - 1);
    var rules = full ? {} : Object.assign({}, prevRules);
    var fills = full ? {} : Object.assign({}, prevFills);
    Object.keys(parsed.rules || {}).forEach(function (key) {
      rules[key] = parsed.rules[key];
    });
    Object.keys(parsed.fills || {}).forEach(function (key) {
      fills[key] = Object.assign({}, fills[key] || {}, parsed.fills[key]);
      if (fills[key].note) rules[key] = fills[key].note;
    });
    state.writeup = {
      summary: parsed.summary || (!full && state.writeup && state.writeup.summary) || "",
      rules: rules,
      fills: fills,
      matched: parsed.matched,
      format: parsed.format || ""
    };
  }

  function ensureModelAccess() {
    if (!FormTool.isConfigured(state.config)) {
      var missing = new Error("还没有配置模型。");
      missing.code = "no-config";
      throw missing;
    }
    if (!state.config.apiBaseUrl) return Promise.resolve();
    return FormTool.hasOriginPermission(state.config.apiBaseUrl).then(function (granted) {
      state.permission = granted ? "granted" : "missing";
      if (!granted) {
        var denied = new Error("扩展还不能访问这个模型地址。");
        denied.code = "no-permission";
        throw denied;
      }
    }).catch(function (err) {
      if (err && err.code) throw err;
      return undefined;
    });
  }

  function injectAndRun(tabId, runner) {
    return chrome.scripting.executeScript({
      target: { tabId: tabId, allFrames: false },
      files: ["content/extract.js", "content/readPage.js", "content/values.js"]
    }).then(function () {
      return chrome.scripting.executeScript({
        target: { tabId: tabId, allFrames: false },
        func: runner
      });
    });
  }

  function assertReadableTab(tab) {
    state.activeTabUrl = (tab && tab.url) || "";
    if (!tab || tab.id == null) {
      var missing = new Error("找不到当前标签页。");
      missing.tabUrl = state.activeTabUrl;
      throw missing;
    }
    if (/^(chrome|chrome-extension|edge|about|devtools|view-source|chrome-untrusted|file):/i.test(tab.url || "")) {
      var blocked = new Error("restricted");
      blocked.tabUrl = tab.url;
      throw blocked;
    }
    return tab;
  }

  function readForms() {
    return getActiveTab().then(assertReadableTab).then(function (tab) {
      return injectAndRun(tab.id, function () {
        return extractFormFields();
      }).then(function (results) {
        var extraction = results && results[0] && results[0].result;
        if (!extraction || extraction.ok === false) {
          var failed = new Error((extraction && extraction.error) || "没有读到页面。");
          failed.tabUrl = tab.url;
          throw failed;
        }
        extraction.tabUrl = pageKey(tab.url || extraction.page.url);
        return extraction;
      }).catch(function (err) {
        if (err && err.tabUrl) throw err;
        var wrapped = err instanceof Error ? err : new Error(String(err || "没有读到页面。"));
        wrapped.tabUrl = tab.url;
        throw wrapped;
      });
    });
  }

  function readPageSnapshot() {
    return getActiveTab().then(assertReadableTab).then(function (tab) {
      return injectAndRun(tab.id, function () {
        return extractPageSnapshot();
      }).then(function (results) {
        var snapshot = results && results[0] && results[0].result;
        if (!snapshot || snapshot.ok === false) {
          var failed = new Error((snapshot && snapshot.error) || "没有读到页面。");
          failed.tabUrl = tab.url;
          throw failed;
        }
        snapshot.tabUrl = pageKey(tab.url || (snapshot.page && snapshot.page.url));
        return snapshot;
      }).catch(function (err) {
        if (err && err.tabUrl) throw err;
        var wrapped = err instanceof Error ? err : new Error(String(err || "没有读到页面。"));
        wrapped.tabUrl = tab.url;
        throw wrapped;
      });
    });
  }

  function snapshotSummary(snapshot) {
    if (!snapshot) return "已读取当前页。";
    var page = snapshot.page || {};
    var bits = ["已读取当前页"];
    if (page.title) bits[0] = "已读取当前页《" + page.title + "》";
    var extras = [];
    if ((snapshot.headings || []).length) extras.push(snapshot.headings.length + " 个标题");
    if ((snapshot.buttons || []).length) extras.push(snapshot.buttons.length + " 个按钮");
    if ((snapshot.links || []).length) extras.push(snapshot.links.length + " 个链接");
    if (extras.length) bits.push(extras.join(" · "));
    if (snapshot.truncated) bits.push("内容已截断");
    return bits.join("。") + "。";
  }

  function toolResultPayload(snapshot) {
    var payload = compact(snapshot) || {};
    var json = JSON.stringify(payload);
    if (json.length > 18000) json = json.slice(0, 18000) + "…（快照过长，已截断）";
    return json;
  }

  function formToolPayload(extraction) {
    var payload = compact(extraction) || {};
    var json = JSON.stringify(payload);
    if (json.length > 80000) json = json.slice(0, 80000) + "…（抽取结果过长，已截断）";
    return json;
  }

  function formCaptureSummary(extraction) {
    var counts = countFields(extraction);
    var page = (extraction && extraction.page) || {};
    var title = page.title ? "《" + page.title + "》" : "";
    if (!counts.total) return "已抓取当前表单" + title + "。没有找到表单控件。";
    return "已抓取当前表单" + title + "。" + counts.visible + " 个可见字段" +
      (counts.hidden ? " · " + counts.hidden + " 个隐藏" : "") +
      "（与「抓取当前表单」同一工具）。";
  }

  function applySharedExtraction(extraction) {
    state.extraction = extraction;
    state.writeup = null;
    renderFormPane();
    persist();
  }

  function fillFormNotes(options) {
    if (!FormTool.isConfigured(state.config) || !state.extraction || !countFields(state.extraction).total) {
      return Promise.resolve();
    }
    var background = !!(options && options.background);
    return ensureModelAccess().then(function () {
      var system = FORM_SYSTEM_PROMPT;
      var payload = stripSecretsForModel(state.extraction) || {};
      var json = JSON.stringify(payload);
      if (json.length > 80000) json = json.slice(0, 80000) + "…（抽取结果过长，已截断）";
      system += "\n\n字段顺序（i 必须对上这个序号；已标明「可补」的列才允许补）：\n" + fieldCatalog();
      system += "\n\n以下 JSON 是页面抽取结果（已去掉密码等敏感值），是唯一事实来源：\n" + json;
      var messages = [
        { role: "system", content: system },
        { role: "user", content: "请按 JSON 格式补全缺口：仅填空的名称/值来源/示例格式/字段说明，以及有用的 note（AI理解）。有页面值的列留空字符串。不要编造必填或默认值，不要输出密码。" }
      ];
      var controller = new AbortController();
      // 对话过程中后台补 AI理解时，不要覆盖聊天用的 abort。
      if (!background) state.abort = controller;
      return FormTool.complete(state.config, messages, controller.signal).then(function (result) {
        applyModelText(result.text || "");
      });
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      if (err && (err.code === "no-config" || err.code === "no-permission")) return;
      state.formNotice = {
        tone: "",
        text: "AI 补全没写上：" + ((err && err.message) || "模型请求失败。")
      };
    });
  }

  function captureForm() {
    if (state.busy) return;
    if (!isConfigured()) {
      openSettings();
      return;
    }
    if (state.extraction) return;
    setBusy(true, "form");
    state.formNotice = null;
    readForms().then(function (extraction) {
      state.extraction = extraction;
      state.writeup = null;
      renderFormPane();
      persist();
      scrollFormTop();
      var counts = countFields(extraction);
      if (!counts.total) return;
      return fillFormNotes();
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      state.formNotice = {
        tone: "error",
        text: friendlyTabError(err)
      };
    }).finally(function () {
      state.abort = null;
      setBusy(false);
      renderFormPane();
      persist();
    });
  }

  function buildChatMessages(extraSystem) {
    var system = CHAT_SYSTEM_PROMPT;
    if (extraSystem) system += "\n\n" + extraSystem;
    if (state.extraction) {
      var counts = countFields(state.extraction);
      system += "\n\n侧栏已有一次表单抓取（" + counts.total +
        " 个字段，与「抓取当前表单」同一工具）。若用户问字段细节，调用 extract_current_form；不要用 read_current_page 代替。";
    }
    if (state.pageSnapshot) {
      system += "\n\n最近一次页面快照（可能已过期，必要时再调用 read_current_page）：\n" + toolResultPayload(state.pageSnapshot);
    }
    var messages = [{ role: "system", content: system }];
    state.turns.forEach(function (turn) {
      if (turn.role === "user" || turn.role === "assistant") {
        if (turn.kind === "page-read" || turn.kind === "form-read") return;
        messages.push({ role: turn.role, content: turn.content });
      }
    });
    return messages;
  }

  function runTool(name) {
    if (name === "extract_current_form") {
      return readForms().then(function (extraction) {
        applySharedExtraction(extraction);
        state.turns.push({
          role: "assistant",
          kind: "form-read",
          content: formCaptureSummary(extraction),
          display: formCaptureSummary(extraction)
        });
        renderChatPane();
        scrollChatBottom();
        persist();
        // AI理解后台写，不挡住对话工具返回
        if (countFields(extraction).total) {
          fillFormNotes({ background: true }).finally(function () {
            renderFormPane();
            persist();
          });
        }
        return formToolPayload(extraction);
      }).catch(function (err) {
        return JSON.stringify({
          ok: false,
          error: friendlyTabError(err)
        });
      });
    }
    if (name === "read_current_page") {
      return readPageSnapshot().then(function (snapshot) {
        state.pageSnapshot = snapshot;
        state.turns.push({
          role: "assistant",
          kind: "page-read",
          content: snapshotSummary(snapshot),
          display: snapshotSummary(snapshot)
        });
        renderChatPane();
        scrollChatBottom();
        persist();
        return toolResultPayload(snapshot);
      }).catch(function (err) {
        return JSON.stringify({
          ok: false,
          error: friendlyTabError(err)
        });
      });
    }
    return Promise.resolve(JSON.stringify({ ok: false, error: "未知工具：" + name }));
  }

  function askChatWithTools(userText) {
    state.abort = new AbortController();
    var messages = buildChatMessages();
    messages.push({ role: "user", content: userText });
    var rounds = 0;

    function step(useTools) {
      rounds += 1;
      if (rounds > 4) {
        state.turns.push({
          role: "assistant",
          content: "这一轮工具调用次数过多，先停在这里。你可以换个问法再试。",
          display: "这一轮工具调用次数过多，先停在这里。你可以换个问法再试。"
        });
        return;
      }
      var options = useTools ? { tools: PAGE_TOOLS, tool_choice: "auto" } : {};
      return FormTool.complete(state.config, messages, state.abort.signal, options).then(function (result) {
        if (result.kind === "tool_calls") {
          messages.push(result.message || {
            role: "assistant",
            content: result.text || null,
            tool_calls: result.toolCalls.map(function (call) {
              return {
                id: call.id,
                type: "function",
                function: { name: call.name, arguments: call.arguments || "{}" }
              };
            })
          });
          var chain = Promise.resolve();
          result.toolCalls.forEach(function (call) {
            chain = chain.then(function () {
              return runTool(call.name).then(function (content) {
                messages.push({
                  role: "tool",
                  tool_call_id: call.id,
                  content: content
                });
              });
            });
          });
          return chain.then(function () { return step(true); });
        }
        state.turns.push({
          role: "assistant",
          content: result.text,
          display: result.text
        });
      });
    }

    return step(true).catch(function (err) {
      if (err && err.code === "tools-unsupported") {
        return fallbackWithoutTools(userText);
      }
      throw err;
    });
  }

  function fallbackWithoutTools(userText) {
    var wantForm = FORM_ASK_RE.test(userText);
    var wantPage = PAGE_ASK_RE.test(userText) || !state.pageSnapshot;
    var prep = Promise.resolve(null);
    if (wantForm) {
      prep = readForms().then(function (extraction) {
        applySharedExtraction(extraction);
        state.turns.push({
          role: "assistant",
          kind: "form-read",
          content: formCaptureSummary(extraction),
          display: formCaptureSummary(extraction) + "（当前接口不支持工具调用，已自动抓取表单）"
        });
        renderChatPane();
        scrollChatBottom();
        persist();
        if (countFields(extraction).total) {
          fillFormNotes({ background: true }).finally(function () {
            renderFormPane();
            persist();
          });
        }
        return extraction;
      }).catch(function (err) {
        if (!wantForm) return null;
        throw err;
      });
    } else if (wantPage) {
      prep = readPageSnapshot().then(function (snapshot) {
        state.pageSnapshot = snapshot;
        state.turns.push({
          role: "assistant",
          kind: "page-read",
          content: snapshotSummary(snapshot),
          display: snapshotSummary(snapshot) + "（当前接口不支持工具调用，已自动附上快照）"
        });
        renderChatPane();
        scrollChatBottom();
        return snapshot;
      }).catch(function (err) {
        if (!PAGE_ASK_RE.test(userText)) return null;
        throw err;
      });
    }
    return prep.then(function () {
      var extra = "当前接口没有启用工具调用。若已附上表单抓取或页面快照，只根据这些数据回答；没有数据且问题与当前页有关时，说明无法读取。不要编造页面内容。";
      if (state.extraction && wantForm) {
        extra += "\n\n本次表单抓取 JSON（与「抓取当前表单」同一工具）：\n" + formToolPayload(state.extraction);
      }
      var messages = buildChatMessages(extra);
      messages.push({ role: "user", content: userText });
      return FormTool.complete(state.config, messages, state.abort.signal).then(function (result) {
        state.turns.push({
          role: "assistant",
          content: result.text,
          display: result.text
        });
      });
    });
  }

  function sendText(text) {
    var content = text.trim();
    if (!content || state.busy) return;
    input.value = "";
    resizeInput();
    state.chatNotice = null;

    if (!isConfigured()) {
      openSettings();
      return;
    }

    setBusy(true, "chat");
    state.turns.push({ role: "user", content: content });
    renderChatPane();
    scrollChatBottom();

    ensureModelAccess().then(function () {
      return askChatWithTools(content);
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      state.chatNotice = {
        tone: err && err.code === "no-permission" ? "" : "error",
        text: (err && err.message) || friendlyTabError(err)
      };
    }).finally(function () {
      state.abort = null;
      setBusy(false);
      renderChatPane();
      persist();
      scrollChatBottom();
    });
  }

  function runInPage(tabId, files, func, args) {
    var target = { tabId: tabId, allFrames: false };
    var ready = files && files.length
      ? chrome.scripting.executeScript({ target: target, files: files })
      : Promise.resolve();
    return ready.then(function () {
      return chrome.scripting.executeScript({
        target: target,
        func: func,
        args: args || []
      });
    }).then(function (results) {
      return results && results[0] ? results[0].result : null;
    });
  }

  function scrollPageTo(pos) {
    var prev = { x: window.scrollX || 0, y: window.scrollY || 0 };
    window.scrollTo((pos && pos.x) || 0, (pos && pos.y) || 0);
    return prev;
  }

  function waitMs(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function loadDataUrl(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("长图有一段没有读出来")); };
      img.src = url;
    });
  }

  /**
   * 按 planFormShots 的切片，把多次视口截图裁成一张表单长图。
   * 横向只保留视口里看得到的表单宽度。
   */
  function stitchFormShots(images, shots, viewport) {
    var crops = [];
    images.forEach(function (img, index) {
      var shot = shots[index];
      if (!shot || !viewport.width || !viewport.height) return;
      var scaleX = img.width / viewport.width;
      var scaleY = img.height / viewport.height;
      var sx = Math.max(0, Math.round((shot.sliceLeft - shot.scrollX) * scaleX));
      var sy = Math.max(0, Math.round((shot.sliceTop - shot.scrollY) * scaleY));
      var sw = Math.max(1, Math.round((shot.sliceRight - shot.sliceLeft) * scaleX));
      var sh = Math.max(1, Math.round((shot.sliceBottom - shot.sliceTop) * scaleY));
      if (sx >= img.width || sy >= img.height) return;
      if (sx + sw > img.width) sw = img.width - sx;
      if (sy + sh > img.height) sh = img.height - sy;
      if (sw < 1 || sh < 1) return;
      crops.push({ img: img, sx: sx, sy: sy, sw: sw, sh: sh });
    });
    if (!crops.length) throw new Error("没有截到表单区域");
    var width = crops.reduce(function (max, item) { return Math.max(max, item.sw); }, 1);
    var height = crops.reduce(function (sum, item) { return sum + item.sh; }, 0);
    var scale = height > 16000 ? 16000 / height : 1;
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    var ctx = canvas.getContext("2d");
    var y = 0;
    crops.forEach(function (item) {
      var dh = Math.round(item.sh * scale);
      ctx.drawImage(item.img, item.sx, item.sy, item.sw, item.sh, 0, y, Math.round(item.sw * scale), dh);
      y += dh;
    });
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) {
          reject(new Error("没有生成长图"));
          return;
        }
        blob.arrayBuffer().then(function (buf) {
          resolve({ bytes: new Uint8Array(buf), scaled: scale < 1 });
        }, reject);
      }, "image/png");
    });
  }

  function exportErrorText(err) {
    if (err && err.code === "no-form" && err.message) return err.message;
    var text = friendlyTabError(err);
    var raw = (err && err.message) || "";
    if (!text) text = raw || "导出没有完成。";
    if (raw && text.indexOf(raw) === -1 && raw !== "restricted") text = text + "（" + raw + "）";
    return text;
  }

  function anchorDownload(url, filename) {
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /**
   * 「下载 Markdown」在点击当下用 a[download]，所以能下到。
   * 导出要等采集和截图，保存已经离开那次点击，所以先用 downloads 写入下载目录，
   * 失败再换英文文件名，最后退回和 Markdown 相同的链接下载。
   */
  function downloadBlob(blob, filename, asciiName) {
    var url = URL.createObjectURL(blob);
    var revoked = false;
    function revokeLater() {
      if (revoked) return;
      revoked = true;
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }
    function byApi(name) {
      return new Promise(function (resolve, reject) {
        if (!chrome.downloads || !chrome.downloads.download) {
          reject(new Error("当前浏览器没有下载接口"));
          return;
        }
        try {
          chrome.downloads.download({
            url: url,
            filename: name,
            saveAs: false,
            conflictAction: "uniquify"
          }, function (id) {
            var failure = chrome.runtime && chrome.runtime.lastError;
            if (failure || id == null) reject(new Error((failure && failure.message) || "下载没有开始"));
            else resolve(name);
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err || "下载没有开始")));
        }
      });
    }
    var primary = filename || asciiName;
    var fallback = asciiName && asciiName !== primary ? asciiName : primary;
    if (chrome.downloads && chrome.downloads.download) {
      return byApi(primary).catch(function () {
        if (fallback === primary) throw new Error("下载没有开始");
        return byApi(fallback);
      }).then(function (saved) {
        revokeLater();
        return { name: saved, via: "downloads" };
      }).catch(function (err) {
        // 「下载 Markdown」用的就是这次点击里的 a[download]，导出发生在采集之后，再试一次同样的链接。
        try {
          anchorDownload(url, fallback);
          revokeLater();
          return { name: fallback, via: "anchor", apiError: (err && err.message) || "" };
        } catch (anchorErr) {
          revokeLater();
          var wrapped = anchorErr instanceof Error ? anchorErr : new Error("下载没有开始");
          wrapped.apiError = (err && err.message) || "";
          throw wrapped;
        }
      });
    }
    try {
      anchorDownload(url, fallback);
      revokeLater();
      return Promise.resolve({ name: fallback, via: "anchor" });
    } catch (err) {
      revokeLater();
      return Promise.reject(err instanceof Error ? err : new Error("下载没有开始"));
    }
  }

  function deliverExportZip(pack, fileOptions, notice) {
    var files;
    var zip;
    try {
      files = buildExportFiles(pack, fileOptions);
      zip = buildStoredZip(files);
    } catch (err) {
      state.formNotice = {
        tone: "error",
        text: "打包失败：" + ((err && err.message) || "未知错误") + "。未导出。"
      };
      return Promise.resolve();
    }
    var when = new Date();
    var preferred = debugPackFileName(pack.page, when);
    var ascii = debugPackAsciiName(when);
    var hasImage = files.some(function (file) { return file.name === "form-long.png"; });
    return downloadBlob(new Blob([zip], { type: "application/zip" }), preferred, ascii).then(function (saved) {
      var lead = saved.via === "downloads" ? "已开始下载「" + saved.name + "」。" : "已触发下载「" + saved.name + "」。若没看到文件，看一下浏览器是否拦截了下载。";
      var text = lead + "包里有 form.html" + (hasImage ? " 和 form-long.png。" : "。长图没有放进包里。");
      if (notice) text = notice + text;
      state.formNotice = { tone: notice ? "error" : "", text: text };
    }, function (err) {
      var why = (err && (err.apiError || err.message)) || "下载没有开始";
      var text = "压缩包没有保存下来：" + why + "。";
      if (notice) text = notice + text;
      state.formNotice = { tone: "error", text: text };
    });
  }

  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error(message));
      }, ms);
      promise.then(function (value) {
        clearTimeout(timer);
        resolve(value);
      }, function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  /**
   * 导出时补抓源码和资源：只发 GET，不改页面、不提交表单。
   * 拿不到就跳过，不挡住 HTML/长图的导出。
   */
  var MIRROR_MAX_FILES = 400;
  var MIRROR_MAX_BYTES = 40 * 1024 * 1024;

  function fetchWithTimeout(url, timeoutMs) {
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs || 15000) : null;
    var options = { credentials: "include" };
    if (controller) options.signal = controller.signal;
    return fetch(url, options).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function runJobs(jobs, limit) {
    var index = 0;
    function next() {
      if (index >= jobs.length) return Promise.resolve();
      var job = jobs[index];
      index += 1;
      return Promise.resolve().then(job).then(next, next);
    }
    var runners = [];
    var width = Math.min(limit || 4, jobs.length);
    for (var i = 0; i < width; i += 1) runners.push(next());
    return Promise.all(runners);
  }

  function padIndex(n) {
    return n < 10 ? "00" + n : (n < 100 ? "0" + n : String(n));
  }

  function apiFileSlug(url) {
    var path = "";
    try { path = new URL(url).pathname; } catch (err) { path = ""; }
    var base = String(path || "").split("/").filter(Boolean).pop() || "response";
    base = base.replace(/[^A-Za-z0-9._-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    if (base.length > 40) base = base.slice(0, 40);
    return base || "response";
  }

  function collectMirrorFiles(sources, page, rawByUrl, apiList) {
    var docs = (sources && sources.docs) || [];
    var raw = rawByUrl || {};
    var files = [];
    var manifest = {
      version: chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "",
      generatedAt: new Date().toISOString(),
      page: page || null,
      documents: [],
      assets: [],
      failed: [],
      limits: { maxFiles: MIRROR_MAX_FILES, maxBytes: MIRROR_MAX_BYTES }
    };
    var notes = [];
    var seen = {};
    var pending = [];
    var running = 0;
    var bytes = 0;
    var capped = false;

    docs.forEach(function (doc, index) {
      var entry = {
        index: index + 1,
        path: doc.path || [],
        url: doc.url || "",
        frame: doc.frame || "",
        title: doc.title || "",
        source: "",
        rendered: ""
      };
      if (doc.html) {
        entry.rendered = "rendered/" + (index + 1) + ".html";
        files.push({ name: entry.rendered, data: doc.html });
        bytes += doc.html.length;
      }
      (doc.assets || []).forEach(function (url) {
        if (url && !seen[url]) pending.push(url);
      });
      manifest.documents.push(entry);
    });

    var apiIndex = { items: [], failed: [] };
    (apiList || []).forEach(function (item) {
      if (!item || !item.url) return;
      if (item.error || typeof item.text !== "string") {
        apiIndex.failed.push({ url: item.url, status: item.status || 0, error: item.error || "读取失败" });
        return;
      }
      var type = String(item.type || "");
      var isJson = /json/i.test(type) || /^\s*[\[{]/.test(String(item.text).slice(0, 200));
      var name = "api/" + padIndex(apiIndex.items.length + 1) + "-" + apiFileSlug(item.url) + (isJson ? ".json" : ".txt");
      files.push({ name: name, data: item.text });
      bytes += item.text.length;
      apiIndex.items.push({
        url: item.url,
        status: item.status || 0,
        type: type,
        file: name,
        bytes: item.text.length
      });
    });

    function fetchOne(url) {
      return fetchWithTimeout(url, 15000).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        var type = res.headers.get("content-type") || "";
        return res.arrayBuffer().then(function (buf) {
          return { bytes: new Uint8Array(buf), type: type };
        });
      });
    }

    function drain() {
      return new Promise(function (resolve) {
        function pump() {
          if (!pending.length && running === 0) {
            resolve();
            return;
          }
          while (running < 6 && pending.length) {
            var url = pending.shift();
            if (!url || seen[url] === 2) continue;
            if (files.length >= MIRROR_MAX_FILES || bytes >= MIRROR_MAX_BYTES) {
              seen[url] = 2;
              capped = true;
              manifest.failed.push({ url: url, error: "超过打包上限，未抓取" });
              continue;
            }
            seen[url] = 2;
            running += 1;
            (function (assetUrl) {
              fetchOne(assetUrl).then(function (item) {
                var name = exportAssetPath(assetUrl, item.type);
                files.push({ name: name, data: item.bytes });
                bytes += item.bytes.length;
                manifest.assets.push({ url: assetUrl, file: name });
                if (/text\/css/i.test(item.type) || /\.css(\?|#|$)/i.test(assetUrl)) {
                  var text = "";
                  try { text = new TextDecoder("utf-8").decode(item.bytes); } catch (err) { text = ""; }
                  cssAssetUrls(text).forEach(function (raw) {
                    var abs = "";
                    try { abs = new URL(raw, assetUrl).href; } catch (err) { abs = ""; }
                    if (abs && !seen[abs]) pending.push(abs);
                  });
                }
              }, function (err) {
                manifest.failed.push({ url: assetUrl, error: (err && err.message) || "读取失败" });
              }).finally(function () {
                running -= 1;
                pump();
              });
            })(url);
          }
          if (!pending.length && running === 0) resolve();
        }
        pump();
      });
    }

    var docJobs = docs.map(function (doc, index) {
      if (!doc.url) return null;
      return function () {
        if (typeof raw[doc.url] === "string") {
          var name = "source/" + (index + 1) + ".html";
          files.push({ name: name, data: raw[doc.url] });
          bytes += raw[doc.url].length;
          manifest.documents[index].source = name;
          return Promise.resolve();
        }
        return fetchWithTimeout(doc.url, 15000).then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.text();
        }).then(function (text) {
          var name = "source/" + (index + 1) + ".html";
          files.push({ name: name, data: text });
          bytes += text.length;
          manifest.documents[index].source = name;
        }, function (err) {
          manifest.failed.push({ url: doc.url, error: "源码：" + ((err && err.message) || "读取失败") });
        });
      };
    }).filter(Boolean);

    return runJobs(docJobs, 4).then(drain).then(function () {
      if (apiIndex.items.length || apiIndex.failed.length) {
        files.push({ name: "api/index.json", data: JSON.stringify(apiIndex, null, 2) });
      }
      files.push({ name: "manifest.json", data: JSON.stringify(manifest, null, 2) });
      if (manifest.documents.length) {
        notes.push("已打包 " + manifest.documents.length + " 个文档的源码（source/）和渲染后 DOM（rendered/），以及 " +
          manifest.assets.length + " 个资源（assets/）。");
      }
      if (manifest.failed.length) {
        notes.push("有 " + manifest.failed.length + " 个资源没抓到，清单见 manifest.json。");
      }
      if (apiIndex.items.length) {
        notes.push("已保存 " + apiIndex.items.length + " 个接口返回（api/），只重放页面自己发过的 GET，没有做任何提交。");
      }
      if (apiIndex.failed.length) {
        notes.push("有 " + apiIndex.failed.length + " 个接口没能重放（可能需要 POST、跨域或超时），清单见 api/index.json。");
      }
      if (capped) notes.push("已到打包上限，后面的资源没有再抓。");
      notes.push("源码按服务端返回原样保存，没有改写引用路径；本地双击 HTML 不会自动加载这些资源。");
      notes.push("source/ 和 rendered/ 是原始内容，可能含 csrf/token 等隐藏字段值，不要随意外发。");
      return { files: files, notes: notes };
    });
  }

  function collectMirror(tabId, page) {
    var job = runInPage(tabId, [], function () {
      return collectPageSources();
    }).then(function (sources) {
      if (!sources || sources.ok === false) return { files: [], notes: [] };
      // 源码优先用页面自己的 fetch 取：和当前登录态同源，带 cookie 和 referer。
      var rawJob = runInPage(tabId, [], function () {
        return typeof fetchRawDocuments === "function" ? fetchRawDocuments() : [];
      }).catch(function () {
        return [];
      });
      // 接口返回：只重放页面自己发过的 GET，不提交、不改参数。
      var apiJob = runInPage(tabId, [], function () {
        return typeof fetchApiResponses === "function" ? fetchApiResponses() : [];
      }).catch(function () {
        return [];
      });
      return Promise.all([rawJob, apiJob]).then(function (results) {
        var rawByUrl = {};
        ((results && results[0]) || []).forEach(function (item) {
          if (item && item.url && item.html) rawByUrl[item.url] = item.html;
        });
        return collectMirrorFiles(sources, page, rawByUrl, (results && results[1]) || []);
      });
    });
    return withTimeout(job, 90000, "源码抓取超时，已跳过这一部分");
  }

  function exportDebugPack() {
    if (state.busy) return;
    setBusy(true, "export");
    state.formNotice = null;
    renderFormPane();
    var tab = null;
    var pack = null;
    var savedScroll = null;
    var savedFrames = null;
    var mirror = { files: [], notes: [] };
    getActiveTab().then(assertReadableTab).then(function (active) {
      tab = active;
      return runInPage(tab.id, ["content/debugpack.js"], function () {
        return captureDebugDom();
      });
    }).then(function (result) {
      pack = result;
      var gate = classifyCapture(pack);
      if (gate.kind !== "ok") {
        var empty = new Error(gate.message);
        empty.code = gate.kind === "no-form" ? "no-form" : "read";
        throw empty;
      }
      var plan = planFormShots(pack, { maxShots: 8 });
      var frameNotes = (pack.frames || []).map(function (frame, index) {
        var inner = frame.inner || {};
        var scrollable = (inner.scrollHeight || 0) > (inner.clientHeight || 0) + 2;
        return "iframe " + (index + 1) + "（" + (frame.path || []).join("/") + "）：可见 " +
          Math.round(inner.clientHeight || 0) + "px，内容 " + Math.round(inner.scrollHeight || 0) + "px" +
          (scrollable ? "，会滚动" : "，不滚动");
      });
      pack.notes = (pack.notes || []).concat([
        "扩展版本 " + (chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "未知") + "。",
        "长图计划 " + plan.shots.length + " 屏。"
      ]).concat(frameNotes);
      return collectMirror(tab.id, pack.page).catch(function (err) {
        return {
          files: [],
          notes: ["前端源码没有抓到：" + ((err && err.message) || "未知原因") + "；包里只有表单 HTML 和长图。"]
        };
      }).then(function (mirrorResult) {
        mirror = mirrorResult;
        if (!pack.box || !plan.shots.length) {
          return { plan: plan, images: [], shotNote: "表单区域当前没有可见高度，包里只有 HTML。" };
        }
        savedFrames = (pack.frames || []).map(function (frame) {
          return { path: frame.path, y: (frame.inner && frame.inner.scrollTop) || 0 };
        });
        return runInPage(tab.id, [], scrollPageTo, [{ x: plan.shots[0].scrollX, y: pack.viewport.scrollY }]).then(function (prev) {
          savedScroll = prev || { x: pack.viewport.scrollX, y: pack.viewport.scrollY };
          var images = [];
          var chain = Promise.resolve();
          plan.shots.forEach(function (shot) {
            chain = chain.then(function () {
              return runInPage(tab.id, [], scrollPageTo, [{ x: shot.scrollX, y: shot.scrollY }]);
            }).then(function () {
              if (!shot.framePath) return null;
              return runInPage(tab.id, [], scrollFormFrame, [{ path: shot.framePath, y: shot.frameScroll }]);
            }).then(function () {
              // 截图接口每秒最多两次，间隔太短会直接报配额错误。
              return waitMs(550);
            }).then(function () {
              return chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
            }).then(function (dataUrl) {
              return loadDataUrl(dataUrl);
            }).then(function (img) {
              images.push(img);
            });
          });
          return withTimeout(chain.then(function () {
            return { plan: plan, images: images, shotNote: "" };
          }), 30000, "长图超时，已停止截图");
        });
      });
    }).then(function (shot) {
      if (pack && pack.notes && pack.notes.indexOf("长图按标签页当时的可见宽度截取。侧栏打开时页面会窄一些；吸顶栏可能挡住后面几段的顶边，第一段仍包含顶部。") === -1) {
        pack.notes = (pack.notes || []).concat(["长图按标签页当时的可见宽度截取。侧栏打开时页面会窄一些；吸顶栏可能挡住后面几段的顶边，第一段仍包含顶部。"]);
      }
      var imageTask = shot.images && shot.images.length
        ? stitchFormShots(shot.images, shot.plan.shots, pack.viewport)
        : Promise.resolve(null);
      return imageTask.then(function (png) {
        var shotNote = shot.shotNote || "";
        if (png && png.scaled) shotNote = (shotNote ? shotNote + " " : "") + "长图过高，已缩小后放进压缩包。";
        return deliverExportZip(pack, {
          truncated: !!(shot.plan && shot.plan.truncated),
          shotNote: shotNote,
          pngBytes: png && png.bytes,
          extraFiles: mirror.files,
          extraNotes: mirror.notes
        }, "");
      });
    }).catch(function (err) {
      if (err && err.name === "AbortError") return null;
      var text = exportErrorText(err);
      if (pack && pack.hasForm && pack.html && (!err || err.code !== "no-form")) {
        return deliverExportZip(pack, {
          shotNote: "长图没有截成：" + text,
          extraFiles: mirror.files,
          extraNotes: mirror.notes
        }, "长图没有截成（" + text + "），已改为只下载 HTML。");
      }
      state.formNotice = { tone: "error", text: text };
      return null;
    }).finally(function () {
      var restore = savedScroll && tab
        ? runInPage(tab.id, [], scrollPageTo, [savedScroll]).catch(function () {})
        : Promise.resolve();
      if (tab && savedFrames && savedFrames.length) {
        restore = restore.then(function () {
          return runInPage(tab.id, [], restoreFormFrames, [savedFrames]).catch(function () {});
        });
      }
      restore.finally(function () {
        setBusy(false);
        renderFormPane();
        if (formNotice && !formNotice.hidden) {
          if (formScroll) formScroll.scrollTop = 0;
          try { formNotice.scrollIntoView({ block: "start" }); } catch (err) {}
        }
      });
    });
  }

  function downloadMarkdown() {
    if (!state.extraction || !countFields(state.extraction).total) return;
    var markdown = FormTable.markdown(state.extraction, state.writeup || {});
    var blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = FormTable.fileName(state.extraction);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function resizeInput() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 96) + "px";
    sendBtn.disabled = state.busy || !input.value.trim();
  }

  function refreshPermission() {
    if (!state.config || !state.config.apiBaseUrl) {
      state.permission = "none";
      render();
      return Promise.resolve();
    }
    return FormTool.hasOriginPermission(state.config.apiBaseUrl).then(function (granted) {
      state.permission = granted ? "granted" : "missing";
      render();
    }).catch(function () {
      state.permission = "unknown";
      render();
    });
  }


  function setTemplateNotice(text, tone) {
    state.templateNotice = text ? { text: text, tone: tone || "" } : null;
    renderTemplateNotice();
  }

  function renderTemplateNotice() {
    if (!templateNotice) return;
    templateNotice.hidden = !state.templateNotice;
    templateNotice.replaceChildren();
    if (!state.templateNotice) return;
    var wrap = el("div", "msg " + (state.templateNotice.tone === "error" ? "error" : "system"));
    var bubble = el("div", "bubble");
    var bb = el("div", "bubble-body");
    bb.appendChild(el("p", "", state.templateNotice.text));
    bubble.appendChild(bb);
    wrap.appendChild(bubble);
    templateNotice.appendChild(wrap);
  }

  function formatTplTime(iso) {
    if (!iso) return "";
    try {
      var d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "";
      var pad = function (n) { return String(n).padStart(2, "0"); };
      return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    } catch (err) {
      return "";
    }
  }

  function suggestTemplateName(capture) {
    var fallback = FormTemplates.fallbackName(capture && capture.page, capture && capture.fields);
    if (!FormTool.isConfigured(state.config)) return Promise.resolve(fallback);
    var labels = (capture.fields || []).slice(0, 8).map(function (f) {
      var shown = FormTemplates.isPasswordField(f) ? "（已填密码）" : String(f.value || "").slice(0, 20);
      return (f.label || f.name || f.id || "") + "=" + shown;
    }).join("；");
    var messages = [
      {
        role: "system",
        content: "给表单填写模版起一个简短中文名，不超过 20 字。只输出名称本身，不要引号和解释。"
      },
      {
        role: "user",
        content: "页面标题：" + ((capture.page && capture.page.title) || "无") + "\n字段摘要：" + labels + "\n若不好命名就用页面标题。"
      }
    ];
    var controller = new AbortController();
    return FormTool.complete(state.config, messages, controller.signal).then(function (result) {
      var name = String((result && result.text) || "").trim().split(/\n/)[0].replace(/^["「]|["」]$/g, "");
      name = name.replace(/^名称[:：]\s*/, "");
      if (!name || name.length > 40) return fallback;
      return name.slice(0, 40);
    }).catch(function () {
      return fallback;
    });
  }

  function readFilledValues() {
    return getActiveTab().then(assertReadableTab).then(function (tab) {
      return injectAndRun(tab.id, function () {
        return captureFilledValues();
      }).then(function (results) {
        var capture = results && results[0] && results[0].result;
        if (!capture || capture.ok === false) {
          var failed = new Error((capture && capture.error) || "没有读到页面上的已填值。");
          failed.tabUrl = tab.url;
          throw failed;
        }
        capture.tabUrl = pageKey(tab.url || (capture.page && capture.page.url) || "");
        if (capture.page && !capture.page.url) capture.page.url = tab.url || "";
        return capture;
      });
    });
  }

  function applyTemplateToPage(template) {
    var fields = (template && template.fields) || [];
    return getActiveTab().then(assertReadableTab).then(function (tab) {
      return chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: false },
        files: ["content/values.js"]
      }).then(function () {
        return chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: false },
          func: function (entries) {
            return applyTemplateValues(entries);
          },
          args: [fields]
        });
      }).then(function (results) {
        var result = results && results[0] && results[0].result;
        if (!result || result.ok === false) {
          throw new Error((result && result.error) || "写入失败。");
        }
        return result;
      });
    });
  }

  function buildTemplateEditor(defaultName) {
    var editor = el("div", "template-editor");
    editor.appendChild(el("label", "field-label", "模版名称"));
    var inputName = el("input", "text-field");
    inputName.type = "text";
    inputName.id = "templateNameInput";
    inputName.value = defaultName || "";
    inputName.placeholder = "例如：对接信息常用填法";
    editor.appendChild(inputName);
    var row = el("div", "action-row");
    var confirm = opButton("op-btn primary", "apply", "确认保存", "confirm-save-template");
    var cancel = opButton("op-btn", "clear", "取消", "cancel-save-template");
    row.appendChild(confirm);
    row.appendChild(cancel);
    editor.appendChild(row);
    return editor;
  }

  function renderTemplatePane() {
    if (!templatePanel) return;
    templatePanel.replaceChildren();
    templatePanel.appendChild(el("h2", "", "当前页可用模版"));

    if (state._editingTemplateSave && state.templateCapture) {
      templatePanel.appendChild(buildTemplateEditor(state.templateDraftName || FormTemplates.fallbackName(state.templateCapture.page, state.templateCapture.fields)));
    }

    var ranked = state.templateRanked || [];
    if (!ranked.length) {
      templatePanel.appendChild(el("p", "template-empty", "还没有匹配的模版。"));
    } else {
      var list = el("div", "template-list");
      ranked.forEach(function (item) {
        var tpl = item.template;
        var card = el("div", "template-item");
        card.appendChild(el("div", "tpl-name", tpl.name || "未命名模版"));
        var meta = [];
        meta.push((tpl.fields || []).length + " 个字段");
        if (FormTemplates.hasSavedPassword(tpl)) meta.push("已保存密码 · ••••");
        if (item.score != null) meta.push("匹配度 " + Math.round((item.score || 0) * 100) + "%");
        var when = formatTplTime(tpl.updatedAt || tpl.createdAt);
        if (when) meta.push(when);
        if (tpl.matchKey) meta.push(tpl.matchKey);
        card.appendChild(el("div", "tpl-meta", meta.join(" · ")));
        var actions = el("div", "tpl-actions");
        var useBtn = opButton("op-btn primary", "apply", "使用此模版", "apply-template");
        useBtn.dataset.id = tpl.id;
        var renameBtn = opButton("op-btn", "rename", "重命名", "rename-template");
        renameBtn.dataset.id = tpl.id;
        var delBtn = opButton("op-btn", "trash", "删除", "delete-template");
        delBtn.dataset.id = tpl.id;
        actions.appendChild(useBtn);
        actions.appendChild(renameBtn);
        actions.appendChild(delBtn);
        card.appendChild(actions);
        list.appendChild(card);
      });
      templatePanel.appendChild(list);
    }

    // also list other templates briefly?
    renderTemplateNotice();
  }

  function refreshTemplatePanel() {
    return Promise.resolve().then(function () {
      return getActiveTab().then(assertReadableTab).then(function (tab) {
        state.activeTabUrl = tab.url || "";
        return readFilledValues().catch(function () {
          return { ok: true, page: { url: tab.url || "", title: "" }, fields: [] };
        }).then(function (capture) {
          return FormTemplates.list().then(function (all) {
            state.templateRanked = FormTemplates.rankForPage(all, tab.url || "", capture.fields || []);
            renderTemplatePane();
          });
        });
      }).catch(function (err) {
        return FormTemplates.list().then(function (all) {
          state.templateRanked = [];
          renderTemplatePane();
          if (err && err.message === "restricted") setTemplateNotice("当前标签页不能读写表单。", "error");
          else if (err) setTemplateNotice(friendlyTabError(err), "error");
        });
      });
    });
  }

  function beginSaveTemplate() {
    if (state.busy) return;
    setBusy(true, "template-save");
    setTemplateNotice("");
    readFilledValues().then(function (capture) {
      state.templateCapture = capture;
      return suggestTemplateName(capture).then(function (name) {
        state.templateDraftName = name;
        state._editingTemplateSave = true;
        renderTemplatePane();
        setTemplateNotice("已读取 " + (capture.fields || []).length + " 个字段，确认名称后保存。", "");
      });
    }).catch(function (err) {
      setTemplateNotice(friendlyTabError(err), "error");
    }).finally(function () {
      setBusy(false);
    });
  }

  function confirmSaveTemplate() {
    if (!state.templateCapture) return;
    var inputName = document.getElementById("templateNameInput");
    var name = inputName ? inputName.value.trim() : state.templateDraftName;
    setBusy(true, "template-save");
    FormTemplates.createFromCapture(state.templateCapture, name).then(function (tpl) {
      state._editingTemplateSave = false;
      state.templateCapture = null;
      state.templateDraftName = "";
      setTemplateNotice("已保存模版「" + tpl.name + "」。", "ok");
      return refreshTemplatePanel();
    }).catch(function (err) {
      setTemplateNotice((err && err.message) || "保存失败。", "error");
    }).finally(function () {
      setBusy(false);
      renderTemplatePane();
    });
  }

  function cancelSaveTemplate() {
    state._editingTemplateSave = false;
    state.templateCapture = null;
    state.templateDraftName = "";
    renderTemplatePane();
  }

  function useTemplate(id) {
    if (state.busy) return;
    setBusy(true, "template-apply");
    FormTemplates.get(id).then(function (tpl) {
      if (!tpl) throw new Error("找不到这个模版。");
      return applyTemplateToPage(tpl).then(function (result) {
        var skipped = (result.skipped || []).length;
        var msg = "已填入 " + (result.filled || 0) + " 项";
        if (skipped) {
          msg += "，跳过 " + skipped + " 项";
          var reasons = (result.skipped || []).slice(0, 5).map(function (s) {
            return (s.key || "字段") + "（" + (s.reason || "跳过") + "）";
          }).join("；");
          if (reasons) msg += "：" + reasons;
        }
        msg += "。未自动提交。";
        setTemplateNotice(msg, "");
      });
    }).catch(function (err) {
      setTemplateNotice(friendlyTabError(err), "error");
    }).finally(function () {
      setBusy(false);
    });
  }

  function renameTemplate(id) {
    FormTemplates.get(id).then(function (tpl) {
      if (!tpl) return;
      var next = window.prompt("新的模版名称", tpl.name || "");
      if (next == null) return;
      next = String(next).trim();
      if (!next) {
        setTemplateNotice("名称不能为空。", "error");
        return;
      }
      return FormTemplates.rename(id, next).then(function () {
        setTemplateNotice("已重命名。", "");
        return refreshTemplatePanel();
      });
    }).catch(function (err) {
      setTemplateNotice((err && err.message) || "重命名失败。", "error");
    });
  }

  function deleteTemplate(id) {
    if (!window.confirm("删除这个模版？此操作只影响本机扩展存储。")) return;
    FormTemplates.remove(id).then(function () {
      setTemplateNotice("已删除模版。", "");
      return refreshTemplatePanel();
    }).catch(function (err) {
      setTemplateNotice((err && err.message) || "删除失败。", "error");
    });
  }

  tabForm.addEventListener("click", function () { switchTab("form"); });
  tabTemplates.addEventListener("click", function () { switchTab("templates"); });
  tabChat.addEventListener("click", function () { switchTab("chat"); });

  saveTemplateBtn.addEventListener("click", function () {
    requestPageAccessNow().then(function () { beginSaveTemplate(); });
  });
  refreshTemplatesBtn.addEventListener("click", function () {
    requestPageAccessNow().then(function () { refreshTemplatePanel(); });
  });
  templateSettingsBtn.addEventListener("click", openSettings);

  templatePanel.addEventListener("click", function (event) {
    var target = event.target.closest("[data-action]");
    if (!target) return;
    var action = target.dataset.action;
    var id = target.dataset.id;
    if (action === "confirm-save-template") confirmSaveTemplate();
    if (action === "cancel-save-template") cancelSaveTemplate();
    if (action === "apply-template" && id) {
      requestPageAccessNow().then(function () { useTemplate(id); });
    }
    if (action === "rename-template" && id) renameTemplate(id);
    if (action === "delete-template" && id) deleteTemplate(id);
  });


  captureFormBtn.addEventListener("click", function () {
    requestPageAccessNow().then(function () { captureForm(); });
  });
  if (exportPackBtn) {
    exportPackBtn.addEventListener("click", function () {
      requestPageAccessNow().then(function () { exportDebugPack(); });
    });
  }
  formSettingsBtn.addEventListener("click", openSettings);
  settingsBtn.addEventListener("click", openSettings);

  formResult.addEventListener("click", function (event) {
    var target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "download") downloadMarkdown();
    if (target.dataset.action === "export-pack") {
      requestPageAccessNow().then(function () { exportDebugPack(); });
    }
    if (target.dataset.action === "clear-history") clearFormHistory();
  });

  setupBackBtn.addEventListener("click", closeSetup);
  setupSaveBtn.addEventListener("click", saveSetup);
  setupTestBtn.addEventListener("click", testSetup);
  setupToggleKey.addEventListener("click", function () {
    var show = setupApiKey.type === "password";
    setupApiKey.type = show ? "text" : "password";
    setupToggleKey.setAttribute("aria-label", show ? "隐藏密钥" : "显示密钥");
    setupToggleKey.title = show ? "隐藏密钥" : "显示密钥";
  });

  thread.addEventListener("click", function (event) {
    var target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "settings") openSettings();
  });

  clearBtn.addEventListener("click", function () {
    if (state.abort) state.abort.abort();
    state.turns = [];
    state.pageSnapshot = null;
    state.chatNotice = null;
    renderChatPane();
    persist();
  });

  function submitQuestion() {
    var text = input.value;
    requestPageAccessNow().then(function () { sendText(text); });
  }

  composer.addEventListener("submit", function (event) {
    event.preventDefault();
    submitQuestion();
  });
  input.addEventListener("input", resizeInput);
  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitQuestion();
    }
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === "local" && changes[FormTool.STORAGE_KEY]) {
      state.config = changes[FormTool.STORAGE_KEY].newValue || null;
      if (!isConfigured()) {
        state.view = "setup";
        loadSetupFields();
      }
      refreshPermission();
    }
  });

  FormTool.getConfig().then(function (config) {
    state.config = config;
    if (!isConfigured()) {
      state.view = "setup";
      loadSetupFields();
    } else {
      state.view = "app";
    }
    return refreshPermission();
  }).then(function () {
    return chrome.storage.session.get("panelState");
  }).then(function (data) {
    var saved = data && data.panelState;
    if (saved) {
      state.tab = normalizeTab(saved.tab);
      state.extraction = saved.extraction || null;
      state.writeup = saved.writeup || null;
      state.formNotice = saved.formNotice || null;
      state.turns = saved.turns || [];
      state.pageSnapshot = saved.pageSnapshot || null;
      state.chatNotice = saved.chatNotice || null;
    }
    switchTab(state.tab);
    render();
  }).catch(function () {
    switchTab("form");
    render();
  }).finally(function () {
    state.restored = true;
  });
})();
