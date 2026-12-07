/**
 * 把模型回复转成侧栏里的标题、列表和表格。
 * 先转义再插入标签，避免模型文本变成 HTML。
 */
var FormMarkdown = (function () {
  function escapeHtml(text) {
    return String(text || "").replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function inline(raw) {
    var escaped = escapeHtml(raw);
    var pieces = escaped.split(/(`[^`]+`)/g);
    return pieces.map(function (piece) {
      if (piece.charAt(0) === "`" && piece.charAt(piece.length - 1) === "`") {
        return "<code>" + piece.slice(1, -1) + "</code>";
      }
      var withStrong = piece.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      return withStrong.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (_, label, href) {
        return '<a href="' + href + '" target="_blank" rel="noreferrer">' + label + "</a>";
      });
    }).join("");
  }

  function splitCells(line) {
    var t = String(line || "").trim();
    if (!t || t.indexOf("|") === -1) return [];
    if (t.charAt(0) === "|") t = t.slice(1);
    if (t.charAt(t.length - 1) === "|") t = t.slice(0, -1);
    return t.split("|").map(function (cell) { return cell.trim(); });
  }

  function isSeparatorRow(line) {
    var cells = splitCells(line);
    if (!cells.length) return false;
    return cells.every(function (cell) {
      return /^:?-{3,}:?$/.test(String(cell).replace(/\s+/g, ""));
    });
  }

  function isPipeRow(line) {
    var t = String(line || "").trim();
    if (!t || t.indexOf("|") === -1) return false;
    if (/^(#{1,4})\s+/.test(t)) return false;
    return splitCells(t).length >= 1;
  }

  var SEP_CHUNK = /((?:\|\s*:?-{3,}:?\s*)+\|)/;

  function ensurePipes(line) {
    var t = String(line || "").trim();
    if (!t) return t;
    if (t.charAt(0) !== "|") t = "| " + t;
    if (t.charAt(t.length - 1) !== "|") t += " |";
    return t;
  }

  function expandSmashedLine(line) {
    var m = SEP_CHUNK.exec(line);
    if (!m) return null;
    var before = line.slice(0, m.index).trim();
    var after = line.slice(m.index + m[0].length).trim();
    if (!before) return null;
    var header = ensurePipes(before);
    var sep = m[0];
    var colCount = Math.max(splitCells(header).length, splitCells(sep).length, 1);
    var lines = [header, sep];
    if (after) {
      var body = ensurePipes(after);
      var bodyCells = splitCells(body);
      if (bodyCells.length > colCount) {
        var i;
        for (i = 0; i < bodyCells.length; i += colCount) {
          lines.push("| " + bodyCells.slice(i, i + colCount).join(" | ") + " |");
        }
      } else {
        lines.push(body);
      }
    }
    return lines.join("\n");
  }

  function expandSmashedTables(text) {
    return String(text || "").split("\n").map(function (line) {
      var expanded = expandSmashedLine(line);
      return expanded || line;
    }).join("\n");
  }

  function renderTable(headerCells, bodyRows) {
    var wrap = document.createElement("div");
    wrap.className = "chat-table-scroll";
    var table = document.createElement("table");
    table.className = "chat-table";
    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    headerCells.forEach(function (cell) {
      var th = document.createElement("th");
      th.innerHTML = inline(cell);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = document.createElement("tbody");
    bodyRows.forEach(function (cells) {
      var tr = document.createElement("tr");
      var count = Math.max(headerCells.length, cells.length);
      var i;
      for (i = 0; i < count; i += 1) {
        var td = document.createElement("td");
        td.innerHTML = inline(cells[i] || "");
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderInto(container, markdown) {
    container.replaceChildren();
    var lines = expandSmashedTables(String(markdown || "").replace(/\r\n/g, "\n")).split("\n");
    var list = null;
    var listType = "";
    var paragraph = [];
    var i = 0;

    function flushParagraph() {
      if (!paragraph.length) return;
      var p = document.createElement("p");
      p.innerHTML = inline(paragraph.join(" "));
      container.appendChild(p);
      paragraph = [];
    }

    function closeList() {
      list = null;
      listType = "";
    }

    while (i < lines.length) {
      var trimmed = lines[i].trim();
      if (!trimmed) {
        flushParagraph();
        closeList();
        i += 1;
        continue;
      }
      var heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (heading) {
        flushParagraph();
        closeList();
        var level = Math.min(heading[1].length + 1, 4);
        var node = document.createElement("h" + level);
        node.innerHTML = inline(heading[2]);
        container.appendChild(node);
        i += 1;
        continue;
      }
      var next = (i + 1 < lines.length) ? lines[i + 1].trim() : "";
      if (isPipeRow(trimmed) && isSeparatorRow(next)) {
        flushParagraph();
        closeList();
        var headerCells = splitCells(trimmed);
        i += 2;
        var bodyRows = [];
        while (i < lines.length) {
          var row = lines[i].trim();
          if (!row) break;
          if (/^(#{1,4})\s+/.test(row)) break;
          if (/^[-*•]\s+/.test(row) || /^\d+[.)]\s+/.test(row)) break;
          if (!isPipeRow(row) || isSeparatorRow(row)) break;
          bodyRows.push(splitCells(row));
          i += 1;
        }
        container.appendChild(renderTable(headerCells, bodyRows));
        continue;
      }
      var bullet = /^[-*•]\s+(.+)$/.exec(trimmed);
      var ordered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
      if (bullet || ordered) {
        flushParagraph();
        var type = bullet ? "ul" : "ol";
        if (!list || listType !== type) {
          list = document.createElement(type);
          listType = type;
          container.appendChild(list);
        }
        var item = document.createElement("li");
        item.innerHTML = inline((bullet || ordered)[1]);
        list.appendChild(item);
        i += 1;
        continue;
      }
      closeList();
      paragraph.push(trimmed);
      i += 1;
    }
    flushParagraph();
    if (!container.childNodes.length) {
      var empty = document.createElement("p");
      empty.textContent = "模型没有返回可显示的内容。";
      container.appendChild(empty);
    }
  }

  return {
    escapeHtml: escapeHtml,
    renderInto: renderInto,
    expandSmashedTables: expandSmashedTables
  };
})();

if (typeof globalThis !== "undefined") globalThis.FormMarkdown = FormMarkdown;
