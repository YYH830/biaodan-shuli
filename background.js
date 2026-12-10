/**
 * 点击工具栏图标时，交给 Chrome 自己的侧栏打开。
 * 侧栏滑出是浏览器原生动画，这里不画浮层，也不做 popup。
 */
function openPanelFromAction() {
  if (!chrome.sidePanel || !chrome.sidePanel.setPanelBehavior) return;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(function (err) {
    console.error("无法把工具栏点击绑定到侧栏", err);
  });
}

openPanelFromAction();
chrome.runtime.onInstalled.addListener(openPanelFromAction);
chrome.runtime.onStartup.addListener(openPanelFromAction);

/**
 * 页面上的提示条点了「打开侧栏」：这里替它开。
 * 仍由那次点击触发，不会自动弹侧栏。
 */
chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || message.type !== "form-hint-open-panel") return false;
  var tabId = sender && sender.tab && sender.tab.id;
  if (tabId == null || !chrome.sidePanel || !chrome.sidePanel.open) {
    sendResponse({ ok: false });
    return false;
  }
  try {
    var opened = chrome.sidePanel.open({ tabId: tabId });
    if (opened && opened.then) {
      opened.then(function () {
        sendResponse({ ok: true });
      }, function (err) {
        sendResponse({ ok: false, error: String((err && err.message) || err) });
      });
    } else {
      sendResponse({ ok: true });
    }
  } catch (err) {
    sendResponse({ ok: false, error: String((err && err.message) || err) });
  }
  return true;
});
