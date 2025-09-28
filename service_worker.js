chrome.runtime.onInstalled.addListener(() => {
    // no-op for now; storage migration could live here later
  });
  
  // When the user clicks the toolbar icon, open the side panel to our page.
  chrome.action.onClicked.addListener(async (tab) => {
    if (chrome.sidePanel) {
      await chrome.sidePanel.setOptions({ path: "index.html", enabled: true });
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } else {
      // Fallback: open in a new tab if Side Panel API isn't available.
      chrome.tabs.create({ url: chrome.runtime.getURL("index.html") });
    }
  });
  