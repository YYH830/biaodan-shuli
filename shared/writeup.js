/**
 * 解析模型回复：优先 JSON（含缺口补全）。
 * note 字段只为兼容旧回复保留，表格已不再展示「AI理解」列。
 */
var FormWriteup = (function () {
  function cleanText(value) {
    var text = String(value == null ? "" : value).trim();
    if (!text || text === "—" || text === "-" || text === "无" || text === "无补充" || text === "null") return "";
    return text;
  }

  function pickFill(raw) {
    if (!raw || typeof raw !== "object") return null;
    var fill = {};
    ["name", "valueSource", "exampleFormat", "description", "note"].forEach(function (key) {
      var text = cleanText(raw[key]);
      if (text) fill[key] = text;
    });
    return Object.keys(fill).length ? fill : null;
  }

  function parseJsonBlock(source) {
    var text = String(source || "").trim();
    if (!text) return null;
    var fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
    if (fence) text = fence[1].trim();
    var start = text.indexOf("{");
    var end = text.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch (err) {
      return null;
    }
  }

  function parseLegacyNotes(source) {
    var rules = {};
    var matched = 0;
    var pattern = /【\s*(\d+)\s*】\s*([\s\S]*?)(?=【\s*\d+\s*】|$)/g;
    var found = pattern.exec(source);
    while (found) {
      var body = cleanText(found[2]);
      if (body) {
        rules[Number(found[1]) - 1] = body;
        matched += 1;
      }
      found = pattern.exec(source);
    }
    var summary = "";
    var summaryMatch = /概要\s*[:：]\s*([\s\S]*?)(?=\n\s*【\s*\d+\s*】|$)/.exec(source);
    if (summaryMatch) summary = cleanText(summaryMatch[1]);
    else if (!matched) summary = cleanText(source);
    return { summary: summary, rules: rules, fills: {}, matched: matched };
  }

  function parse(text) {
    var source = String(text || "").replace(/\r\n/g, "\n").trim();
    var json = parseJsonBlock(source);
    if (json && typeof json === "object") {
      var rules = {};
      var fills = {};
      var matched = 0;
      var list = Array.isArray(json.fields) ? json.fields : (Array.isArray(json.items) ? json.items : null);
      if (list) {
        list.forEach(function (item, idx) {
          if (!item || typeof item !== "object") return;
          var i = item.i != null ? Number(item.i) : (item.index != null ? Number(item.index) : idx + 1);
          if (!Number.isFinite(i) || i < 1) return;
          var key = i - 1;
          var fill = pickFill(item);
          if (!fill) return;
          fills[key] = fill;
          if (fill.note) rules[key] = fill.note;
          matched += 1;
        });
      }
      return {
        summary: cleanText(json.summary || json.概要 || ""),
        rules: rules,
        fills: fills,
        matched: matched,
        format: "json"
      };
    }
    var legacy = parseLegacyNotes(source);
    legacy.format = "legacy";
    // 旧格式只有 note
    Object.keys(legacy.rules).forEach(function (key) {
      legacy.fills[key] = { note: legacy.rules[key] };
    });
    return legacy;
  }

  /**
   * 仅把模型提议叠到「页面空缺」上；已有页面值一律不改。
   */
  function mergeIntoRow(row, fill) {
    if (!row) return { row: row, marks: {} };
    var marks = {};
    var next = Object.assign({}, row);
    fill = fill || {};

    function isBlankName(name) {
      name = String(name || "").trim();
      return !name || name === "（无标签）" || name === "—" || name === "-";
    }
    function isBlank(value) {
      value = String(value || "").trim();
      return !value || value === "—" || value === "-";
    }

    if (isBlankName(row.name) && cleanText(fill.name)) {
      next.name = cleanText(fill.name);
      marks.name = true;
    }
    if (isBlank(row.valueSource) && cleanText(fill.valueSource)) {
      var vs = cleanText(fill.valueSource);
      if (/前端固定|调用接口|接口获取|远程|remote|static/i.test(vs)) {
        if (/远程|remote|接口/.test(vs)) vs = "调用接口获取";
        else if (/前端|static|固定/.test(vs)) vs = "前端固定";
        next.valueSource = vs;
        marks.valueSource = true;
      }
    }
    if (isBlank(row.exampleFormat) && cleanText(fill.exampleFormat)) {
      next.exampleFormat = cleanText(fill.exampleFormat);
      marks.exampleFormat = true;
    }
    if (isBlank(row.description) && cleanText(fill.description)) {
      next.description = cleanText(fill.description);
      marks.description = true;
    }
    if (cleanText(fill.note)) {
      next.note = cleanText(fill.note);
      marks.note = true;
    }
    next.marks = marks;
    return { row: next, marks: marks };
  }

  return { parse: parse, mergeIntoRow: mergeIntoRow, cleanText: cleanText };
})();

if (typeof globalThis !== "undefined") globalThis.FormWriteup = FormWriteup;
