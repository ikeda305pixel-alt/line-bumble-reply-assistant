const test = require('node:test');
const assert = require('node:assert/strict');
const LLM = require('../src/llm-client.js');

test('generateMockReplies generates 4 contextually aware Japanese options for food and movie topics', () => {
  // Movie context
  const movieMessages = [
    { sender: 'partner', text: '最近Netflixで何かおすすめの映画やドラマありますか？' }
  ];
  const replies1 = LLM.generateMockReplies({ messages: movieMessages, partnerName: '相手' });
  assert.equal(replies1.length, 4);
  assert.ok(replies1.some((r) => r.text.includes('映画') || r.text.includes('作品') || r.text.includes('おすすめ')));

  // Food / Dining context
  const foodMessages = [
    { sender: 'partner', text: '渋谷に新しくできたイタリアンすごく美味しかったです！' }
  ];
  const replies2 = LLM.generateMockReplies({ messages: foodMessages, partnerName: '相手' });
  assert.equal(replies2.length, 4);
  assert.ok(replies2.some((r) => r.text.includes('美味しそう') || r.text.includes('お店') || r.text.includes('行きませんか')));
});

test('generateMockReplies generates English options for English messages', () => {
  const enMessages = [
    { sender: 'partner', text: 'Hey there! How has your week been going?' }
  ];
  const replies = LLM.generateMockReplies({ messages: enMessages });
  assert.equal(replies.length, 4);
  assert.ok(replies[0].text.includes('awesome') || replies[0].text.includes('week'));
});

test('parseReplyCandidates parses JSON string array and handles codeblock fences', () => {
  const sampleJson = '```json\n[\n  {"id":"1","label":"共感","text":"わかります！"},\n  {"id":"2","label":"質問","text":"普段どこで飲むんですか？"}\n]\n```';
  const candidates = LLM.parseReplyCandidates(sampleJson);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].text, 'わかります！');
  assert.equal(candidates[1].text, '普段どこで飲むんですか？');
});

test('generateReplyOptions falls back gracefully to smart mock if API call fails or quota exceeds', async () => {
  const mockFailingFetch = async () => {
    return {
      ok: false,
      status: 429,
      text: async () => 'Resource exhausted: quota exceeded'
    };
  };

  const res = await LLM.generateReplyOptions({
    provider: 'gemini',
    apiKey: 'fake-key',
    messages: [{ sender: 'partner', text: '今週末空いてますか？' }],
    fetchImpl: mockFailingFetch
  });

  assert.equal(res.providerUsed, 'mock_fallback');
  assert.equal(res.candidates.length, 4);
  assert.ok(res.error.includes('429'));
});
