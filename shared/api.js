/**
 * 模型配置与 OpenAI 兼容接口。
 * 密钥只放在 chrome.storage.local，调用处不要把密钥写进日志或错误文案。
 * 支持可选的 tools / function calling；不支持时由侧栏自行降级。
 */
var FormTool = (function () {
  var STORAGE_KEY = "modelConfig";
  var DEFAULT_API_BASE = "https://api.deepseek.com";
  var DEFAULT_MODEL = "deepseek-flash";

  function defaultConfig(config) {
    config = config || {};
    return {
      apiBaseUrl: config.apiBaseUrl || DEFAULT_API_BASE,
      model: config.model || DEFAULT_MODEL,
      apiKey: config.apiKey || ""
    };
  }

  function normalizeBaseUrl(input) {
    var value = String(input || "").trim().replace(/^['"]+|['"]+$/g, "");
    value = value.replace(/\/+$/, "");
    value = value.replace(/\/chat\/completions$/i, "");
    return value.replace(/\/+$/, "");
  }

  function parseBaseUrl(input) {
    var value = normalizeBaseUrl(input);
    var url;
    try {
      url = new URL(value);
    } catch (err) {
      throw new Error("接口地址不是合法的网址。");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("接口地址只支持 http 或 https。");
    }
    return value;
  }

  function originPattern(input) {
    var url = new URL(parseBaseUrl(input));
    return url.origin + "/*";
  }

  function endpoint(input) {
    return parseBaseUrl(input) + "/chat/completions";
  }

  function redact(text, secret) {
    var value = String(text || "");
    if (!secret) return value;
    return value.split(secret).join("（密钥已隐藏）");
  }

  function isConfigured(config) {
    var merged = defaultConfig(config);
    return !!(merged.apiBaseUrl && merged.model && merged.apiKey);
  }

  function keyHint(apiKey) {
    if (!apiKey) return "尚未保存密钥";
    if (apiKey.length <= 4) return "已保存密钥";
    return "已保存密钥，末四位 " + apiKey.slice(-4);
  }

  function getConfig() {
    return chrome.storage.local.get(STORAGE_KEY).then(function (data) {
      return defaultConfig(data[STORAGE_KEY] || null);
    });
  }

  function saveConfig(config) {
    var stored = {};
    stored[STORAGE_KEY] = {
      apiBaseUrl: config.apiBaseUrl,
      model: config.model,
      apiKey: config.apiKey
    };
    return chrome.storage.local.set(stored);
  }

  function hasOriginPermission(baseUrl) {
    return chrome.permissions.contains({ origins: [originPattern(baseUrl)] });
  }

  function requestOriginPermission(baseUrl) {
    return chrome.permissions.request({ origins: [originPattern(baseUrl)] });
  }

  function messageText(message) {
    if (!message) return "";
    var content = message.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content.map(function (part) {
        if (typeof part === "string") return part;
        return (part && part.text) || "";
      }).join("");
    }
    return "";
  }

  function readError(response, secret) {
    return response.text().then(function (raw) {
      var detail = raw;
      try {
        var data = JSON.parse(raw);
        detail = (data.error && (data.error.message || data.error.code)) || data.message || raw;
      } catch (err) {
        detail = raw;
      }
      detail = redact(detail, secret).slice(0, 400);
      return { status: response.status, detail: detail };
    });
  }

  function statusText(status, detail) {
    if (status === 401 || status === 403) return "密钥被拒绝。请检查 API key 是否正确、是否有权限。";
    if (status === 404) return "找不到接口。请确认地址以服务要求的路径结尾（常见是 /v1），并且提供 /chat/completions。";
    if (status === 429) return "请求太频繁，或额度已用完。稍后再试。";
    if (status >= 500) return "模型服务暂时出错。" + (detail ? " " + detail : "");
    return "模型没有正常返回。" + (detail ? " " + detail : "");
  }

  function toolsUnsupportedDetail(detail) {
    return /tool|function.?call|functions|tools?.?(is|are)?.?(not|un)?supported|unknown.?field.?tools|does not support|不支持.*(工具|函数)|extra.?fields.?not.?permitted|unrecognized.?request.?argument/i.test(
      String(detail || "")
    );
  }

  function postChat(config, body, signal) {
    return fetch(endpoint(config.apiBaseUrl), {
      method: "POST",
      signal: signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + config.apiKey
      },
      body: JSON.stringify(body)
    });
  }

  function normalizeToolCalls(message) {
    var calls = (message && message.tool_calls) || [];
    if ((!calls || !calls.length) && message && message.function_call) {
      calls = [{
        id: "call_fn",
        type: "function",
        function: {
          name: message.function_call.name,
          arguments: message.function_call.arguments || "{}"
        }
      }];
    }
    return (calls || []).map(function (call, index) {
      var fn = call.function || {};
      return {
        id: call.id || ("call_" + index),
        type: "function",
        name: fn.name || "",
        arguments: typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments || {})
      };
    }).filter(function (call) { return !!call.name; });
  }

  /**
   * 有些新模型拒绝 temperature 或 max_tokens。遇到这类 400 时去掉对应字段再试一次。
   * options.tools 存在时走 tool calling；返回 { kind:'text', text } 或 { kind:'tool_calls', message, toolCalls }。
   */
  function complete(config, messages, signal, options) {
    options = options || {};
    var body = {
      model: config.model,
      messages: messages,
      temperature: 0.2
    };
    if (options.tools && options.tools.length) {
      body.tools = options.tools;
      body.tool_choice = options.tool_choice || "auto";
    }

    function once(payload) {
      return postChat(config, payload, signal).then(function (response) {
        if (response.ok) return response.json();
        return readError(response, config.apiKey).then(function (error) {
          var retry = null;
          var detail = error.detail || "";
          if (error.status === 400 && payload.tools && toolsUnsupportedDetail(detail)) {
            var unsupported = new Error("当前接口不支持工具调用。");
            unsupported.code = "tools-unsupported";
            unsupported.status = error.status;
            unsupported.detail = detail;
            throw unsupported;
          }
          if (error.status === 400 && payload.temperature !== undefined && /temperature/i.test(detail)) {
            retry = Object.assign({}, payload);
            delete retry.temperature;
          } else if (error.status === 400 && payload.max_tokens !== undefined && /max_tokens/i.test(detail)) {
            retry = Object.assign({}, payload);
            delete retry.max_tokens;
            retry.max_completion_tokens = payload.max_tokens;
          }
          if (retry) return once(retry);
          var wrapped = new Error(statusText(error.status, error.detail));
          wrapped.status = error.status;
          throw wrapped;
        });
      });
    }

    return once(body).then(function (data) {
      if (data && data.error) {
        var detail = redact(data.error.message || "", config.apiKey);
        if (body.tools && toolsUnsupportedDetail(detail)) {
          var unsupported = new Error("当前接口不支持工具调用。");
          unsupported.code = "tools-unsupported";
          throw unsupported;
        }
        throw new Error(statusText(400, detail));
      }
      var message = data && data.choices && data.choices[0] && data.choices[0].message;
      var toolCalls = normalizeToolCalls(message);
      if (toolCalls.length) {
        return {
          kind: "tool_calls",
          message: message,
          toolCalls: toolCalls,
          text: messageText(message)
        };
      }
      var text = messageText(message);
      if (!text) throw new Error("模型返回了空内容。");
      return { kind: "text", text: text, message: message };
    }).catch(function (err) {
      if (err && err.name === "AbortError") throw err;
      if (err && err.code === "tools-unsupported") throw err;
      if (err && err.status) throw err;
      var message = redact((err && err.message) || "", config.apiKey);
      if (/Failed to fetch|NetworkError|load failed/i.test(message)) {
        throw new Error("连不上接口。请确认地址可以访问，并已允许扩展访问该网站。");
      }
      throw err instanceof Error ? err : new Error(message || "请求失败。");
    });
  }

  function completeText(config, messages, signal) {
    return complete(config, messages, signal).then(function (result) {
      return result.text;
    });
  }

  function testConnection(config, signal) {
    var body = {
      model: config.model,
      messages: [
        { role: "user", content: "请只回复 OK" }
      ],
      max_tokens: 16,
      temperature: 0
    };
    return postChat(config, body, signal).then(function (response) {
      if (!response.ok) {
        return readError(response, config.apiKey).then(function (error) {
          if (error.status === 400 && /max_tokens/i.test(error.detail || "")) {
            var retry = {
              model: config.model,
              messages: body.messages,
              max_completion_tokens: 16
            };
            return postChat(config, retry, signal).then(function (again) {
              if (!again.ok) {
                return readError(again, config.apiKey).then(function (second) {
                  throw new Error(statusText(second.status, second.detail));
                });
              }
              return again.json();
            });
          }
          throw new Error(statusText(error.status, error.detail));
        });
      }
      return response.json();
    }).then(function (data) {
      if (!data) return "已连通。";
      if (data.error) throw new Error(statusText(400, redact(data.error.message || "", config.apiKey)));
      var text = messageText(data.choices && data.choices[0] && data.choices[0].message);
      return text ? "已连通。模型有响应。" : "已连通。模型没有返回正文，但接口可用。";
    }).catch(function (err) {
      if (err && err.name === "AbortError") throw err;
      var message = redact((err && err.message) || "", config.apiKey);
      if (/Failed to fetch|NetworkError|load failed/i.test(message)) {
        throw new Error("连不上接口。若刚保存地址，请先允许扩展访问该网站。");
      }
      throw err instanceof Error ? err : new Error("连接测试失败。");
    });
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    normalizeBaseUrl: normalizeBaseUrl,
    parseBaseUrl: parseBaseUrl,
    originPattern: originPattern,
    endpoint: endpoint,
    redact: redact,
    DEFAULT_API_BASE: DEFAULT_API_BASE,
    DEFAULT_MODEL: DEFAULT_MODEL,
    defaultConfig: defaultConfig,
    isConfigured: isConfigured,
    keyHint: keyHint,
    getConfig: getConfig,
    saveConfig: saveConfig,
    hasOriginPermission: hasOriginPermission,
    requestOriginPermission: requestOriginPermission,
    complete: complete,
    completeText: completeText,
    testConnection: testConnection
  };
})();
