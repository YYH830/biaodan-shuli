/**
 * 模型设置页。密钥只进本地存储，输入框默认不回填明文。
 */
(function () {
  var baseInput = document.getElementById("baseUrl");
  var modelInput = document.getElementById("model");
  var keyInput = document.getElementById("apiKey");
  var keyHint = document.getElementById("keyHint");
  var toggleKey = document.getElementById("toggleKey");
  var saveBtn = document.getElementById("saveBtn");
  var testBtn = document.getElementById("testBtn");
  var statusNode = document.getElementById("status");
  var savedKey = "";

  function setStatus(text, tone) {
    statusNode.textContent = text || "";
    statusNode.className = "status" + (tone ? " " + tone : "");
  }

  function load() {
    FormTool.getConfig().then(function (config) {
      config = FormTool.defaultConfig(config);
      baseInput.value = config.apiBaseUrl;
      modelInput.value = config.model;
      savedKey = config.apiKey || "";
      keyInput.value = "";
      if (savedKey) {
        keyHint.textContent = FormTool.keyHint(savedKey) + "。留空不更换。";
      } else {
        keyHint.textContent = "密钥只保存在这台浏览器。";
      }
    });
  }

  function currentConfig() {
    var base = FormTool.parseBaseUrl(baseInput.value);
    var model = modelInput.value.trim();
    var typedKey = keyInput.value.trim();
    var apiKey = typedKey || savedKey;
    if (!model) throw new Error("请填写模型名称。");
    if (!apiKey) throw new Error("请填写 API 密钥。");
    return { apiBaseUrl: base, model: model, apiKey: apiKey };
  }

  toggleKey.addEventListener("click", function () {
    var show = keyInput.type === "password";
    keyInput.type = show ? "text" : "password";
    toggleKey.setAttribute("aria-label", show ? "隐藏密钥" : "显示密钥");
    toggleKey.title = show ? "隐藏密钥" : "显示密钥";
  });

  saveBtn.addEventListener("click", function () {
    var config;
    try {
      config = currentConfig();
    } catch (err) {
      setStatus(err.message, "error");
      return;
    }
    saveBtn.disabled = true;
    FormTool.saveConfig(config).then(function () {
      savedKey = config.apiKey;
      keyInput.value = "";
      keyHint.textContent = FormTool.keyHint(savedKey) + "。留空不更换。";
      setStatus("已保存。", "ok");
    }).catch(function (err) {
      setStatus((err && err.message) || "没有保存。", "error");
    }).finally(function () {
      saveBtn.disabled = false;
    });
  });

  testBtn.addEventListener("click", function () {
    var config;
    try {
      config = currentConfig();
    } catch (err) {
      setStatus(err.message, "error");
      return;
    }
    testBtn.disabled = true;
    setStatus("正在测试…");
    FormTool.testConnection(config).then(function (message) {
      setStatus(message, "ok");
    }).catch(function (err) {
      setStatus((err && err.message) || "连接失败。", "error");
    }).finally(function () {
      testBtn.disabled = false;
    });
  });

  load();
})();
