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
