import { isSupportedUrl } from "./shared/site"

/** The panel exists only on supported pages; elsewhere the button does nothing. */
async function updatePanel(tabId: number, url: string | undefined) {
  const enabled = isSupportedUrl(url)
  await chrome.sidePanel.setOptions(
    enabled
      ? { tabId, enabled, path: `panel.html?tab=${tabId}` }
      : { tabId, enabled }
  )
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  for (const tab of await chrome.tabs.query({})) {
    if (tab.id !== undefined) await updatePanel(tab.id, tab.url)
  }
})

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status === "loading" || change.url) {
    await updatePanel(tabId, tab.url)
  }
})
