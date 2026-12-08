/**
 * 「导出前端」用的只读采集。
 *
 * 会被侧栏用 chrome.scripting.executeScript 注进当前页，也会被测试直接调用。
 * 不改页面上的表单值。调用方若要截长图，会暂时滚动窗口，截完再滚回去。
 *
 * 目标是让助手看到表单及其外层标题/卡片的真实 DOM，不是做离线整站镜像。
 */
function captureDebugDom(rootDocument) {
  "use strict";

  var doc = rootDocument || (typeof document !== "undefined" ? document : null);
  if (!doc || !doc.body) {
    return { ok: false, message: "当前页没有找到表单，未导出。请打开带表单的页面后再试。" };
  }

  var MAX_REGION = 420000;
  var MAX_HTML = 700000;
  var IGNORE_TYPE = { button: 1, submit: 1, reset: 1, image: 1 };

  function tagName(el) {
    return String((el && el.tagName) || "").toUpperCase();
  }

  function classText(el) {
    if (!el) return "";
    var raw = el.className;
    if (raw == null) return "";
    return String(raw.baseVal != null ? raw.baseVal : raw);
  }

  function isControl(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = tagName(el);
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
      var type = String(el.getAttribute("type") || "text").toLowerCase();
      return !IGNORE_TYPE[type];
    }
    var editable = el.getAttribute && el.getAttribute("contenteditable");
    return editable === "" || editable === "true";
  }

  function secretName(el) {
    var blob = ((el.getAttribute && el.getAttribute("name")) || "") + " " + (el.id || "") + " " +
      ((el.getAttribute && el.getAttribute("autocomplete")) || "");
    return /csrf|token|secret|password|passwd|api[_-]?key|honeypot|trap/i.test(blob);
  }

  function outerSize(el) {
    try {
      return String(el && el.outerHTML || "").length;
    } catch (err) {
      return 900000000;
    }
  }

  function looksLikeSection(el) {
    if (!el || !el.matches) return false;
    try {
      return el.matches([
        "form",
        "[role='dialog']",
        ".el-dialog",
        ".el-drawer",
        ".el-card",
        ".ant-modal",
        ".ant-drawer",
        ".ant-card",
        ".el-collapse",
        ".el-collapse-item",
        "[class*='dialog']",
        "[class*='drawer']",
        "[class*='card']",
        "[class*='section']",
        "[class*='block']",
        "[class*='panel']"
      ].join(", "));
    } catch (err) {
      return false;
    }
  }

  function hasHeading(el) {
    if (!el || !el.querySelector) return false;
    try {
      return !!el.querySelector([
        "h1", "h2", "h3", "h4", "h5", "h6",
        "legend",
        ".el-dialog__title",
        ".el-card__header",
        ".el-collapse-item__header",
        ".el-divider__text",
        ".ant-divider-inner-text",
        ".title",
        ".title-bar",
        "[class*='title']",
        "[class*='header']"
      ].join(", "));
    } catch (err) {
      return false;
    }
  }

  // 从控件或 form 往上收，尽量把标题、卡片头一起带上，但不要整页爬走。
  function expandRegion(start) {
    var chosen = start;
    var node = start;
    var hops = 0;
    while (node && node.parentElement && hops < 10) {
      var parent = node.parentElement;
      if (tagName(parent) === "BODY" || tagName(parent) === "HTML") break;
      if (outerSize(parent) > MAX_REGION) break;
      chosen = parent;
      node = parent;
      hops += 1;
      if (hasHeading(chosen) && looksLikeSection(chosen)) {
        var outer = chosen.parentElement;
        if (outer && tagName(outer) !== "BODY" && tagName(outer) !== "HTML" &&
            looksLikeSection(outer) && outerSize(outer) <= MAX_REGION) {
          chosen = outer;
        }
        break;
      }
    }
    return chosen;
  }

  function scrub(root) {
    if (!root || !root.querySelectorAll) return;
    var nodes = [root].concat(Array.prototype.slice.call(root.querySelectorAll("*")));
    nodes.forEach(function (el) {
      var tag = tagName(el);
      if (tag === "SCRIPT") {
        el.textContent = "";
        return;
      }
      if (tag === "STYLE" && (el.textContent || "").length > 20000) {
        el.textContent = "/* 样式过长，已截断 */";
        return;
      }
      if (tag === "IMG" || tag === "SOURCE") {
        var src = el.getAttribute("src") || "";
        if (src.indexOf("data:") === 0 && src.length > 2000) el.setAttribute("src", "");
      }
      if (tag === "INPUT") {
        var type = String(el.getAttribute("type") || "text").toLowerCase();
        if (type === "password" || ((type === "hidden" || type === "text") && secretName(el))) {
          el.setAttribute("value", "");
        }
      }
      if (tag === "TEXTAREA" && secretName(el)) el.textContent = "";
    });
  }

  function serialize(el) {
    var clone = el.cloneNode(true);
    scrub(clone);
    return clone.outerHTML || "";
  }

  function preamble(region) {
    var nodes = [];
    var prev = region.previousElementSibling;
    var guard = 0;
    while (prev && guard < 4 && nodes.length < 2) {
      if (prev.querySelector && prev.querySelector("input, textarea, select, form")) break;
      var text = String(prev.textContent || "").replace(/\s+/g, " ").trim();
      var tag = tagName(prev);
      var heading = /^H[1-6]$/.test(tag) || /title|header|divider/i.test(classText(prev));
      if (heading && text && text.length <= 80) nodes.unshift(prev);
      else if (text.length > 120) break;
      prev = prev.previousElementSibling;
      guard += 1;
    }
    return nodes;
  }

  var view = doc.defaultView || (typeof window !== "undefined" ? window : null);
  try {

  // 和 extractFormFields 一样：主文档、同源 iframe（含 srcdoc）里的表单都要导出。
  function collectDocs(top) {
    var list = [{ doc: top, frame: null, path: [] }];
    var blocked = 0;
    function visit(root, depth, path) {
      if (depth >= 3 || !root.querySelectorAll) return;
      var frames = root.querySelectorAll("iframe, frame");
      Array.prototype.forEach.call(frames, function (frame, index) {
        var childPath = path.concat(index);
        var child = null;
        try { child = frame.contentDocument; } catch (err) { child = null; }
        var srcdoc = "";
        try { srcdoc = frame.getAttribute("srcdoc") || ""; } catch (err) { srcdoc = ""; }
        var hasControls = false;
        try {
          hasControls = !!(child && child.querySelector &&
            child.querySelector("input, textarea, select, [contenteditable='true']"));
        } catch (err) { hasControls = false; }
        // 文档里还没有渲染控件、但 srcdoc 本身带控件时，退回解析 srcdoc。
        if (!hasControls && srcdoc && typeof DOMParser !== "undefined") {
          try {
            var parsed = new DOMParser().parseFromString(srcdoc, "text/html");
            if (parsed && parsed.body &&
                parsed.querySelector("input, textarea, select, [contenteditable='true']")) {
              list.push({ doc: parsed, frame: frame, path: childPath, synthetic: true });
              return;
            }
          } catch (err) {}
        }
        // 有文档就继续往下走，里面的嵌套框架还可能有表单。
        if (child && child.body) {
          list.push({ doc: child, frame: frame, path: childPath });
          visit(child, depth + 1, childPath);
          return;
        }
        blocked += 1;
      });
    }
    visit(top, 0, []);
    return { docs: list, blocked: blocked };
  }

  // 文档本身 + 打开的影子根，扫描范围与 extractFormFields 一致。
  function scanRoots(top) {
    var roots = [top];
    var stack = [top];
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

  function controlsIn(target) {
    var found = [];
    scanRoots(target).forEach(function (root) {
      if (!root.querySelectorAll) return;
      Array.prototype.forEach.call(root.querySelectorAll("input, textarea, select, [contenteditable=''], [contenteditable='true']"), function (el) {
        if (isControl(el) && found.indexOf(el) === -1) found.push(el);
      });
    });
    return found;
  }

  // 把文档内坐标换算到顶层文档坐标（含 iframe 的偏移和各级滚动）。
  function docOffset(target) {
    var dx = 0;
    var dy = 0;
    var current = target;
    var guard = 0;
    while (current && guard < 4) {
      guard += 1;
      var win = current.defaultView;
      if (win) {
        dx += win.scrollX || 0;
        dy += win.scrollY || 0;
      }
      var frameEl = null;
      try { frameEl = win && win.frameElement; } catch (err) { frameEl = null; }
      if (!frameEl) break;
      var rect = { top: 0, left: 0 };
      try { rect = frameEl.getBoundingClientRect(); } catch (err) {}
      dx += rect.left;
      dy += rect.top;
      current = frameEl.ownerDocument;
    }
    return { x: dx, y: dy };
  }

  function rectInTop(el, target) {
    var rect = null;
    try { rect = el.getBoundingClientRect(); } catch (err) { rect = null; }
    if (!rect) return null;
    var offset = docOffset(target);
    return {
      top: rect.top + offset.y,
      left: rect.left + offset.x,
      right: rect.left + offset.x + rect.width,
      bottom: rect.top + offset.y + rect.height
    };
  }

  // iframe 内部无法靠顶层滚动展开，长图只能覆盖外层看得见的那一块。
  function frameBox(frame) {
    var box = rectInTop(frame, frame.ownerDocument);
    if (!box) return null;
    var visibleH = 0;
    var visibleW = 0;
    try {
      visibleH = frame.clientHeight || 0;
      visibleW = frame.clientWidth || 0;
    } catch (err) { visibleH = 0; visibleW = 0; }
    if (visibleH > 1) box.bottom = Math.min(box.bottom, box.top + visibleH);
    if (visibleW > 1) box.right = Math.min(box.right, box.left + visibleW);
    return box;
  }

  function frameLabel(frame) {
    var src = "";
    try { src = frame.getAttribute("src") || frame.getAttribute("name") || ""; } catch (err) { src = ""; }
    src = String(src).replace(/\s+/g, " ").trim();
    if (src.indexOf("data:") === 0) src = "srcdoc";
    if (src.length > 120) src = src.slice(0, 120) + "…";
    return src;
  }

  function dedupeRegions(seeds) {
    var regions = [];
    seeds.forEach(function (seed) {
      var region = expandRegion(seed);
      var dominated = false;
      for (var i = 0; i < regions.length; i += 1) {
        if (regions[i] === region || (regions[i].contains && regions[i].contains(region))) {
          dominated = true;
          break;
        }
        if (region.contains && region.contains(regions[i])) {
          regions[i] = region;
          dominated = true;
          break;
        }
      }
      if (!dominated) regions.push(region);
    });
    return regions.filter(function (region, index) {
      return !regions.some(function (other, otherIndex) {
        return otherIndex !== index && other !== region && other.contains && other.contains(region);
      });
    });
  }

  var scanned = collectDocs(doc);
  var groups = [];
  scanned.docs.forEach(function (item) {
    var controls = controlsIn(item.doc);
    if (!controls.length) return;
    var seeds = [];
    controls.forEach(function (el) {
      var host = null;
      try {
        host = el.closest("form, .el-form, .ant-form, .n-form, .arco-form, .ivu-form, .van-form, .layui-form");
      } catch (err) { host = null; }
      if (!host) host = el.parentElement || el;
      if (seeds.indexOf(host) === -1) seeds.push(host);
    });
    groups.push({
      doc: item.doc,
      frame: item.frame,
      path: item.path || [],
      synthetic: !!item.synthetic,
      regions: dedupeRegions(seeds)
    });
  });

  if (!groups.length) {
    var missing = scanned.blocked
      ? "当前页没有找到表单，未导出。表单可能在 " + scanned.blocked + " 个跨域 iframe 里，扩展读不到。"
      : "当前页没有找到表单，未导出。请打开带表单的页面后再试。";
    return { ok: false, message: missing };
  }

  var usedFrame = groups.some(function (group) { return !!group.frame; });
  var parts = [];
  var notes = [
    "HTML 是表单所在区域及其外层标题/卡片的 outerHTML，不是整站镜像。",
    "密码、以及名称里带 csrf/token/secret 的输入值已清空。",
    "同源 iframe 的内部结构已包含在这份 HTML 里；跨域 iframe 和封闭 Shadow DOM 读不到。"
  ];
  if (scanned.blocked) notes.push("有 " + scanned.blocked + " 个跨域 iframe 读不到，未包含在 HTML 里。");
  if (usedFrame) notes.push("表单在 iframe 内：HTML 含其内部结构，长图会滚动框架内部再分段（最多 8 屏）。");

  var htmlBudget = MAX_HTML;
  var regionIndex = 0;
  groups.forEach(function (group) {
    group.regions.forEach(function (region) {
      regionIndex += 1;
      var chunks = preamble(region).map(serialize);
      chunks.push(serialize(region));
      var piece = chunks.join("\n");
      if (piece.length > htmlBudget) {
        piece = piece.slice(0, htmlBudget) + "\n<!-- 区域 HTML 过长，已截断 -->";
        notes.push("第 " + regionIndex + " 块 HTML 过长，已截断。");
        htmlBudget = 0;
      } else {
        htmlBudget -= piece.length;
      }
      var label = tagName(region).toLowerCase();
      var id = region.id ? "#" + region.id : "";
      var cls = classText(region).split(/\s+/).filter(Boolean).slice(0, 3).join(".");
      if (cls) label += "." + cls;
      var where = "";
      if (group.frame) {
        var src = frameLabel(group.frame);
        where = "（iframe" + (src ? "：" + src : "") + "）";
      }
      var commentText = String(label + id + where).replace(/--/g, "- -");
      parts.push("<!-- 区域 " + regionIndex + "：" + commentText + " -->\n" + piece);
    });
  });

  var union = null;
  var regionsUnion = null;
  function addBox(target, box) {
    if (!box) return target;
    if (!(box.right - box.left > 1) || !(box.bottom - box.top > 1)) return target;
    if (!target) return { top: box.top, left: box.left, right: box.right, bottom: box.bottom };
    target.top = Math.min(target.top, box.top);
    target.left = Math.min(target.left, box.left);
    target.right = Math.max(target.right, box.right);
    target.bottom = Math.max(target.bottom, box.bottom);
    return target;
  }
  groups.forEach(function (group) {
    if (group.frame) {
      union = addBox(union, frameBox(group.frame));
      return;
    }
    group.regions.forEach(function (region) {
      var rect = rectInTop(region, doc);
      if (!rect) return;
      union = addBox(union, rect);
      regionsUnion = addBox(regionsUnion, rect);
    });
  });

  // iframe 里的表单没法靠窗口滚动展开，长图要单独滚框架内部的内容。
  // 用「框架下标路径」记住位置，嵌套框架也能滚。
  var framesInfo = [];
  groups.forEach(function (group) {
    if (!group.frame || !group.path || !group.path.length) return;
    if (group.synthetic) return;
    var key = group.path.join("-");
    if (framesInfo.some(function (item) { return item.key === key; })) return;
    var frameRect = frameBox(group.frame);
    if (!frameRect) return;
    var scroller = null;
    try { scroller = findFormScroller(group.doc); } catch (err) { scroller = null; }
    framesInfo.push({
      key: key,
      path: group.path.slice(),
      box: {
        top: frameRect.top,
        left: frameRect.left,
        width: Math.max(1, frameRect.right - frameRect.left),
        height: Math.max(1, frameRect.bottom - frameRect.top)
      },
      inner: scroller ? {
        scrollHeight: scroller.scrollHeight || 0,
        clientHeight: scroller.clientHeight || 0,
        scrollTop: scroller.scrollTop || 0
      } : { scrollHeight: 0, clientHeight: 0, scrollTop: 0 }
    });
  });

  var overlay = 0;
  try {
    var probeX = Math.max(8, Math.floor(((view && view.innerWidth) || 0) / 2));
    var stack = doc.elementsFromPoint ? doc.elementsFromPoint(probeX, 1) : [];
    Array.prototype.forEach.call(stack || [], function (el) {
      var style = view && view.getComputedStyle ? view.getComputedStyle(el) : null;
      if (!style || (style.position !== "fixed" && style.position !== "sticky")) return;
      var rect = el.getBoundingClientRect();
      if (rect.top <= 1 && rect.bottom > overlay && rect.bottom < ((view && view.innerHeight) || 800) * 0.35) {
        overlay = rect.bottom;
      }
    });
  } catch (err) { overlay = 0; }

  var pageUrl = "";
  try {
    var url = new URL(doc.location.href);
    pageUrl = url.origin + url.pathname;
  } catch (err) { pageUrl = ""; }

  var box = null;
  if (union) {
    box = {
      top: union.top,
      left: union.left,
      width: Math.max(1, union.right - union.left),
      height: Math.max(1, union.bottom - union.top)
    };
  } else {
    notes.push("表单区域当前没有可见尺寸（可能被收起），长图可能为空，HTML 仍在。");
  }

  return {
    ok: true,
    hasForm: true,
    page: { title: String(doc.title || "").slice(0, 80), url: pageUrl },
    html: parts.join("\n\n"),
    notes: notes,
    box: box,
    regionsBox: regionsUnion ? {
      top: regionsUnion.top,
      left: regionsUnion.left,
      width: Math.max(1, regionsUnion.right - regionsUnion.left),
      height: Math.max(1, regionsUnion.bottom - regionsUnion.top)
    } : null,
    frames: framesInfo,
    overlay: Math.round(overlay || 0),
    viewport: {
      width: (view && view.innerWidth) || 0,
      height: (view && view.innerHeight) || 0,
      scrollX: (view && view.scrollX) || 0,
      scrollY: (view && view.scrollY) || 0,
      pageWidth: Math.max(doc.documentElement.scrollWidth || 0, doc.body.scrollWidth || 0),
      pageHeight: Math.max(doc.documentElement.scrollHeight || 0, doc.body.scrollHeight || 0),
      devicePixelRatio: (view && view.devicePixelRatio) || 1
    }
  };
  } catch (err) {
    return {
      ok: false,
      message: "读取页面结构失败：" + ((err && err.message) || "未知错误") + "。未导出。"
    };
  }
}

/** iframe 内部的可滚动容器：文档本身优先，其次是 overflow 为 auto/scroll 的容器。 */
function findFormScroller(target) {
  var root = null;
  try {
    root = target.scrollingElement || target.documentElement || target.body;
  } catch (err) { root = null; }
  if (root && root.scrollHeight > root.clientHeight + 4) return root;
  var view = null;
  try { view = target.defaultView; } catch (err) { view = null; }
  if (!view || !target.querySelectorAll) return root;
  var all = target.querySelectorAll("div, section, main, article");
  for (var i = 0; i < all.length; i += 1) {
    var el = all[i];
    if (el.scrollHeight <= el.clientHeight + 4) continue;
    var style = null;
    try { style = view.getComputedStyle(el); } catch (err) { style = null; }
    if (style && /(auto|scroll)/.test(style.overflowY)) return el;
  }
  return root;
}

/**
 * 长图分段时滚动 iframe 自己的内容。
 * path 是「框架下标路径」，嵌套框架按 [0, 2] 这样走。
 * 顶层文档的窗口滚动由侧栏的 scrollPageTo 负责，这里只管框架内部。
 */
function scrollFormFrame(pos) {
  var path = (pos && pos.path) || [];
  var doc = document;
  var frame = null;
  for (var i = 0; i < path.length; i += 1) {
    var frames = doc.querySelectorAll("iframe, frame");
    frame = frames[path[i]];
    if (!frame) return null;
    var next = null;
    try { next = frame.contentDocument; } catch (err) { next = null; }
    if (!next || !next.body) return null;
    doc = next;
  }
  if (!frame) return null;
  var scroller = findFormScroller(doc);
  if (!scroller) return null;
  var prev = scroller.scrollTop || 0;
  scroller.scrollTop = (pos && pos.y) || 0;
  return { path: path, prev: prev, applied: scroller.scrollTop || 0 };
}

/** 截完把 iframe 滚回原位，不改动用户看到的位置。 */
function restoreFormFrames(list) {
  (list || []).forEach(function (item) {
    scrollFormFrame({ path: (item && item.path) || [], y: (item && item.y) || 0 });
  });
}

function classifyCapture(pack) {
  if (!pack) return { kind: "error", message: "没有读到页面结构。未导出。" };
  if (pack.ok === false || !pack.hasForm) {
    return { kind: "no-form", message: pack.message || "当前页没有找到表单，未导出。请打开带表单的页面后再试。" };
  }
  if (!pack.html) return { kind: "error", message: "页面上有表单，但没有得到 HTML。未导出。" };
  return { kind: "ok", message: "" };
}

/**
 * 顶层文档里的表单区域：滚窗口，按视口切段。
 * 坐标都是 CSS 像素。第一段含顶部；后面的段避开吸顶栏盖住的那一截（上一张已经截到了）。
 */
function planWindowShots(box, vp, packOverlay, maxShots) {
  vp = vp || {};
  if (!box || !(box.height > 1)) return { shots: [], truncated: false };
  var pad = 12;
  var viewH = vp.height || 800;
  var viewW = vp.width || 1200;
  var pageH = vp.pageHeight || (box.top + box.height + pad);
  var pageW = vp.pageWidth || (box.left + box.width + pad);
  var top = Math.max(0, box.top - pad);
  var bottom = Math.min(pageH, box.top + box.height + pad);
  var left = Math.max(0, box.left - pad);
  var right = Math.min(pageW, box.left + box.width + pad);
  var max = maxShots || 8;
  var overlay = Math.max(0, Math.min(packOverlay || 0, viewH * 0.35));
  var maxScrollY = Math.max(0, pageH - viewH);
  var scrollX = Math.max(0, Math.min(left, Math.max(0, pageW - viewW)));
  var shots = [];
  var cursor = top;
  while (cursor < bottom - 1 && shots.length < max) {
    var scrollY = Math.min(Math.max(0, cursor), maxScrollY);
    var visTop = scrollY;
    var visBottom = scrollY + viewH;
    var sliceTop = Math.max(cursor, visTop);
    if (shots.length && overlay && sliceTop < visTop + overlay) sliceTop = visTop + overlay;
    var sliceBottom = Math.min(bottom, visBottom);
    if (sliceBottom <= sliceTop + 1) break;
    shots.push({
      scrollX: scrollX,
      scrollY: scrollY,
      sliceTop: sliceTop,
      sliceBottom: sliceBottom,
      sliceLeft: left,
      sliceRight: Math.min(right, scrollX + viewW)
    });
    if (sliceBottom >= bottom - 1) break;
    var next = sliceBottom;
    if (next <= cursor) break;
    cursor = next;
    if (scrollY >= maxScrollY - 1 && sliceBottom < bottom - 2) break;
  }
  var covered = shots.length ? shots[shots.length - 1].sliceBottom : top;
  return { shots: shots, truncated: covered < bottom - 2, top: top, bottom: bottom };
}

/**
 * iframe 里的表单：窗口只负责把框架露出来，真正的分段靠滚框架内部的内容。
 * 每段的裁剪高度按「新露出来的那一截」算，避免和上一张重复。
 */
function planFrameShots(frame, vp, budget) {
  vp = vp || {};
  var box = frame && frame.box;
  var inner = (frame && frame.inner) || {};
  var clientH = box ? box.height : 0;
  var scrollH = Math.max(clientH || 0, inner.scrollHeight || 0);
  var maxScroll = Math.max(0, scrollH - clientH);
  if (!box || clientH < 2 || !budget) return { shots: [], truncated: maxScroll > 2 };
  var viewH = vp.height || 800;
  var viewW = vp.width || 1200;
  var pageH = vp.pageHeight || (box.top + box.height);
  var pageW = vp.pageWidth || (box.left + box.width);
  var maxScrollY = Math.max(0, pageH - viewH);
  var scrollY = Math.min(Math.max(0, box.top), maxScrollY);
  var scrollX = Math.min(Math.max(0, box.left), Math.max(0, pageW - viewW));
  var visTop = Math.max(box.top, scrollY);
  var visBottom = Math.min(box.top + box.height, scrollY + viewH);
  var visLeft = Math.max(box.left, scrollX);
  var visRight = Math.min(box.left + box.width, scrollX + viewW);
  if (visBottom - visTop < 2 || visRight - visLeft < 2) return { shots: [], truncated: true };
  var shots = [];
  var covered = 0;
  var offset = 0;
  while (shots.length < budget) {
    var scroll = Math.min(offset, maxScroll);
    var start = scroll + (visTop - box.top);
    var end = Math.min(scroll + (visBottom - box.top), scrollH);
    if (start < covered) start = covered;
    if (end <= start + 1) break;
    shots.push({
      scrollX: scrollX,
      scrollY: scrollY,
      framePath: frame.path,
      frameScroll: scroll,
      sliceTop: box.top + (start - scroll),
      sliceBottom: box.top + (end - scroll),
      sliceLeft: visLeft,
      sliceRight: visRight
    });
    covered = end;
    if (scroll >= maxScroll) break;
    offset += clientH;
  }
  return { shots: shots, truncated: covered < scrollH - 2 };
}

/**
 * 把表单区域拆成若干次「滚到某一位置再截当前视口」的计划。
 * iframe 里的区域按框架自己的滚动高度分段。
 */
function planFormShots(pack, options) {
  var maxShots = (options && options.maxShots) || 8;
  var vp = (pack && pack.viewport) || {};
  var windowBox = pack && (pack.regionsBox !== undefined ? pack.regionsBox : pack.box);
  var windowPlan = planWindowShots(windowBox, vp, pack && pack.overlay, maxShots);
  var shots = windowPlan.shots.slice();
  var truncated = windowPlan.truncated;
  var hasWindowShots = shots.length > 0;
  ((pack && pack.frames) || []).forEach(function (frame) {
    var inner = (frame && frame.inner) || {};
    // 顶层区域已经覆盖了这一块，框架又不能滚动时不必再截一遍。
    if (hasWindowShots && !(inner.scrollHeight > inner.clientHeight + 2)) return;
    if (shots.length >= maxShots) {
      truncated = true;
      return;
    }
    var plan = planFrameShots(frame, vp, maxShots - shots.length);
    if (plan.shots.length) shots = shots.concat(plan.shots);
    if (plan.truncated) truncated = true;
  });
  return {
    shots: shots,
    truncated: truncated,
    top: windowPlan.top,
    bottom: windowPlan.bottom
  };
}

function debugPackStamp(date) {
  var day = date || new Date();
  function pad(n) { return String(n).padStart(2, "0"); }
  return day.getFullYear() + pad(day.getMonth() + 1) + pad(day.getDate()) + "-" + pad(day.getHours()) + pad(day.getMinutes());
}

function debugPackFileName(page, date) {
  // 和 Markdown 一样优先用站点主机名，避免页面标题里的符号把下载文件名弄坏。
  var host = "";
  try {
    if (page && page.url) host = new URL(page.url).host;
  } catch (err) { host = ""; }
  var slug = host || String((page && page.title) || "");
  slug = slug.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (!slug) slug = "page";
  if (slug.length > 40) slug = slug.slice(0, 40);
  return "前端导出-" + slug + "-" + debugPackStamp(date) + ".zip";
}

/** 中文文件名被下载接口拒绝时用的纯英文名。 */
function debugPackAsciiName(date) {
  return "frontend-export-" + debugPackStamp(date) + ".zip";
}

/**
 * 组装 zip 里的文件。没有长图字节时只放 HTML 和说明，并写明原因。
 */
function buildExportFiles(pack, options) {
  options = options || {};
  var notes = ((pack && pack.notes) || []).slice();
  if (options.truncated) notes.push("长图只覆盖了表单区域的前几屏，更下面的部分没有截全。");
  if (options.shotNote) notes.push(options.shotNote);
  var page = (pack && pack.page) || {};
  var readme = [
    "前端导出",
    "页面：" + (page.title || "无标题"),
    "地址：" + (page.url || ""),
    ""
  ].concat(notes).join("\n");
  var files = [
    { name: "readme.txt", data: readme },
    { name: "form.html", data: (pack && pack.html) || "" }
  ];
  if (options.pngBytes && options.pngBytes.length) {
    files.push({ name: "form-long.png", data: options.pngBytes });
  }
  return files;
}

function crc32(bytes) {
  var table = crc32.table;
  if (!table) {
    table = new Uint32Array(256);
    for (var n = 0; n < 256; n += 1) {
      var c = n;
      for (var k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    crc32.table = table;
  }
  var crc = 0xffffffff;
  for (var i = 0; i < bytes.length; i += 1) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(view, offset, value) {
  view.setUint16(offset, value, true);
}

function u32(view, offset, value) {
  view.setUint32(offset, value >>> 0, true);
}

/** 不压缩的 zip，侧栏里即可生成，不必再带压缩库。 */
function buildStoredZip(files) {
  var encoder = new TextEncoder();
  var parts = [];
  var central = [];
  var offset = 0;
  (files || []).forEach(function (file) {
    var nameBytes = encoder.encode(String(file.name || "file"));
    var data = file.data instanceof Uint8Array ? file.data : encoder.encode(String(file.data || ""));
    var crc = crc32(data);
    var local = new Uint8Array(30 + nameBytes.length);
    var view = new DataView(local.buffer);
    u32(view, 0, 0x04034b50);
    u16(view, 4, 20);
    u16(view, 8, 0);
    u32(view, 14, crc);
    u32(view, 18, data.length);
    u32(view, 22, data.length);
    u16(view, 26, nameBytes.length);
    local.set(nameBytes, 30);
    parts.push(local, data);

    var cent = new Uint8Array(46 + nameBytes.length);
    var cv = new DataView(cent.buffer);
    u32(cv, 0, 0x02014b50);
    u16(cv, 4, 20);
    u16(cv, 6, 20);
    u32(cv, 16, crc);
    u32(cv, 20, data.length);
    u32(cv, 24, data.length);
    u16(cv, 28, nameBytes.length);
    u32(cv, 42, offset);
    cent.set(nameBytes, 46);
    central.push(cent);
    offset += local.length + data.length;
  });
  var centralSize = central.reduce(function (sum, item) { return sum + item.length; }, 0);
  var end = new Uint8Array(22);
  var ev = new DataView(end.buffer);
  u32(ev, 0, 0x06054b50);
  u16(ev, 8, central.length);
  u16(ev, 10, central.length);
  u32(ev, 12, centralSize);
  u32(ev, 16, offset);
  var blobs = parts.concat(central, [end]);
  var total = blobs.reduce(function (sum, item) { return sum + item.length; }, 0);
  var out = new Uint8Array(total);
  var cursor = 0;
  blobs.forEach(function (item) {
    out.set(item, cursor);
    cursor += item.length;
  });
  return out;
}
