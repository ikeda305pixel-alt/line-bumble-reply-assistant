/**
 * AI Reply Suggestion Engine for LINE & Bumble
 * Supports:
 * - Google Gemini API (`gemini-2.5-flash`)
 * - OpenAI Chat Completions API (`gpt-4o-mini`)
 * - Built-in Contextual Smart Mock Engine (`mock`) - works without an API key
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SmartReplyLLM = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TONE_DESCRIPTIONS = {
    balanced: '自然で好感度の高いバランス型（共感＋質問返し・ユーモア・デート誘導を含む）',
    friendly: '親しみやすく温かいフレンドリーなトーン',
    humorous: 'ユーモアがあり会話が盛り上がるウィットに富んだトーン',
    date_invite: '自然にご飯やカフェ、通話などの次のステップへ誘うトーン'
  };

  /**
   * Builds the system and user prompt for generating 4 selectable reply candidates.
   */
  function buildReplyPrompt({ platform = 'Bumble / LINE', messages = [], tone = 'balanced', partnerName = '相手' }) {
    const formattedHistory = (messages || [])
      .slice(-10)
      .map((m) => `${m.sender === 'me' ? '自分' : partnerName}: ${m.text}`)
      .join('\n');

    const toneDesc = TONE_DESCRIPTIONS[tone] || TONE_DESCRIPTIONS.balanced;

    return `あなたは${platform}のトーク・マッチングアプリの返信作成アシスタントです。
以下の会話履歴の文脈を踏まえ、ユーザーがそのまま選択して送信できる自然で魅力的な返信案を4つ作成してください。

【希望トーン】
${toneDesc}

【会話履歴】
${formattedHistory || `${partnerName}: こんにちは！マッチありがとうございます！`}

【出力フォーマット】
必ず以下のJSON配列形式のみを出力してください（マークダウンのコードブロックや余計な説明は不要です）：
[
  { "id": "opt1", "label": "😊 共感＋質問", "text": "返信メッセージ本文1" },
  { "id": "opt2", "label": "✨ フレンドリー", "text": "返信メッセージ本文2" },
  { "id": "opt3", "label": "😄 ユーモア", "text": "返信メッセージ本文3" },
  { "id": "opt4", "label": "☕ お誘い・提案", "text": "返信メッセージ本文4" }
]`;
  }

  /**
   * Parses JSON array of reply options from raw LLM output text, with fallback parsing.
   */
  function parseReplyCandidates(rawOutput) {
    if (!rawOutput) return [];
    if (Array.isArray(rawOutput)) {
      return normalizeCandidates(rawOutput);
    }

    const str = String(rawOutput).trim();
    // Extract JSON array [...] even if wrapped in ```json ... ```
    const startIdx = str.indexOf('[');
    const endIdx = str.lastIndexOf(']');
    if (startIdx !== -1 && endIdx > startIdx) {
      const jsonSlice = str.slice(startIdx, endIdx + 1);
      try {
        const parsed = JSON.parse(jsonSlice);
        if (Array.isArray(parsed)) {
          return normalizeCandidates(parsed);
        }
      } catch (_err) {
        // Fallback below
      }
    }

    // Fallback: split lines
    const lines = str
      .split('\n')
      .map((l) => l.replace(/^[-*0-9.)\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, 4);

    return normalizeCandidates(
      lines.map((text, idx) => ({
        id: `opt${idx + 1}`,
        label: `選択肢 ${idx + 1}`,
        text
      }))
    );
  }

  function normalizeCandidates(list) {
    const defaultLabels = ['😊 共感＋質問', '✨ フレンドリー', '😄 ユーモア', '☕ お誘い・展開'];
    return list
      .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
      .slice(0, 4)
      .map((item, idx) => ({
        id: item.id || `opt${idx + 1}`,
        label: item.label || defaultLabels[idx] || `返信案 ${idx + 1}`,
        text: item.text.trim()
      }));
  }

  /**
   * Smart contextual mock generator that analyzes the latest message and returns 4 natural reply candidates.
   * Works immediately without any API key and supports both Japanese and English conversations.
   */
  function generateMockReplies({ messages = [], partnerName = '相手', tone = 'balanced' }) {
    const lastPartnerMsgObj = [...(messages || [])].reverse().find((m) => m.sender !== 'me') || messages[messages.length - 1];
    const lastText = (lastPartnerMsgObj && lastPartnerMsgObj.text ? lastPartnerMsgObj.text : '').trim();

    const isEnglish =
      lastText.length > 0 &&
      !/[\u3040-\u30ff\u4e00-\u9faf]/.test(lastText) &&
      /[a-zA-Z]{3,}/.test(lastText);

    if (isEnglish) {
      return [
        {
          id: 'opt1',
          label: '😊 Warm + Question',
          text: `That sounds awesome! What got you into that recently? 😊`
        },
        {
          id: 'opt2',
          label: '✨ Friendly',
          text: `Haha I totally relate! How's your week going so far?`
        },
        {
          id: 'opt3',
          label: '😄 Playful',
          text: `Okay, now you definitely have to tell me the full story behind that 😄`
        },
        {
          id: 'opt4',
          label: '☕ Coffee / Hangout',
          text: `We should totally grab coffee or drinks sometime this week and chat more about it! ☕`
        }
      ];
    }

    // Topic detection for Japanese messages
    if (/映画|ドラマ|ネトフリ|Netflix|アニメ/i.test(lastText)) {
      return [
        {
          id: 'opt1',
          label: '😊 共感＋質問',
          text: 'いいですね！最近観た中で一番おすすめの作品ってどれですか？🎬'
        },
        {
          id: 'opt2',
          label: '✨ フレンドリー',
          text: '私も映像作品見るの好きです！休日は結構イッキ見しちゃうタイプですか？😊'
        },
        {
          id: 'opt3',
          label: '😄 ユーモア',
          text: 'それ気になりすぎて夜更かし確定しちゃうやつですね😂'
        },
        {
          id: 'opt4',
          label: '☕ お誘い・提案',
          text: '今度美味しいカフェかご飯行きがてら、おすすめ作品プレゼン大会しましょう☕✨'
        }
      ];
    }

    if (/ご飯|カフェ|美味しい|ラーメン|焼肉|イタリアン|飲み|お酒|ランチ|ディナー/i.test(lastText)) {
      return [
        {
          id: 'opt1',
          label: '😊 共感＋質問',
          text: 'めちゃくちゃ美味しそうですね！そのお店、よく行かれるんですか？😋'
        },
        {
          id: 'opt2',
          label: '✨ フレンドリー',
          text: '美味しいもの食べてる時が一番幸せですよね✨ 好きなジャンルとかありますか？'
        },
        {
          id: 'opt3',
          label: '😄 ユーモア',
          text: '飯テロすぎます…！今すぐお腹鳴りました😂'
        },
        {
          id: 'opt4',
          label: '☕ お誘い・提案',
          text: 'もしよかったら今度一緒にそのお店（か近くの気になるところ）行きませんか？🍽️'
        }
      ];
    }

    if (/休み|休日|週末|土日|予定/i.test(lastText)) {
      return [
        {
          id: 'opt1',
          label: '😊 共感＋質問',
          text: 'いい休日の過ごし方ですね！普段はインドア派ですか？それともお出かけ派ですか？😊'
        },
        {
          id: 'opt2',
          label: '✨ フレンドリー',
          text: 'リフレッシュできそうで素敵です✨ 今週末もどこかお出かけ予定ですか？'
        },
        {
          id: 'opt3',
          label: '😄 ユーモア',
          text: '充実度がすごいです！私の休日にもそのアクティブさ分けてほしいくらいです😂'
        },
        {
          id: 'opt4',
          label: '☕ お誘い・提案',
          text: '来週か再来週あたり、タイミング合えば軽くお茶かランチでも行きませんか？☕'
        }
      ];
    }

    // Default versatile Japanese reply candidates
    const snippet = lastText ? `「${lastText.slice(0, 18)}${lastText.length > 18 ? '…' : ''}」` : '';
    return [
      {
        id: 'opt1',
        label: '😊 共感＋質問',
        text: `${snippet ? `${snippet}、いいですね！` : 'メッセージありがとうございます！'}最近一番ハマってることって何ですか？😊`
      },
      {
        id: 'opt2',
        label: '✨ フレンドリー',
        text: 'すごくわかります！お話しやすそうで嬉しいです✨ 普段はどんな休日を過ごされてるんですか？'
      },
      {
        id: 'opt3',
        label: '😄 ユーモア',
        text: 'センス良すぎます😂 もっと詳しく聞きたいのでぜひ教えてください！'
      },
      {
        id: 'opt4',
        label: '☕ お誘い・提案',
        text: `${tone === 'date_invite' ? 'もしご都合よければ、今週か来週あたり軽くカフェかご飯でも行きませんか？☕' : 'お話が合いそうなので、よかったら今度気軽にお茶でもしながらお話ししませんか？☕'}`
      }
    ];
  }

  /**
   * Calls Google Gemini API (`generateContent`) to generate 4 reply options.
   */
  async function callGeminiApi({ apiKey, model = 'gemini-2.5-flash', prompt, fetchImpl = globalThis.fetch }) {
    if (!apiKey) {
      throw new Error('Gemini APIキーが設定されていません。');
    }
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.75,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Gemini API Error (${response.status})`);
    }
    const data = await response.json();
    const rawText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;

    const candidates = parseReplyCandidates(rawText);
    if (candidates.length === 0) {
      throw new Error('Gemini応答から返信案を抽出できませんでした。');
    }
    return candidates;
  }

  /**
   * Calls OpenAI Chat Completions API to generate 4 reply options.
   */
  async function callOpenAiApi({ apiKey, model = 'gpt-4o-mini', prompt, fetchImpl = globalThis.fetch }) {
    if (!apiKey) {
      throw new Error('OpenAI APIキーが設定されていません。');
    }
    const response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.75,
        messages: [
          {
            role: 'system',
            content: 'You are a helpful dating and messaging reply assistant that outputs strict JSON arrays.'
          },
          {
            role: 'user',
            content: prompt
          }
        ]
      })
    });

    if (!response.ok) {
      throw new Error(`OpenAI API Error (${response.status})`);
    }
    const data = await response.json();
    const rawText =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;

    const candidates = parseReplyCandidates(rawText);
    if (candidates.length === 0) {
      throw new Error('OpenAI応答から返信案を抽出できませんでした。');
    }
    return candidates;
  }

  /**
   * Unified entry point: generates 4 reply candidates using the configured provider,
   * automatically falling back to contextual mock replies if API key is absent or mock mode is selected.
   */
  async function generateReplyOptions({
    provider = 'mock',
    apiKey = '',
    model = '',
    platform = 'Bumble / LINE',
    messages = [],
    tone = 'balanced',
    partnerName = '相手',
    fetchImpl = globalThis.fetch
  }) {
    if (provider === 'mock' || !apiKey || !apiKey.trim()) {
      return {
        providerUsed: 'mock',
        candidates: generateMockReplies({ messages, partnerName, tone })
      };
    }

    const prompt = buildReplyPrompt({ platform, messages, tone, partnerName });
    try {
      if (provider === 'gemini') {
        const candidates = await callGeminiApi({
          apiKey: apiKey.trim(),
          model: model || 'gemini-2.5-flash',
          prompt,
          fetchImpl
        });
        return { providerUsed: 'gemini', candidates };
      }

      if (provider === 'openai') {
        const candidates = await callOpenAiApi({
          apiKey: apiKey.trim(),
          model: model || 'gpt-4o-mini',
          prompt,
          fetchImpl
        });
        return { providerUsed: 'openai', candidates };
      }
    } catch (err) {
      return {
        providerUsed: 'mock_fallback',
        error: err && err.message ? err.message : String(err),
        candidates: generateMockReplies({ messages, partnerName, tone })
      };
    }

    return {
      providerUsed: 'mock',
      candidates: generateMockReplies({ messages, partnerName, tone })
    };
  }

  return {
    TONE_DESCRIPTIONS,
    buildReplyPrompt,
    parseReplyCandidates,
    generateMockReplies,
    callGeminiApi,
    callOpenAiApi,
    generateReplyOptions
  };
});
