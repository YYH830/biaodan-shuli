/**
 * 把抽取结果排成多张表。列顺序固定。
 * 页面列：名称、ID、类型、必填、默认值、值来源、示例/格式、字段说明。
 * 「AI理解」与缺口补全来自模型；补全格带 marks，导出时标注「AI补全」。页面已有值不覆盖。
 */
var FormTable = (function () {
  var KIND_LABEL = {
    text: "单行文本",
    email: "邮箱",
    password: "密码",
    search: "搜索",
    tel: "电话",
    url: "网址",
    number: "数字",
    range: "滑杆",
    date: "日期",
    "datetime-local": "日期时间",
    "date-range": "日期范围",
    "datetime-range": "日期时间范围",
    time: "时间",
    month: "月份",
    week: "周",
    color: "颜色",
    file: "文件",
    checkbox: "复选框",
    radio: "单选",
    "radio-group": "单选",
    "checkbox-group": "多选",
    select: "下拉选择",
    cascader: "级联选择",
    "tree-select": "树选择",
    transfer: "穿梭框",
    rate: "评分",
    upload: "上传",
    "tag-input": "标签输入",
    otp: "验证码",
    "code-editor": "代码编辑器",
    switch: "开关",
    textarea: "多行文本",
    hidden: "隐藏字段",
    schema: "条件字段（未渲染）",
    custom: "自定义控件",
    contenteditable: "富文本"
  };

  var HEADERS = ["字段名称", "ID", "字段类型", "是否必填", "默认值", "值来源", "示例 / 格式", "字段说明", "AI理解"];

  function kindLabel(field) {
    var label = KIND_LABEL[field.kind] || KIND_LABEL[field.type] || field.type || "字段";
    if (field.constraints && field.constraints.multiple && field.kind === "select") return "下拉选择，可多选";
    return label;
  }

  function fieldName(field) {
    var label = String(field.label || "").trim();
    if (/^(radio-group|checkbox-group|el-select|el-radio-group|el-checkbox-group|ant-radio-group|ant-select)$/i.test(label)) {
      label = "";
    }
    if (/^(el|ant|n|van|ivu|arco)[-_][a-z0-9_-]+$/i.test(label) && !/[\u4e00-\u9fff]/.test(label)) {
      label = "";
    }
    return label || field.placeholder || "（无标签）";
  }

  function fieldIdentifier(field) {
    if (field.id) return field.id;
    if (field.name) return field.name;
    return "";
  }

  function requiredText(field) {
    return field.required || field.labelSuggestsRequired ? "是" : "否";
  }

  function hasHtmlRequired(field) {
    return (field.requiredSources || []).some(function (source) {
      return source === "required" || source === "aria-required";
    });
  }

  function joinOptions(options, omitted) {
    var names = (options || []).map(function (option) {
      var text = option.label || option.value || "（空）";
      if (option.disabled) text += "（禁用）";
      return text;
    });
    if (omitted) names.push("另有 " + omitted + " 项未列出");
    return names.join("、");
  }

  function defaultValueText(field) {
    if (!field) return "";
    if (field.kind === "password" || field.kind === "hidden" || field.type === "password" || field.type === "hidden") return "";
    var value = field.defaultValue;
    if (value == null) return "";
    value = String(value).trim();
    if (!value || value === "—" || value === "-") return "";
    return value;
  }

  function valueSourceText(field) {
    if (!field) return "";
    if (field.optionSource === "remote" || field.remoteSelect) return "调用接口获取";
    if (field.optionSource === "static" || field.staticOptionsPending) return "前端固定";
    return "";
  }

  function exampleFormatText(field) {
    var parts = [];
    var c = field.constraints || {};
    var ph = String(field.placeholder || "").trim();
    if (ph && ph !== "请选择") parts.push(ph);
    if (c.pattern) parts.push("格式 " + c.pattern);
    if (c.minlength || c.maxlength) {
      parts.push("长度 " + (c.minlength || "不限") + "–" + (c.maxlength || "不限"));
    }
    if (c.min || c.max) parts.push("范围 " + (c.min || "不限") + "–" + (c.max || "不限"));
    if (c.step) parts.push("步长 " + c.step);
    if (c.accept) parts.push("接受 " + c.accept);
    if (c.inputmode) parts.push("输入法 " + c.inputmode);
    return parts.join("；");
  }

  function description(field) {
    var parts = [];
    if (field.nameFromPlaceholder || field.labelSource === "placeholder") {
      parts.push("名称来自占位符");
    } else if (field.labelSource === "form-item+placeholder") {
      parts.push("名称来自表单项标签，并用占位符区分同组控件");
    }
    if (cAutocomplete(field)) parts.push("自动填充 " + field.constraints.autocomplete);
    if (field.constraints && field.constraints.multiple && field.kind !== "select") parts.push("可多选");

    if (field.options && field.options.length) {
      parts.push("选项：" + joinOptions(field.options, field.optionsOmitted));
      if (field.optionsPossiblyIncomplete) parts.push("选项列表可能为虚拟滚动，当前只列出已渲染项");
    } else if (field.optionSource === "remote" || field.remoteSelect) {
      if (field.optionSourceUrl) parts.push("接口：" + field.optionSourceUrl);
      parts.push("选项尚未加载");
    } else if (field.optionSource === "static" || field.staticOptionsPending) {
      parts.push("选项当前未展开");
    } else if (field.optionsNotRendered) {
      parts.push("选项当前未渲染");
    } else if (field.optionsOmitted) {
      parts.push("选项过多，有 " + field.optionsOmitted + " 项没有列全");
    }

    if (field.suggestions && field.suggestions.length) {
      parts.push("建议值（不是强制选项）：" + field.suggestions.map(function (item) {
        return item.label || item.value;
      }).join("、"));
    }
    (field.help || []).forEach(function (item) {
      if (item.source === "名称来源" || item.source === "可见性" || item.source === "选项") return;
      parts.push("提示（" + item.source + "）：" + item.text);
    });
    if (field.disabled) parts.push("已禁用");
    if (field.readOnly) parts.push("只读");
    if (field.hidden || field.unrendered || field.inInactivePanel) {
      var reason = field.hiddenReason || "页面上不可见";
      if (field.inInactivePanel && reason.indexOf("未激活") === -1) {
        parts.push("当前在未激活页签/折叠面板中");
      }
      parts.push("当前隐藏，可能为条件显示；" + reason + "。值未读取");
    }
    if (field.ariaHidden && !field.hidden) parts.push("对辅助技术隐藏");
    if ((field.labelSuggestsRequired || field.requiredMarkNote) && !hasHtmlRequired(field)) {
      parts.push(field.requiredMarkNote || "页面上有必填标记，但没有 required 或 aria-required");
    }
    if (field.custom && field.kind !== "schema") parts.push("非原生控件，页面上没有 HTML 校验属性");
    return parts.join("；");
  }

  function cAutocomplete(field) {
    return field.constraints && field.constraints.autocomplete;
  }

  function formTitle(form) {
    if (!form) return "";
    if (form.outside) return form.label || "";
    return form.label || form.name || form.id || "";
  }

  function sectionTitleFor(form, field, hiddenSection) {
    var base = formTitle(form);
    var legend = String((field && field.legend) || "").trim();
    var core = "";
    if (legend && legend !== base) core = legend;
    else if (base) core = base;
    else core = "未命名区块";
    if (hiddenSection) return String(core + " · 当前隐藏 / 可能条件显示").replace(/\s+/g, " ").trim();
    return core;
  }

  /**
   * 按页面区块标题（legend）拆表；没有可读标题时用表单名，再不行才「未命名区块」。
   */
  function baseSections(extraction) {
    var result = [];
    var index = 0;
    (extraction && extraction.forms || []).forEach(function (form) {
      var buckets = [];
      var map = {};

      function take(field, hiddenSection) {
        var title = sectionTitleFor(form, field, hiddenSection);
        var legend = String((field && field.legend) || "").trim();
        var key = (hiddenSection ? "hidden:" : "visible:") + (legend ? "legend:" + legend : "form:" + (formTitle(form) || "none"));
        if (!map[key]) {
          map[key] = { title: title, rows: [], hidden: !!hiddenSection };
          buckets.push(map[key]);
        }
        map[key].rows.push({
          index: index,
          name: fieldName(field),
          id: fieldIdentifier(field),
          type: kindLabel(field),
          required: requiredText(field),
          defaultValue: defaultValueText(field),
          valueSource: valueSourceText(field),
          exampleFormat: exampleFormatText(field),
          description: description(field),
          note: "",
          marks: {},
          field: field
        });
        index += 1;
      }

      (form.fields || []).forEach(function (field) { take(field, false); });
      (form.hiddenFields || []).forEach(function (field) { take(field, true); });
      buckets.forEach(function (bucket) {
        if (bucket.rows.length) result.push(bucket);
      });
    });
    return result;
  }

  function enrichRow(row, writeup) {
    var fills = (writeup && writeup.fills) || {};
    var rules = (writeup && writeup.rules) || {};
    var fill = Object.assign({}, fills[row.index] || {});
    if (!fill.note && rules[row.index]) fill.note = rules[row.index];
    if (typeof FormWriteup !== "undefined" && FormWriteup.mergeIntoRow) {
      return FormWriteup.mergeIntoRow(row, fill).row;
    }
    // 无 FormWriteup 时至少挂上 note
    var next = Object.assign({}, row, { marks: Object.assign({}, row.marks || {}) });
    var note = noteText(fill.note || rules[row.index] || "");
    if (note) {
      next.note = note;
      next.marks.note = true;
    }
    return next;
  }

  function sections(extraction, writeup) {
    return baseSections(extraction).map(function (section) {
      return {
        title: section.title,
        hidden: section.hidden,
        rows: section.rows.map(function (row) { return enrichRow(row, writeup); })
      };
    });
  }

  function rows(extraction, writeup) {
    var list = [];
    sections(extraction, writeup).forEach(function (section) {
      section.rows.forEach(function (row) { list.push(row); });
    });
    return list;
  }

  function markedCell(text, isAi) {
    text = String(text || "").trim();
    if (!text) return "";
    if (!isAi) return text;
    if (text.indexOf("AI补全") !== -1) return text;
    return text + " 〔AI补全〕";
  }

  function looksLikeFluff(text) {
    if (!text) return true;
    // 半截定语、复述字段名、空泛套话：宁可不展示
    if (/的$/.test(text) && text.length <= 16) return true;
    if (/^(该|此|本)?(字段|表单项|控件)/.test(text) && text.length <= 16) return true;
    if (/^(用于|用来|表示|填写|输入|选择).{0,8}$/.test(text)) return true;
    // 「该单位到场」「我方主宾」这类过短、几乎只在复述名称的碎片
    if (text.length <= 8 && !/(与|和|或|对应|区分|影响|配合|一起|不要|用于|用来|区别|不是|而是)/.test(text)) return true;
    return false;
  }

  function noteText(remark) {
    var text = String(remark || "").trim();
    if (!text) return "";
    text = text.replace(/^AI\s*猜测[:：]\s*/i, "");
    text = text.replace(/^AI理解[:：]\s*/i, "");
    // 只取第一段，去掉堆叠的多条猜测，但不要按逗号切成半截
    text = text.split(/\n/)[0].trim();
    if (!text || text === "—" || text === "-" || text === "无" || text === "无补充") return "";
    var clause = text.split(/[。；;！!？?]/)[0].trim();
    if (clause) text = clause;
    if (looksLikeFluff(text)) return "";
    // 完整一句可以稍长；只在异常冗长时收尾，避免再切成 20 字废话
    if (text.length > 80) text = text.slice(0, 80) + "…";
    return text;
  }

  function escapeCell(value) {
    return String(value || "")
      .replace(/\r\n/g, "\n")
      .replace(/\|/g, "\\|")
      .replace(/\n+/g, "<br>");
  }

  function markdown(extraction, writeupOrRemarks) {
    var writeup = writeupOrRemarks;
    if (writeupOrRemarks && !writeupOrRemarks.fills && !writeupOrRemarks.rules && typeof writeupOrRemarks === "object") {
      // 兼容旧调用：第二个参数是 { index: note }
      var keys = Object.keys(writeupOrRemarks);
      var looksLikeNotesMap = keys.length && keys.every(function (k) { return /^\d+$/.test(k); });
      if (looksLikeNotesMap) writeup = { rules: writeupOrRemarks, fills: {} };
    }
    var page = (extraction && extraction.page) || {};
    var lines = ["# " + (page.title || "表单规则"), ""];
    if (page.url) lines.push(page.url, "");
    lines.push("带「〔AI补全〕」的格子是模型根据上下文补的缺口，不是页面 DOM 原文。页面已写明的名称、必填、默认值等不会被覆盖。「AI理解」本身就是模型短读，可留空。", "");
    sections(extraction, writeup).forEach(function (section) {
      lines.push("## " + section.title, "");
      lines.push("| " + HEADERS.join(" | ") + " |");
      lines.push("| " + HEADERS.map(function () { return "---"; }).join(" | ") + " |");
      section.rows.forEach(function (row) {
        var marks = row.marks || {};
        var note = row.note || noteText(writeup && writeup.rules && writeup.rules[row.index]);
        var cells = [
          markedCell(row.name, marks.name),
          row.id,
          row.type,
          row.required,
          row.defaultValue,
          markedCell(row.valueSource, marks.valueSource),
          markedCell(row.exampleFormat, marks.exampleFormat),
          markedCell(row.description, marks.description),
          markedCell(noteText(note), !!note)
        ].map(escapeCell);
        lines.push("| " + cells.join(" | ") + " |");
      });
      lines.push("");
    });
    return lines.join("\n");
  }

  function fileName(extraction, date) {
    var page = (extraction && extraction.page) || {};
    var hostMatch = /^https?:\/\/([^/?#]+)/i.exec(page.url || "");
    var host = hostMatch ? hostMatch[1] : "";
    var slug = host || page.title || "页面";
    slug = String(slug).replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    if (!slug) slug = "页面";
    if (slug.length > 40) slug = slug.slice(0, 40);
    var day = date || new Date();
    var y = day.getFullYear();
    var m = String(day.getMonth() + 1).padStart(2, "0");
    var d = String(day.getDate()).padStart(2, "0");
    return "表单规则-" + slug + "-" + y + "-" + m + "-" + d + ".md";
  }

  return {
    HEADERS: HEADERS,
    sections: sections,
    rows: rows,
    noteText: noteText,
    markedCell: markedCell,
    markdown: markdown,
    fileName: fileName,
    defaultValueText: defaultValueText,
    valueSourceText: valueSourceText,
    exampleFormatText: exampleFormatText
  };
})();

if (typeof globalThis !== "undefined") globalThis.FormTable = FormTable;
