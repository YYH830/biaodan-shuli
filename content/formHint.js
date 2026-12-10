/**
 * 页面上的「可以帮你抓表单」提示条。
 *
 * 每个 http/https 页面加载后扫一次首页和同源 iframe：能读到至少 3 个可填控件时，
 * 右下角浮出一个小提示，点按钮请后台打开侧栏。
 *
 * 只读 DOM，不填表、不点页面按钮、不拦截页面事件；同一来源在同一浏览器会话里只提示一次。
 */
var FormHint = (function () {
  var MIN_FIELDS = 3;
  var HIDE_AFTER_MS = 25000;
  var MAX_DOCS = 10;
  var IGNORE_TYPES = {
    hidden: 1, button: 1, submit: 1, reset: 1, image: 1
  };
  var shown = false;
  var host = null;
  var timer = null;

  function isFillable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = String(el.tagName || "").toUpperCase();
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
      var type = String(el.getAttribute("type") || "text").toLowerCase();
      return !IGNORE_TYPES[type];
    }
    var editable = el.getAttribute && el.getAttribute("contenteditable");
    return editable === "" || editable === "true";
  }

  function isShown(el) {
    try {
      var view = el.ownerDocument && el.ownerDocument.defaultView;
      var style = view && view.getComputedStyle ? view.getComputedStyle(el) : null;
      if (style) {
        if (style.display === "none" || style.visibility === "hidden") return false;
        if (style.opacity === "0") return false;
      }
      var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (rect && (rect.width < 2 || rect.height < 2)) return false;
    } catch (err) {
      return false;
    }
    return true;
  }

  function countIn(doc) {
    if (!doc || !doc.querySelectorAll) return 0;
    var total = 0;
    Array.prototype.forEach.call(doc.querySelectorAll("input, textarea, select, [contenteditable='true']"), function (el) {
      if (!isFillable(el) || !isShown(el)) return;
      total += 1;
    });
    return total;
  }

  /** 首页 + 同源 iframe 里可见可填的控件数量。 */
  function detect(rootDocument) {
    var total = 0;
    var queue = [{ doc: rootDocument || document, depth: 0 }];
    var seen = 0;
    while (queue.length && seen < MAX_DOCS) {
      var item = queue.shift();
      seen += 1;
      total += countIn(item.doc);
      if (item.depth >= 3 || !item.doc.querySelectorAll) continue;
      Array.prototype.forEach.call(item.doc.querySelectorAll("iframe, frame"), function (frame) {
        var child = null;
        try { child = frame.contentDocument; } catch (err) { child = null; }
        if (child && child.body) queue.push({ doc: child, depth: item.depth + 1 });
      });
    }
    return total;
  }

  function storeKey() {
    var origin = "";
    try { origin = location.origin || ""; } catch (err) { origin = ""; }
    return "formHint:" + (origin || "unknown");
  }

  function rememberShown() {
    try {
      if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.session) return;
      var data = {};
      data[storeKey()] = Date.now();
      chrome.storage.session.set(data);
    } catch (err) {}
  }

  function shownRecently(done) {
    try {
      if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.session) {
        done(false);
        return;
      }
      var key = storeKey();
      chrome.storage.session.get(key, function (got) {
        var at = got && got[key];
        done(!!at && Date.now() - at < 12 * 60 * 60 * 1000);
      });
    } catch (err) {
      done(false);
    }
  }

  var CSS = [
    ":host{all:initial}",
    ".card{position:fixed;right:16px;bottom:16px;z-index:2147483647;display:flex;align-items:center;gap:10px;",
    "max-width:min(368px,calc(100vw - 32px));padding:10px 12px;border-radius:12px;background:#fff;color:#123c36;",
    "border:1px solid rgba(15,118,110,.25);box-shadow:0 8px 28px rgba(9,40,36,.18);",
    "font:13px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;",
    "animation:form-hint-in .18s ease-out}",
    ".dot{width:7px;height:7px;border-radius:50%;background:#0f766e;flex:none}",
    ".text{min-width:0}",
    ".title{font-weight:650;font-size:13px;margin:0 0 2px}",
    ".desc{margin:0;color:#5b6b68;font-size:12px;line-height:1.4;text-wrap:balance}",
    ".go{border:0;border-radius:999px;background:#0f766e;color:#fff;font:600 12px/1 inherit;",
    "padding:8px 12px;cursor:pointer;white-space:nowrap;flex:none}",
    ".go:hover{background:#115e56}",
    ".close{border:0;background:transparent;color:#7a8a87;font-size:15px;line-height:1;padding:2px 4px;",
    "cursor:pointer;flex:none}",
    "@media (prefers-color-scheme:dark){.card{background:#16302c;color:#e6f4f1;border-color:rgba(94,234,212,.28)}",
    ".desc{color:#a9bfba}.go{background:#2dd4bf;color:#06312b}.close{color:#8fa5a1}}",
    "@media (prefers-reduced-motion:reduce){.card{animation:none}}",
    "@keyframes form-hint-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}"
  ].join("");

  function hide() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
  }

  function openPanel(card, desc, go) {
    if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) {
      desc.textContent = "点工具栏的扩展图标打开侧栏。";
      go.textContent = "知道了";
      go.addEventListener("click", hide);
      return;
    }
    go.disabled = true;
    chrome.runtime.sendMessage({ type: "form-hint-open-panel" }, function (res) {
      go.disabled = false;
      if (res && res.ok) {
        hide();
        return;
      }
      desc.textContent = "侧栏没打开，点工具栏的扩展图标也可以。";
      go.textContent = "知道了";
      go.addEventListener("click", hide);
    });
  }

  function show(count, options) {
    if (shown) return null;
    shown = true;
    if (!options || options.remember !== false) rememberShown();

    host = document.createElement("div");
    host.setAttribute("data-form-hint", "1");
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    var style = document.createElement("style");
    style.textContent = CSS;
    root.appendChild(style);

    var card = document.createElement("div");
    card.className = "card";
    card.setAttribute("role", "status");

    var dot = document.createElement("span");
    dot.className = "dot";

    var text = document.createElement("div");
    text.className = "text";
    var title = document.createElement("p");
    title.className = "title";
    title.textContent = "表单梳理";
    var desc = document.createElement("p");
    desc.className = "desc";
    desc.textContent = "检测到 " + count + " 个字段，可帮你抓成表格。";
    text.appendChild(title);
    text.appendChild(desc);

    var go = document.createElement("button");
    go.type = "button";
    go.className = "go";
    go.textContent = "打开侧栏";
    go.addEventListener("click", function () { openPanel(card, desc, go); });

    var close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.textContent = "×";
    close.setAttribute("aria-label", "不再提示");
    close.addEventListener("click", hide);

    card.appendChild(dot);
    card.appendChild(text);
    card.appendChild(go);
    card.appendChild(close);
    root.appendChild(card);

    (document.body || document.documentElement).appendChild(host);
    timer = setTimeout(hide, HIDE_AFTER_MS);
    return host;
  }

  return {
    detect: detect,
    show: show,
    hide: hide,
    shownRecently: shownRecently,
    isShown: function () { return !!host; },
    MIN_FIELDS: MIN_FIELDS
  };
})();

if (typeof window !== "undefined" && typeof document !== "undefined" &&
    typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id &&
    !window.__formHintBooted) {
  window.__formHintBooted = true;
  (function boot() {
    if (location.protocol !== "http:" && location.protocol !== "https:") return;

    var done = false;
    var debounce = null;
    function finish() {
      done = true;
      if (debounce) {
        clearTimeout(debounce);
        debounce = null;
      }
    }

    function check() {
      if (done || FormHint.isShown()) return;
      if (document.visibilityState === "hidden") return;
      var count = FormHint.detect(document);
      if (count < FormHint.MIN_FIELDS) return;
      FormHint.show(count);
      finish();
    }

    function start() {
      FormHint.shownRecently(function (recent) {
        if (recent) {
          done = true;
          return;
        }
        check();
      });

      [600, 1800, 4000].forEach(function (ms) {
        setTimeout(check, ms);
      });

      try {
        var observer = new MutationObserver(function () {
          if (done) return;
          if (debounce) clearTimeout(debounce);
          debounce = setTimeout(check, 800);
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        setTimeout(function () {
          try { observer.disconnect(); } catch (err) {}
        }, 20000);
      } catch (err) {}

      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") check();
      });
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start, { once: true });
    } else {
      start();
    }
  })();
}
