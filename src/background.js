/**
 * Background Service Worker for LINE & Bumble Smart Reply Assistant
 * Handles cross-origin requests to Gemini / OpenAI APIs and storage synchronization.
 */
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(['provider', 'tone', 'autoSend'], (stored) => {
    if (!stored.provider) {
      chrome.storage.sync.set({
        provider: 'mock', // Default to Smart Mock engine (no API key required)
        geminiApiKey: '',
        openAiApiKey: '',
        geminiModel: 'gemini-2.5-flash',
        openAiModel: 'gpt-4o-mini',
        tone: 'balanced',
        autoSend: true,
        onlyUnreplied: true
      });
    }
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'PING') {
    sendResponse({ ok: true });
    return true;
  }
  return false;
});
