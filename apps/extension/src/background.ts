import { isSupportedUrl } from "./shared/site"

const LOCAL_SERVER_RULE = 1

/** The panel exists only on supported pages; elsewhere the button does nothing. */
async function updatePanel(tabId: number, url: string | undefined) {
  const enabled = isSupportedUrl(url)
  await chrome.sidePanel.setOptions(
    enabled
      ? { tabId, enabled, path: `panel.html?tab=${tabId}` }
      : { tabId, enabled }
  )
}

/**
 * Local model servers such as Ollama refuse requests that carry an extension's
 * Origin. Only the panel's own requests to this Mac are changed.
 */
async function allowLocalServers() {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [LOCAL_SERVER_RULE],
    addRules: [
      {
        id: LOCAL_SERVER_RULE,
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          requestHeaders: [
            {
              header: "origin",
              operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE
            }
          ]
        },
        condition: {
          initiatorDomains: [chrome.runtime.id],
          requestDomains: ["localhost", "127.0.0.1"],
          resourceTypes: [
            chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST
          ]
        }
      }
    ]
  })
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  for (const tab of await chrome.tabs.query({})) {
    if (tab.id !== undefined) await updatePanel(tab.id, tab.url)
  }
  // Service keys are kept here; pages and scripts in them never need it.
  await chrome.storage.local.setAccessLevel({
    accessLevel: "TRUSTED_CONTEXTS"
  })
  await allowLocalServers()
})

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status === "loading" || change.url) {
    await updatePanel(tabId, tab.url)
  }
})
