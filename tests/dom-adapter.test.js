const test = require('node:test');
const assert = require('node:assert/strict');
const DomAdapter = require('../src/dom-adapter.js');

test('detectPlatform identifies Bumble and LINE correctly from hostname', () => {
  assert.equal(DomAdapter.detectPlatform({ hostname: 'bumble.com' }), 'Bumble');
  assert.equal(DomAdapter.detectPlatform({ hostname: 'jp.bumble.com' }), 'Bumble');
  assert.equal(DomAdapter.detectPlatform({ hostname: 'chat.line.me' }), 'LINE');
  assert.equal(DomAdapter.detectPlatform({ hostname: 'example.com' }), null);
});

test('getUnrepliedStatus correctly recognizes unreplied partner messages vs replied messages', () => {
  // 1. Partner spoke last -> Unreplied is TRUE
  const unrepliedHistory = [
    { sender: 'me', text: '初めまして！よろしくお願いします！' },
    { sender: 'partner', text: '初めまして！普段どんな映画観るんですか？' }
  ];
  const status1 = DomAdapter.getUnrepliedStatus(unrepliedHistory);
  assert.equal(status1.unreplied, true);
  assert.equal(status1.lastSender, 'partner');
  assert.equal(status1.lastPartnerMessage, '初めまして！普段どんな映画観るんですか？');

  // 2. User spoke last -> Unreplied is FALSE
  const repliedHistory = [
    { sender: 'partner', text: '初めまして！普段どんな映画観るんですか？' },
    { sender: 'me', text: 'SFやミステリー系をよく観ますよ！' }
  ];
  const status2 = DomAdapter.getUnrepliedStatus(repliedHistory);
  assert.equal(status2.unreplied, false);
  assert.equal(status2.lastSender, 'me');
});

test('applySelectedReply correctly populates input and triggers send when autoSend is true', () => {
  let focused = false;
  let sentClicked = false;
  let dispatchedEvents = [];

  const mockInput = {
    value: '',
    focus() {
      focused = true;
    },
    dispatchEvent(ev) {
      dispatchedEvents.push(ev.type);
    }
  };

  const mockSendBtn = {
    click() {
      sentClicked = true;
    }
  };

  // 1. AutoSend: true
  const res1 = DomAdapter.applySelectedReply(null, '美味しそうですね！今度一緒に行きませんか？☕', {
    inputEl: mockInput,
    sendBtn: mockSendBtn,
    autoSend: true
  });

  assert.equal(res1.ok, true);
  assert.equal(res1.filled, true);
  assert.equal(res1.sent, true);
  assert.equal(mockInput.value, '美味しそうですね！今度一緒に行きませんか？☕');
  assert.equal(focused, true);
  assert.equal(sentClicked, true);

  // 2. Direct typing / draft mode: autoSend: false
  sentClicked = false;
  const res2 = DomAdapter.applySelectedReply(null, '下書きメッセージ', {
    inputEl: mockInput,
    sendBtn: mockSendBtn,
    autoSend: false
  });

  assert.equal(res2.ok, true);
  assert.equal(res2.filled, true);
  assert.equal(res2.sent, false); // Direct edit without sending immediately
  assert.equal(sentClicked, false);
});
