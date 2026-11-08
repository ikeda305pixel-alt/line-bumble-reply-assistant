(function () {
  'use strict';

  const DEFAULT_SETTINGS = {
    provider: 'mock',
    geminiApiKey: '',
    openAiApiKey: '',
    tone: 'balanced',
    autoSend: true,
    onlyUnreplied: true
  };

  const providerEl = document.getElementById('provider');
  const geminiRow = document.getElementById('geminiKeyRow');
  const openAiRow = document.getElementById('openAiKeyRow');
  const geminiApiKeyEl = document.getElementById('geminiApiKey');
  const openAiApiKeyEl = document.getElementById('openAiApiKey');
  const toneEl = document.getElementById('tone');
  const autoSendEl = document.getElementById('autoSend');
  const onlyUnrepliedEl = document.getElementById('onlyUnreplied');
  const statusMsgEl = document.getElementById('statusMsg');

  function updateVisibility() {
    const prov = providerEl.value;
    geminiRow.style.display = prov === 'gemini' ? 'flex' : 'none';
    openAiRow.style.display = prov === 'openai' ? 'flex' : 'none';
  }

  function showStatus(text) {
    statusMsgEl.textContent = text;
    setTimeout(() => {
      if (statusMsgEl.textContent === text) {
        statusMsgEl.textContent = '';
      }
    }, 2000);
  }

  function saveSettings() {
    const settings = {
      provider: providerEl.value,
      geminiApiKey: geminiApiKeyEl.value.trim(),
      openAiApiKey: openAiApiKeyEl.value.trim(),
      tone: toneEl.value,
      autoSend: autoSendEl.checked,
      onlyUnreplied: onlyUnrepliedEl.checked
    };

    if (chrome && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.set(settings, () => {
        showStatus('設定を保存しました');
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (chrome && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
        const current = { ...DEFAULT_SETTINGS, ...stored };
        providerEl.value = current.provider;
        geminiApiKeyEl.value = current.geminiApiKey || '';
        openAiApiKeyEl.value = current.openAiApiKey || '';
        toneEl.value = current.tone;
        autoSendEl.checked = Boolean(current.autoSend);
        onlyUnrepliedEl.checked = Boolean(current.onlyUnreplied);
        updateVisibility();
      });
    } else {
      updateVisibility();
    }

    providerEl.addEventListener('change', () => {
      updateVisibility();
      saveSettings();
    });

    toneEl.addEventListener('change', saveSettings);
    autoSendEl.addEventListener('change', saveSettings);
    onlyUnrepliedEl.addEventListener('change', saveSettings);
    geminiApiKeyEl.addEventListener('change', saveSettings);
    openAiApiKeyEl.addEventListener('change', saveSettings);
  });
})();
