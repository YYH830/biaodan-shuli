/**
 * 表单填写模版：只存在 chrome.storage.local，不上传。
 */
var FormTemplates = (function () {
  var STORAGE_KEY = "formTemplates";
  var MAX_TEMPLATES = 80;
  var MAX_FIELDS = 120;

  function clip(text, n) {
    text = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (!text) return "";
    return text.length > (n || 80) ? text.slice(0, n || 80) : text;
  }

  function pageMatchKey(url) {
    try {
      var u = new URL(String(url || ""), "https://example.invalid");
      if (!/^https?:$/i.test(u.protocol)) return "";
      return u.origin + u.pathname;
    } catch (err) {
      return "";
    }
  }

  function isPasswordField(entry) {
    var kind = String((entry && (entry.kind || entry.type)) || "").toLowerCase();
    return kind === "password";
  }

  function isBlockedKey(entry) {
    if (isPasswordField(entry)) {
      var pwdBlob = [entry && entry.key, entry && entry.id, entry && entry.name]
        .map(function (x) { return String(x || "").toLowerCase(); })
        .join(" ");
      return /csrf|token|api[_-]?key|authorization|honeypot|trap/.test(pwdBlob);
    }
    var blob = [entry && entry.key, entry && entry.id, entry && entry.name, entry && entry.kind, entry && entry.type]
      .map(function (x) { return String(x || "").toLowerCase(); })
      .join(" ");
    if (/hidden|file|csrf|token|honeypot|trap|api[_-]?key|authorization/.test(blob)) return true;
    return false;
  }

  function hasSavedPassword(template) {
    return ((template && template.fields) || []).some(function (f) { return isPasswordField(f) && f.value; });
  }

  function sanitizeFields(fields) {
    var out = [];
    var seen = {};
    (fields || []).forEach(function (raw) {
      if (!raw || out.length >= MAX_FIELDS) return;
      if (isBlockedKey(raw)) return;
      var kind = String(raw.kind || raw.type || "text").toLowerCase();
      if (/hidden|file|submit|button|reset|image/.test(kind)) return;
      var key = clip(raw.key || (raw.id ? "id:" + raw.id : raw.name ? "name:" + raw.name : raw.label ? "label:" + raw.label : ""), 120);
      if (!key || seen[key]) return;
      var value = raw.value == null ? "" : String(raw.value);
      if (!isPasswordField(raw)) value = clip(value, 500);
      else if (value.length > 200) value = value.slice(0, 200);
      var values = Array.isArray(raw.values) ? raw.values.map(function (v) { return String(v); }).slice(0, 40) : null;
      if (!raw.checked && !String(value).length && !(values && values.length)) return;
      seen[key] = 1;
      out.push({
        key: key,
        id: clip(raw.id, 80),
        name: clip(raw.name, 80),
        label: clip(raw.label, 80),
        kind: kind,
        type: clip(raw.type || kind, 40),
        value: clip(value, 500),
        values: values,
        checked: !!raw.checked,
        multiple: !!raw.multiple
      });
    });
    return out;
  }

  function fieldSignature(fields) {
    return sanitizeFields(fields).map(function (f) { return f.key; }).sort();
  }

  function overlapScore(aKeys, bKeys) {
    if (!aKeys || !bKeys || !aKeys.length || !bKeys.length) return 0;
    var map = {};
    aKeys.forEach(function (k) { map[k] = 1; });
    var hit = 0;
    bKeys.forEach(function (k) { if (map[k]) hit += 1; });
    return hit / Math.max(aKeys.length, bKeys.length);
  }

  function matchesPage(template, pageUrl, liveFields) {
    if (!template || !template.matchKey) return false;
    var key = pageMatchKey(pageUrl);
    if (!key || template.matchKey !== key) return false;
    if (!liveFields || !liveFields.length) return true;
    var liveKeys = fieldSignature(liveFields);
    if (!liveKeys.length) return true;
    var score = overlapScore(template.fieldKeys || fieldSignature(template.fields), liveKeys);
    // 同路径下至少有一个字段对上，或模版字段很少时也展示
    return score > 0 || (template.fields || []).length <= 2;
  }

  function rankForPage(templates, pageUrl, liveFields) {
    var key = pageMatchKey(pageUrl);
    var liveKeys = fieldSignature(liveFields);
    return (templates || [])
      .filter(function (tpl) { return tpl && tpl.matchKey === key; })
      .map(function (tpl) {
        var score = overlapScore(tpl.fieldKeys || fieldSignature(tpl.fields), liveKeys);
        return { template: tpl, score: score };
      })
      .sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return String(b.template.updatedAt || b.template.createdAt || "").localeCompare(String(a.template.updatedAt || a.template.createdAt || ""));
      });
  }

  function fallbackName(page, fields) {
    var title = clip((page && page.title) || "", 30) || "未命名页面";
    var labels = (fields || []).map(function (f) { return f.label; }).filter(Boolean).slice(0, 2);
    var day = new Date();
    var stamp = day.getFullYear() + "-" + String(day.getMonth() + 1).padStart(2, "0") + "-" + String(day.getDate()).padStart(2, "0");
    if (labels.length) return clip(title + " · " + labels.join("/") + " · " + stamp, 60);
    return clip(title + " · " + stamp, 60);
  }

  function newId() {
    return "tpl_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function list() {
    return chrome.storage.local.get(STORAGE_KEY).then(function (data) {
      var rows = (data && data[STORAGE_KEY]) || [];
      return Array.isArray(rows) ? rows : [];
    });
  }

  function saveAll(rows) {
    var next = (rows || []).slice(0, MAX_TEMPLATES);
    var payload = {};
    payload[STORAGE_KEY] = next;
    return chrome.storage.local.set(payload).then(function () { return next; });
  }

  function createFromCapture(capture, name) {
    var fields = sanitizeFields(capture && capture.fields);
    if (!fields.length) {
      return Promise.reject(new Error("页面上没有可保存的已填字段（密码/隐藏项不会保存）。"));
    }
    var matchKey = pageMatchKey((capture.page && capture.page.url) || "") ||
      ((capture.match && capture.match.origin || "") + (capture.match && capture.match.pathname || ""));
    if (!matchKey) return Promise.reject(new Error("无法识别当前页地址，模版没有保存。"));
    var now = new Date().toISOString();
    var tpl = {
      id: newId(),
      name: clip(name || fallbackName(capture.page, fields), 60) || fallbackName(capture.page, fields),
      createdAt: now,
      updatedAt: now,
      matchKey: matchKey,
      page: {
        title: clip(capture.page && capture.page.title, 120),
        url: clip(capture.page && capture.page.url, 300)
      },
      fieldKeys: fieldSignature(fields),
      fields: fields
    };
    return list().then(function (rows) {
      rows.unshift(tpl);
      return saveAll(rows).then(function () { return tpl; });
    });
  }

  function rename(id, name) {
    name = clip(name, 60);
    if (!name) return Promise.reject(new Error("名称不能为空。"));
    return list().then(function (rows) {
      var found = null;
      rows.forEach(function (row) {
        if (row.id === id) {
          row.name = name;
          row.updatedAt = new Date().toISOString();
          found = row;
        }
      });
      if (!found) return Promise.reject(new Error("找不到这个模版。"));
      return saveAll(rows).then(function () { return found; });
    });
  }

  function remove(id) {
    return list().then(function (rows) {
      var next = rows.filter(function (row) { return row.id !== id; });
      return saveAll(next);
    });
  }

  function get(id) {
    return list().then(function (rows) {
      for (var i = 0; i < rows.length; i += 1) {
        if (rows[i].id === id) return rows[i];
      }
      return null;
    });
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    pageMatchKey: pageMatchKey,
    sanitizeFields: sanitizeFields,
    fieldSignature: fieldSignature,
    overlapScore: overlapScore,
    matchesPage: matchesPage,
    rankForPage: rankForPage,
    fallbackName: fallbackName,
    list: list,
    createFromCapture: createFromCapture,
    rename: rename,
    remove: remove,
    get: get,
    isPasswordField: isPasswordField,
    isBlockedKey: isBlockedKey,
    hasSavedPassword: hasSavedPassword
  };
})();

if (typeof globalThis !== "undefined") globalThis.FormTemplates = FormTemplates;
