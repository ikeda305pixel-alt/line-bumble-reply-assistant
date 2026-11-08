/**
 * DOM Adapter for Bumble Web & LINE Web Chat Interfaces
 * - Runs exclusively when LINE or Bumble is opened
 * - Detects unreplied conversations (both in the sidebar thread list and the active chat window)
 * - Extracts recent chat messages ([{ sender: 'partner' | 'me', text }])
 * - Locates chat input box (<textarea>, <input>, or [contenteditable="true"]) and Send button
 * - Applies a chosen reply plan option (auto-send or insert-as-draft) while keeping native input unobstructed for direct typing
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ChatDomAdapter = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CHAT_INPUT_SELECTORS = [
    // Bumble Web selectors
    '[data-qa-role="chat-input-text"]',
    'textarea.textarea__input',
    '.messages-field__textarea textarea',
    // LINE Web / Chrome selectors
    'textarea[data-placeholder*="メッセージ"]',
    'textarea[placeholder*="メッセージ"]',
    'textarea[placeholder*="Enter a message" i]',
    'textarea[placeholder*="Type a message" i]',
    '[role="textbox"][contenteditable="true"]',
    '[contenteditable="true"][data-placeholder]',
    // Fallback chat textareas
    'footer textarea',
    'form textarea',
    'textarea'
  ];

  const SEND_BUTTON_SELECTORS = [
    // Bumble Web selectors
    '[data-qa-role="chat-input-send"]',
    'button.messages-field__send',
    // LINE Web / General selectors
    'button[aria-label*="送信"]',
    'button[aria-label*="Send" i]',
    'button[title*="送信"]',
    'button[title*="Send" i]',
    'button[data-testid*="send" i]',
    'form button[type="submit"]'
  ];

  const MESSAGE_ITEM_SELECTORS = [
    // Bumble message bubbles
    '[data-qa-role="message"]',
    '.message',
    // LINE message bubbles
    '[data-testid="message-text"]',
    '.MdRGT07Text',
    '.chatlist-message',
    '[role="listitem"] .text'
  ];

  const THREAD_LIST_ITEM_SELECTORS = [
    // Bumble contact / match list items
    '[data-qa-role="contact"]',
    '.contact',
    // LINE chat list items
    '[data-testid="chat-list-item"]',
    '.chatlist-item',
    'li[role="listitem"]'
  ];

  /**
   * Detects current chat platform from URL hostname.
   * Returns 'Bumble', 'LINE', or null if not on a supported platform.
   */
  function detectPlatform(locationObj) {
    const host = (locationObj && locationObj.hostname ? locationObj.hostname : '').toLowerCase();
    if (host.includes('bumble.com')) return 'Bumble';
    if (host.includes('line.me')) return 'LINE';
    return null;
  }

  /**
   * Extracts recent conversation messages from the page DOM.
   */
  function extractConversationMessages(doc, maxCount = 10) {
    if (!doc || typeof doc.querySelectorAll !== 'function') {
      return [];
    }

    const elements = Array.from(doc.querySelectorAll(MESSAGE_ITEM_SELECTORS.join(', ')));
    const messages = [];

    for (const el of elements) {
      if (!el) continue;
      const text = (el.innerText || el.textContent || '').trim();
      if (!text || text.length > 500) continue;

      const classAndAttrs = [
        el.className || '',
        el.getAttribute && el.getAttribute('data-qa-role'),
        el.getAttribute && el.getAttribute('data-sender'),
        el.parentElement && el.parentElement.className
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const isMe =
        classAndAttrs.includes('message--out') ||
        classAndAttrs.includes('outgoing') ||
        classAndAttrs.includes('self') ||
        classAndAttrs.includes('sent') ||
        classAndAttrs.includes('mine') ||
        /\bme\b/.test(classAndAttrs);

      messages.push({
        sender: isMe ? 'me' : 'partner',
        text
      });
    }

    return messages.slice(-maxCount);
  }

  /**
   * Determines whether the current conversation has an unreplied message from the partner.
   * Returns { unreplied: boolean, lastPartnerMessage: string, lastSender: 'partner' | 'me' | null }
   */
  function getUnrepliedStatus(messages = []) {
    if (!Array.isArray(messages) || messages.length === 0) {
      return {
        unreplied: false,
        lastPartnerMessage: '',
        lastSender: null
      };
    }

    const lastMsg = messages[messages.length - 1];
    if (lastMsg.sender === 'partner') {
      return {
        unreplied: true,
        lastPartnerMessage: lastMsg.text,
        lastSender: 'partner'
      };
    }

    return {
      unreplied: false,
      lastPartnerMessage: '',
      lastSender: 'me'
    };
  }

  /**
   * Scans the sidebar chat list on LINE / Bumble to find threads that have unread / unreplied indicators.
   */
  function extractUnrepliedThreads(doc, maxThreads = 6) {
    if (!doc || typeof doc.querySelectorAll !== 'function') {
      return [];
    }

    const items = Array.from(doc.querySelectorAll(THREAD_LIST_ITEM_SELECTORS.join(', ')));
    const unrepliedThreads = [];

    items.forEach((el, idx) => {
      if (!el) return;
      const rawText = (el.innerText || el.textContent || '').trim();
      if (!rawText) return;

      const classes = (el.className || '').toLowerCase();
      const hasUnreadBadge =
        classes.includes('unread') ||
        classes.includes('has-notification') ||
        classes.includes('is-unread') ||
        (typeof el.querySelector === 'function' &&
          Boolean(
            el.querySelector(
              '[data-qa-role="contact-unread"], .contact__notification, .badge, .unread-count, [data-testid="unread-badge"]'
            )
          )) ||
        /返信|your turn|あなたの番/i.test(rawText);

      if (!hasUnreadBadge) return;

      const lines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const name = lines[0] || `トーク ${idx + 1}`;
      const previewText = lines.slice(1).join(' ') || '未返信メッセージあり';

      unrepliedThreads.push({
        id: `thread-${idx}`,
        name: name.slice(0, 24),
        previewText: previewText.slice(0, 50),
        element: el
      });
    });

    return unrepliedThreads.slice(0, maxThreads);
  }

  /**
   * Finds the primary chat input element in the document.
   */
  function findChatInput(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return null;
    for (const selector of CHAT_INPUT_SELECTORS) {
      try {
        const el = doc.querySelector(selector);
        if (el && !el.disabled) {
          return el;
        }
      } catch (_err) {
        // Ignore invalid selector in older engines
      }
    }
    return null;
  }

  /**
   * Finds the chat Send button in the document.
   */
  function findSendButton(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return null;
    for (const selector of SEND_BUTTON_SELECTORS) {
      try {
        const btn = doc.querySelector(selector);
        if (btn && !btn.disabled) {
          return btn;
        }
      } catch (_err) {
        // Ignore
      }
    }
    return null;
  }

  /**
   * Fills the chat input element (supporting React/Vue controlled inputs & contenteditable)
   * and optionally triggers sending immediately.
   * When autoSend is false (or when user clicks "編集して書く"), it populates the native input
   * and focuses it so the user can edit or write directly.
   */
  function applySelectedReply(doc, replyText, options = {}) {
    const { autoSend = true } = options;
    const inputEl = options.inputEl || findChatInput(doc);

    if (!inputEl) {
      return {
        ok: false,
        reason: 'input_not_found',
        filled: false,
        sent: false
      };
    }

    if (typeof inputEl.focus === 'function') {
      inputEl.focus();
    }

    const isContentEditable =
      inputEl.isContentEditable ||
      (typeof inputEl.getAttribute === 'function' && inputEl.getAttribute('contenteditable') === 'true');

    if (isContentEditable) {
      inputEl.textContent = replyText;
      inputEl.innerText = replyText;
    } else {
      const proto =
        typeof HTMLTextAreaElement !== 'undefined' && inputEl instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : typeof HTMLInputElement !== 'undefined' && inputEl instanceof HTMLInputElement
          ? HTMLInputElement.prototype
          : null;
      const descriptor = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (descriptor && typeof descriptor.set === 'function') {
        descriptor.set.call(inputEl, replyText);
      } else {
        inputEl.value = replyText;
      }
    }

    if (typeof inputEl.dispatchEvent === 'function' && typeof Event === 'function') {
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (typeof inputEl.onInput === 'function') {
      inputEl.onInput({ target: inputEl, bubbles: true });
    }

    let sent = false;
    if (autoSend) {
      const sendBtn = options.sendBtn || findSendButton(doc);
      if (sendBtn && typeof sendBtn.click === 'function') {
        sendBtn.click();
        sent = true;
      } else if (typeof inputEl.dispatchEvent === 'function' && typeof KeyboardEvent === 'function') {
        inputEl.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true
          })
        );
        sent = true;
      }
    }

    return {
      ok: true,
      filled: true,
      sent,
      text: replyText
    };
  }

  return {
    CHAT_INPUT_SELECTORS,
    SEND_BUTTON_SELECTORS,
    MESSAGE_ITEM_SELECTORS,
    THREAD_LIST_ITEM_SELECTORS,
    detectPlatform,
    extractConversationMessages,
    getUnrepliedStatus,
    extractUnrepliedThreads,
    findChatInput,
    findSendButton,
    applySelectedReply
  };
});
