/**
 * 通用当前页快照。注入到页面后只读 DOM，不改页面。
 * 覆盖标题、标题层级、可见正文、列表、HTML 表、按钮/链接文案、图片 alt。
 * 精细表单字段请用 extractFormFields()（侧栏按钮与 extract_current_form 共用）；本快照不再做粗粒度表单刮取。
 */
function extractPageSnapshot() {
  "use strict";

  var MAX_JSON = 22000;
  var MAX_TEXT = 320;
  var MAX_HEADINGS = 36;
  var MAX_PARAS = 28;
  var MAX_LIST_ITEMS = 50;
  var MAX_TABLES = 8;
  var MAX_TABLE_ROWS = 12;
  var MAX_TABLE_COLS = 8;
  var MAX_LINKS = 36;
  var MAX_BUTTONS = 36;
  var MAX_IMAGES = 24;

  var notes = [];
  var truncated = false;
  var blockedFrames = 0;

  function normalize(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function clip(text, max) {
    var value = normalize(text);
    if (value.length <= max) return value;
    truncated = true;
    return value.slice(0, max) + "…";
  }

  function ownerDocument(el) {
    return el.ownerDocument || document;
  }

  function computed(el) {
    try {
      var view = ownerDocument(el).defaultView || window;
      return view.getComputedStyle(el);
    } catch (err) {
      return null;
    }
  }

  function layoutUnavailable(doc) {
    var root = doc.documentElement;
    if (!root || typeof root.getClientRects !== "function") return true;
    if (root.getClientRects().length > 0) return false;
    try {
      var style = computed(root);
      return !style || style.display !== "none";
    } catch (err) {
      return true;
    }
  }

  function isHidden(el) {
    if (!el || el.nodeType !== 1) return true;
    var doc = ownerDocument(el);
    if (layoutUnavailable(doc)) {
      var attr = (el.getAttribute("hidden") != null) || el.getAttribute("aria-hidden") === "true";
      var styleAttr = String(el.getAttribute("style") || "");
      if (attr) return true;
      if (/display\s*:\s*none/i.test(styleAttr) || /visibility\s*:\s*hidden/i.test(styleAttr)) return true;
      return false;
    }
    try {
      var style = computed(el);
      if (!style) return false;
      if (style.display === "none" || style.visibility === "hidden") return true;
      if (parseFloat(style.opacity || "1") === 0) return true;
      var rects = el.getClientRects();
      if (!rects || !rects.length) return true;
    } catch (err) {
      return false;
    }
    var node = el;
    while (node) {
      if (node.getAttribute && (node.getAttribute("hidden") != null || node.getAttribute("aria-hidden") === "true")) {
        return true;
      }
      var parent = node.parentElement;
      if (parent) {
        node = parent;
        continue;
      }
      var root = node.getRootNode && node.getRootNode();
      if (root && root.host) {
        node = root.host;
        continue;
      }
      break;
    }
    return false;
  }

  function safeHref(href) {
    var value = normalize(href);
    if (!value) return "";
    if (/^(javascript|data|blob):/i.test(value)) return "";
    if (value.length > 180) {
      truncated = true;
      try {
        var u = new URL(value, location.href);
        return clip(u.origin + u.pathname, 160);
      } catch (err) {
        return clip(value, 160);
      }
    }
    return value;
  }


  function collectFromDocument(doc, bag) {
    if (!doc || !doc.body) return;

    Array.prototype.forEach.call(doc.querySelectorAll("h1,h2,h3,h4,h5,h6"), function (el) {
      if (bag.headings.length >= MAX_HEADINGS) {
        truncated = true;
        return;
      }
      if (isHidden(el)) return;
      var text = clip(el.textContent, 120);
      if (!text) return;
      bag.headings.push({
        level: Number(el.tagName.charAt(1)),
        text: text
      });
    });

    Array.prototype.forEach.call(doc.querySelectorAll("p, article, section, main, [role='main']"), function (el) {
      if (bag.paragraphs.length >= MAX_PARAS) {
        truncated = true;
        return;
      }
      if (isHidden(el)) return;
      if (/^(SCRIPT|STYLE|NOSCRIPT|SVG)$/i.test(el.tagName)) return;
      // Prefer leaf-ish paragraph text; for containers take direct text lightly.
      var text = "";
      if (el.tagName === "P") text = el.textContent;
      else {
        var bits = [];
        Array.prototype.forEach.call(el.childNodes, function (node) {
          if (node.nodeType === 3) bits.push(node.textContent);
        });
        text = bits.join(" ");
      }
      text = clip(text, MAX_TEXT);
      if (!text || text.length < 8) return;
      if (bag.paragraphs.indexOf(text) !== -1) return;
      bag.paragraphs.push(text);
    });

    Array.prototype.forEach.call(doc.querySelectorAll("ul, ol"), function (list) {
      if (bag.lists.length >= 16) {
        truncated = true;
        return;
      }
      if (isHidden(list)) return;
      var items = [];
      Array.prototype.forEach.call(list.querySelectorAll(":scope > li"), function (li) {
        if (items.length + bag.listItemCount >= MAX_LIST_ITEMS) {
          truncated = true;
          return;
        }
        if (isHidden(li)) return;
        var text = clip(li.textContent, 160);
        if (!text) return;
        items.push(text);
        bag.listItemCount += 1;
      });
      if (items.length) {
        bag.lists.push({
          type: list.tagName.toLowerCase(),
          items: items
        });
      }
    });

    Array.prototype.forEach.call(doc.querySelectorAll("table"), function (table) {
      if (bag.tables.length >= MAX_TABLES) {
        truncated = true;
        return;
      }
      if (isHidden(table)) return;
      var headers = [];
      Array.prototype.forEach.call(table.querySelectorAll("thead th, tr:first-child th"), function (th, idx) {
        if (idx >= MAX_TABLE_COLS) return;
        headers.push(clip(th.textContent, 60));
      });
      var rows = [];
      var bodyRows = table.querySelectorAll("tbody tr");
      if (!bodyRows.length) bodyRows = table.querySelectorAll("tr");
      Array.prototype.forEach.call(bodyRows, function (tr, rowIdx) {
        if (rowIdx >= MAX_TABLE_ROWS) {
          truncated = true;
          return;
        }
        if (isHidden(tr)) return;
        var cells = [];
        Array.prototype.forEach.call(tr.querySelectorAll("th, td"), function (td, colIdx) {
          if (colIdx >= MAX_TABLE_COLS) return;
          cells.push(clip(td.textContent, 80));
        });
        if (cells.length) rows.push(cells);
      });
      if (headers.length || rows.length) {
        bag.tables.push({ headers: headers, rows: rows });
      }
    });

    Array.prototype.forEach.call(doc.querySelectorAll("a[href]"), function (a) {
      if (bag.links.length >= MAX_LINKS) {
        truncated = true;
        return;
      }
      if (isHidden(a)) return;
      var text = clip(a.textContent || a.getAttribute("aria-label") || "", 80);
      var href = safeHref(a.getAttribute("href"));
      if (!text && !href) return;
      bag.links.push({ text: text || href, href: href });
    });

    Array.prototype.forEach.call(
      doc.querySelectorAll("button, [role='button'], input[type='button'], input[type='submit'], input[type='reset']"),
      function (btn) {
        if (bag.buttons.length >= MAX_BUTTONS) {
          truncated = true;
          return;
        }
        if (isHidden(btn)) return;
        var text = clip(
          btn.textContent ||
            btn.getAttribute("value") ||
            btn.getAttribute("aria-label") ||
            btn.getAttribute("title") ||
            "",
          80
        );
        if (!text) return;
        if (bag.buttons.indexOf(text) !== -1) return;
        bag.buttons.push(text);
      }
    );

    Array.prototype.forEach.call(doc.querySelectorAll("img"), function (img) {
      if (bag.images.length >= MAX_IMAGES) {
        truncated = true;
        return;
      }
      if (isHidden(img)) return;
      var alt = clip(img.getAttribute("alt") || "", 120);
      if (!alt) return;
      bag.images.push({ alt: alt });
    });

  }

  function walkFrames(doc, depth, docs) {
    if (!doc || depth > 4) return;
    docs.push(doc);
    var frames = [];
    try {
      frames = doc.querySelectorAll("iframe, frame");
    } catch (err) {
      return;
    }
    Array.prototype.forEach.call(frames, function (frame) {
      try {
        var child = frame.contentDocument;
        if (child) walkFrames(child, depth + 1, docs);
        else blockedFrames += 1;
      } catch (err) {
        blockedFrames += 1;
      }
    });
  }

  var docs = [];
  try {
    walkFrames(document, 0, docs);
  } catch (err) {
    docs = [document];
    notes.push("遍历框架时出错，只保留了主文档。");
  }

  var bag = {
    headings: [],
    paragraphs: [],
    lists: [],
    listItemCount: 0,
    tables: [],
    links: [],
    buttons: [],
    images: [],
  };

  var seen = [];
  docs.forEach(function (doc) {
    if (seen.indexOf(doc) !== -1) return;
    seen.push(doc);
    try {
      collectFromDocument(doc, bag);
    } catch (err) {
      notes.push("有一个文档没有读完。");
    }
  });

  // Open shadow roots lightly (closed ones stay unread).
  try {
    var hosts = document.querySelectorAll("*");
    var shadowVisited = 0;
    Array.prototype.forEach.call(hosts, function (host) {
      if (shadowVisited >= 20) return;
      if (!host.shadowRoot) return;
      shadowVisited += 1;
      try {
        collectFromDocument(host.shadowRoot, bag);
      } catch (err) {}
    });
  } catch (err) {}

  if (blockedFrames) {
    notes.push("有 " + blockedFrames + " 个跨域或无法访问的框架没有读取。");
  }
  notes.push("封闭的 Shadow DOM 读不到。");
  notes.push("表单字段请用 extractFormFields / extract_current_form，本快照不含精细表单。");
  if (truncated) notes.push("内容过多，快照已截断以控制长度。");

  var pageUrl = "";
  try {
    pageUrl = location.origin + location.pathname;
  } catch (err) {
    pageUrl = String(location.href || "").split("?")[0].split("#")[0];
  }

  var snapshot = {
    ok: true,
    page: {
      title: clip(document.title || "", 160),
      url: pageUrl
    },
    headings: bag.headings,
    paragraphs: bag.paragraphs,
    lists: bag.lists,
    tables: bag.tables,
    links: bag.links,
    buttons: bag.buttons,
    images: bag.images,
    notes: notes,
    truncated: truncated
  };

  // Trim soft content if JSON too large.
  function sizeOf(obj) {
    try {
      return JSON.stringify(obj).length;
    } catch (err) {
      return MAX_JSON + 1;
    }
  }

  while (sizeOf(snapshot) > MAX_JSON) {
    if (snapshot.links.length > 8) snapshot.links = snapshot.links.slice(0, Math.ceil(snapshot.links.length / 2));
    else if (snapshot.paragraphs.length > 6) snapshot.paragraphs = snapshot.paragraphs.slice(0, Math.ceil(snapshot.paragraphs.length / 2));
    else if (snapshot.lists.length > 2) snapshot.lists = snapshot.lists.slice(0, snapshot.lists.length - 1);
    else if (snapshot.tables.length > 1) snapshot.tables = snapshot.tables.slice(0, snapshot.tables.length - 1);
    else if (snapshot.buttons.length > 6) snapshot.buttons = snapshot.buttons.slice(0, Math.ceil(snapshot.buttons.length / 2));
    else if (snapshot.images.length > 4) snapshot.images = snapshot.images.slice(0, Math.ceil(snapshot.images.length / 2));
    else if (snapshot.headings.length > 8) snapshot.headings = snapshot.headings.slice(0, Math.ceil(snapshot.headings.length / 2));
    else break;
    snapshot.truncated = true;
    if (snapshot.notes.indexOf("内容过多，快照已截断以控制长度。") === -1) {
      snapshot.notes.push("内容过多，快照已截断以控制长度。");
    }
  }

  return snapshot;
}
