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

  /**
   * 字段说明只留给梳理业务有用的话。
   * 名称怎么对上的、星号是怎么画的、autocomplete=off、单独一个「至」，都不写。
   * 必填已经在「是否必填」列，这里不再重复。
   */
  function noiseHint(text) {
    var value = String(text || "").replace(/\s+/g, " ").trim();
    if (!value) return true;
    if (value.length <= 1) return true;
    if (/^(至|到|~|～|—|–|-|\/|\*|＊|·|、|和|与|及|off|on|none|auto|必填|选填|可选|必选)$/i.test(value)) return true;
    if (/^[*\s＊·•.。,，、:：;；~\-—–\/]+$/.test(value)) return true;
    if (/css|伪元素|::before|::after|数据属性|样式类|aria-|display\s*:|visibility|opacity|html\s*校验|虚拟滚动|未渲染|标明必填|含必填标记|必填标记|必填星号/i.test(value)) return true;
    if (/名称来自|表单项标签|占位符区分|自动填充/.test(value)) return true;
    return false;
  }

  function plainHelpText(field, item) {
    if (!item) return "";
    var source = item.source || "";
    if (source === "名称来源" || source === "可见性" || source === "选项") return "";
    var text = String(item.text || "").replace(/\s+/g, " ").trim();
    if (!text) return "";
    if (/可动态增行|添加行控件/.test(text)) return "可以继续添加行";
    if (/动态增行/.test(text)) return "可以添加多行，这里只列出当前已有的行";
    if (/富文本|代码编辑器|编辑器框架/.test(text)) return "富文本，不读取正文";
    text = text.replace(/[；;]\s*未读取已填内容/g, "").trim();
    var label = String(field.label || "").trim();
    var placeholder = String(field.placeholder || "").trim();
    if (text === label || text === placeholder) return "";
    if (noiseHint(text)) return "";
    return text;
  }

  function pushUnique(parts, text) {
    text = String(text || "").replace(/\s+/g, " ").trim();
    if (!text || parts.indexOf(text) !== -1) return;
    parts.push(text);
  }

  function description(field) {
    var parts = [];
    if (field.constraints && field.constraints.multiple && field.kind !== "select") {
      pushUnique(parts, "可多选");
    }

    if (field.options && field.options.length) {
      pushUnique(parts, "选项：" + joinOptions(field.options, field.optionsOmitted));
      if (field.optionsPossiblyIncomplete) pushUnique(parts, "只列出页面上已经显示的选项");
    } else if (field.optionSource === "remote" || field.remoteSelect) {
      if (field.optionSourceUrl) pushUnique(parts, "接口：" + field.optionSourceUrl);
      pushUnique(parts, "选项尚未加载");
    } else if (field.optionSource === "static" || field.staticOptionsPending) {
      pushUnique(parts, "选项当前未展开");
    } else if (field.optionsNotRendered) {
      pushUnique(parts, "页面上还没有选项");
    } else if (field.optionsOmitted) {
      pushUnique(parts, "选项过多，有 " + field.optionsOmitted + " 项没有列全");
    }

    if (field.suggestions && field.suggestions.length) {
      pushUnique(parts, "可参考：" + field.suggestions.map(function (item) {
        return item.label || item.value;
      }).join("、"));
    }
    (field.help || []).forEach(function (item) {
      pushUnique(parts, plainHelpText(field, item));
    });
    if (field.disabled) pushUnique(parts, "已禁用");
    if (field.readOnly) pushUnique(parts, "只读");
    if (field.inInactivePanel) {
      pushUnique(parts, "当前在未打开的页签或折叠里");
    } else if (field.hidden || field.unrendered) {
      pushUnique(parts, "当前隐藏，可能为条件显示");
    }
    return parts.join("；");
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
    var seenRows = {};
    (extraction && extraction.forms || []).forEach(function (form) {
      var buckets = [];
      var map = {};

      function take(field, hiddenSection) {
        var title = sectionTitleFor(form, field, hiddenSection);
        var legend = String((field && field.legend) || "").trim();
        var key = (hiddenSection ? "hidden:" : "visible:") + (legend ? "legend:" + legend : "form:" + (formTitle(form) || "none"));
        var identifier = fieldIdentifier(field);
        // 同源 iframe 里各渲染一份的同一表单（常见于后台列表页），只留第一次出现的字段。
        if (identifier) {
          var rowKey = (hiddenSection ? "h|" : "v|") + title + "|" + identifier + "|" + kindLabel(field);
          if (seenRows[rowKey]) return;
          seenRows[rowKey] = 1;
        }
        if (!map[key]) {
          map[key] = { title: title, rows: [], hidden: !!hiddenSection };
          buckets.push(map[key]);
        }
        map[key].rows.push({
          index: index,
          name: fieldName(field),
          id: identifier,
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
