/**
 * LINE & Bumble Smart Reply Assistant Content Script
 * - Runs strictly on LINE and Bumble Web domains
 * - Detects unreplied messages and presents 4 smart reply plans
 * - One-click selection auto-inserts and sends the reply
 * - Direct Typing Mode allows instant direct input without interference
 * - Automatic Rate Limit / Cooldown resumption when API quotas or errors clear
 */
(function () {
  'use strict';

  const DomAdapter = globalThis.ChatDomAdapter;
  const LLM = globalThis.SmartReplyLLM;

  if (!DomAdapter || !LLM) return;

  const platform = DomAdapter.detectPlatform(window.location);
  if (!platform) return; // Exit if not LINE or Bumble

  const DEFAULT_SETTINGS = {
    provider: 'mock', // 'gemini' | 'openai' | 'mock'
    geminiApiKey: '',
    openAiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    openAiModel: 'gpt-4o-mini',
    tone: 'balanced',
    autoSend: true,
    onlyUnreplied: true
  };

  let settings = { ...DEFAULT_SETTINGS };
  let currentCandidates = [];
  let lastCheckedPartnerMessage = '';
  let isRateLimited = false;
  let rateLimitResetTime = 0;
  let cooldownTimerId = null;
  let isCollapsed = false;

  let assistantEl = null;
  let bannerTextEl = null;
  let optionsListEl = null;
  let limitBannerEl = null;
  let limitCountdownEl = null;

  function loadSettings(cb) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
        settings = { ...DEFAULT_SETTINGS, ...stored };
        if (cb) cb();
      });

      chrome.storage.onChanged.addListener((changes) => {
        for (const [key, change] of Object.entries(changes)) {
          settings[key] = change.newValue;
        }
        refreshReplyPlans(true);
      });
    } else {
      if (cb) cb();
    }
  }

  function createFloatingUI() {
    if (assistantEl || !document.body) return;

    assistantEl = document.createElement('div');
    assistantEl.id = 'lbra-floating-assistant';

    const isBumble = platform === 'Bumble';
    const themeClass = isBumble ? 'lbra-bumble-theme' : '';

    assistantEl.innerHTML = `
      <div class="lbra-header ${themeClass}">
        <div class="lbra-title-group">
          <span class="lbra-badge">${platform}</span>
          <span class="lbra-title">返信プラン</span>
        </div>
        <div class="lbra-actions">
          <button class="lbra-btn-icon" id="lbra-btn-collapse" title="最小化/展開">▾</button>
        </div>
      </div>
      <div class="lbra-body">
        <div class="lbra-unreplied-banner" id="lbra-unreplied-box">
          <div class="lbra-unreplied-label">📩 未返信メッセージ:</div>
          <div class="lbra-unreplied-text" id="lbra-unreplied-text">読み込み中...</div>
        </div>

        <div class="lbra-limit-banner hidden" id="lbra-limit-banner">
          <span>⏳ 制限中: <strong id="lbra-limit-countdown">--</strong> 後に自動再開</span>
          <button class="lbra-btn-refresh" id="lbra-btn-retry-limit">今すぐ再試行</button>
        </div>

        <div class="lbra-options-list" id="lbra-options-list">
          <!-- 4 Reply Options Injected Here -->
        </div>

        <div class="lbra-direct-row">
          <span>直に書きたい時は</span>
          <div style="display:flex;gap:6px;">
            <button class="lbra-btn-refresh" id="lbra-btn-regenerate">🔄 別の案</button>
            <button class="lbra-btn-direct" id="lbra-btn-direct-type">✍️ 直に入力する</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(assistantEl);

    bannerTextEl = assistantEl.querySelector('#lbra-unreplied-text');
    optionsListEl = assistantEl.querySelector('#lbra-options-list');
    limitBannerEl = assistantEl.querySelector('#lbra-limit-banner');
    limitCountdownEl = assistantEl.querySelector('#lbra-limit-countdown');

    // Bind UI actions
    const collapseBtn = assistantEl.querySelector('#lbra-btn-collapse');
    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCollapse();
    });

    assistantEl.querySelector('.lbra-header').addEventListener('click', () => {
      toggleCollapse();
    });

    const directTypeBtn = assistantEl.querySelector('#lbra-btn-direct-type');
    directTypeBtn.addEventListener('click', () => {
      focusDirectTyping();
    });

    const regenerateBtn = assistantEl.querySelector('#lbra-btn-regenerate');
    regenerateBtn.addEventListener('click', () => {
      refreshReplyPlans(true);
    });

    const retryLimitBtn = assistantEl.querySelector('#lbra-btn-retry-limit');
    retryLimitBtn.addEventListener('click', () => {
      clearRateLimitCooldown();
      refreshReplyPlans(true);
    });
  }

  function toggleCollapse(force) {
    if (!assistantEl) return;
    isCollapsed = typeof force === 'boolean' ? force : !isCollapsed;
    assistantEl.classList.toggle('lbra-collapsed', isCollapsed);
    const collapseBtn = assistantEl.querySelector('#lbra-btn-collapse');
    if (collapseBtn) {
      collapseBtn.textContent = isCollapsed ? '▴' : '▾';
    }
  }

  /**
   * Switches to direct typing mode: focuses native chat textarea and collapses assistant.
   */
  function focusDirectTyping() {
    toggleCollapse(true);
    const input = DomAdapter.findChatInput(document);
    if (input && typeof input.focus === 'function') {
      input.focus();
    }
  }

  /**
   * Sets rate limit cooldown and begins countdown to automatically resume when restriction clears.
   */
  function setRateLimitCooldown(seconds = 30) {
    isRateLimited = true;
    rateLimitResetTime = Date.now() + seconds * 1000;
    if (limitBannerEl) {
      limitBannerEl.classList.remove('hidden');
    }

    if (cooldownTimerId) clearInterval(cooldownTimerId);
    cooldownTimerId = setInterval(() => {
      const remainingMs = rateLimitResetTime - Date.now();
      if (remainingMs <= 0) {
        clearRateLimitCooldown();
        refreshReplyPlans(true); // Automatically retry once limit lifts
      } else {
        if (limitCountdownEl) {
          limitCountdownEl.textContent = `${Math.ceil(remainingMs / 1000)}秒`;
        }
      }
    }, 1000);
  }

  function clearRateLimitCooldown() {
    isRateLimited = false;
    rateLimitResetTime = 0;
    if (cooldownTimerId) {
      clearInterval(cooldownTimerId);
      cooldownTimerId = null;
    }
    if (limitBannerEl) {
      limitBannerEl.classList.add('hidden');
    }
  }

  /**
   * Generates and displays the 4 reply options in the UI.
   */
  async function refreshReplyPlans(force = false) {
    if (!assistantEl) createFloatingUI();

    const messages = DomAdapter.extractConversationMessages(document, 10);
    const unrepliedStatus = DomAdapter.getUnrepliedStatus(messages);

    // If onlyUnreplied is enabled and the last message was sent by me, hide or collapse
    if (settings.onlyUnreplied && !unrepliedStatus.unreplied) {
      if (bannerTextEl) {
        bannerTextEl.textContent = '返信完了済み（相手からの新着メッセージ待機中）';
      }
      if (optionsListEl) {
        optionsListEl.innerHTML = `<div style="font-size:12px;color:#9ca3af;padding:8px;text-align:center;">未返信メッセージはありません</div>`;
      }
      return;
    }

    const currentMsgText = unrepliedStatus.lastPartnerMessage;
    if (!force && currentMsgText === lastCheckedPartnerMessage && currentCandidates.length > 0) {
      return; // Already rendered for this message
    }
    lastCheckedPartnerMessage = currentMsgText;

    if (bannerTextEl) {
      bannerTextEl.textContent = currentMsgText || '新着メッセージを検知しました';
    }

    if (optionsListEl) {
      optionsListEl.innerHTML = `<div style="font-size:12px;color:#6b7280;padding:8px;text-align:center;">✨ 返信プラン作成中...</div>`;
    }

    const apiKey = settings.provider === 'gemini' ? settings.geminiApiKey : settings.openAiApiKey;
    const model = settings.provider === 'gemini' ? settings.geminiModel : settings.openAiModel;

    const result = await LLM.generateReplyOptions({
      provider: settings.provider,
      apiKey,
      model,
      platform,
      messages,
      tone: settings.tone,
      partnerName: '相手'
    });

    if (result.error && (result.error.includes('429') || result.error.includes('quota') || result.error.includes('rate'))) {
      setRateLimitCooldown(45);
    }

    currentCandidates = result.candidates || [];
    renderCandidateCards(currentCandidates);
  }

  function renderCandidateCards(candidates) {
    if (!optionsListEl) return;
    optionsListEl.innerHTML = '';

    const isBumble = platform === 'Bumble';
    const cardTheme = isBumble ? 'lbra-bumble-theme-card' : '';

    candidates.forEach((cand, idx) => {
      const card = document.createElement('div');
      card.className = `lbra-option-card ${cardTheme}`;
      card.innerHTML = `
        <div class="lbra-option-label">${cand.label || `プラン ${idx + 1}`}</div>
        <div class="lbra-option-text">${cand.text}</div>
      `;

      card.addEventListener('click', () => {
        handleSelectReply(cand.text);
      });

      optionsListEl.appendChild(card);
    });
  }

  /**
   * Applies the selected reply option to the chat input and auto-sends.
   */
  function handleSelectReply(text) {
    const outcome = DomAdapter.applySelectedReply(document, text, {
      autoSend: Boolean(settings.autoSend)
    });

    if (outcome.ok) {
      // Temporary toast
      if (bannerTextEl) {
        bannerTextEl.textContent = outcome.sent ? '✅ 返信を自動送信しました！' : '📝 入力欄に下書きを挿入しました';
      }
      setTimeout(() => {
        refreshReplyPlans(true);
      }, 1000);
    } else {
      // Fallback: copy to clipboard so user can paste directly
      navigator.clipboard?.writeText(text);
      alert('入力欄が見つからなかったため、返信文をクリップボードにコピーしました！');
    }
  }

  // Periodic inspection to pick up newly opened chats or new incoming messages
  function startWatcher() {
    createFloatingUI();
    loadSettings(() => {
      refreshReplyPlans(false);
      setInterval(() => {
        if (!isRateLimited) {
          refreshReplyPlans(false);
        }
      }, 2500);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startWatcher);
  } else {
    startWatcher();
  }
})();
