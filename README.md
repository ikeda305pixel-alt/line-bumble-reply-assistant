# LINE & Bumble AI自動返信アシスタント (`line-bumble-reply-assistant`)

LINE（Web版）や Bumble（Web版）を開いた時に **まだ返信できていない未返信メッセージを自動検知** し、AI（Gemini / OpenAI / スマートモック）が文脈に合わせた **4つの返信プラン** を提示。**選択肢をクリックするだけで自動で入力＆送信** してくれる Chrome / Edge 拡張機能（Manifest V3）です。

もちろん、自分で直にメッセージを手書きしたい時もワンクリックで通常入力にシームレスに切り替えられます。

---

## 特徴とこだわり

1. **LINE & Bumble 開封時限定のスマート動作**
   - 他のタブや関係ないサイトでは一切動作せず、`*.line.me` または `*.bumble.com` のチャット画面を開いた時のみ限定で稼働します。
2. **未返信メッセージの自動検知 (Unreplied Detection)**
   - 相手からの最後のメッセージが「まだ返せていない（未返信）」状態の時のみ、右下にスマート返信プランUIが自動表示されます。
   - 自分がすでに返信済みのチャットでは邪魔にならないよう自動的に待機状態になります。
3. **選ぶだけのワンクリック自動返信**
   - 「😊 共感＋質問」「✨ フレンドリー」「😄 ユーモア」「☕ お誘い・提案」の4つのバリエーションを即座に作成。
   - お好みの選択肢をクリックするだけで、入力欄への流し込みから送信ボタンのクリックまで全自動で行います（設定で「下書き挿入のみ」にして直すことも可能）。
4. **直に手書きしたい時も安心 (直書きモード)**
   - 「✍️ 直に入力する」ボタンを押すと、返信アシスタントが最小化され、そのまま普段どおりキーボードで自由に入力・送信できます。
5. **API制限・クールダウン時の自動再開機能**
   - APIの利用制限（レートリミット 429 や一時的なクォータ制限）が発生した場合はカウントダウンタイマーが表示され、**制限が解除されたタイミングで自動的に返信案の作成を再開**します。
6. **Gemini & OpenAI & APIキー不要のスマートモック対応**
   - **Google Gemini API** (`gemini-2.5-flash`)
   - **OpenAI API** (`gpt-4o-mini`)
   - **スマートモック（初期設定）**: APIキーを設定しなくても、文脈（映画・食事・休日など）を分析して4つの自然な返信案を即座に生成します。

---

## ディレクトリ構成

```text
line-bumble-reply-assistant/
├── manifest.json               # Chrome Extension Manifest V3 設定
├── package.json                # テスト実行用スクリプト設定
├── src/
│   ├── llm-client.js           # Gemini / OpenAI API 呼び出し & 文脈対応スマートモック生成エンジン
│   ├── dom-adapter.js          # LINE / Bumble の未返信検知、入力欄抽出、自動送信制御
│   ├── background.js           # サービスワーカー（クロスオリジン通信・設定保持）
│   ├── content.js              # チャット監視・フローティングUI・レート制限自動復帰制御
│   ├── content.css             # フローティング返信プランUIのスタイル（LINE/Bumbleテーマ対応）
│   ├── popup.html              # 設定画面（APIキー、トーン、自動送信ON/OFF）
│   ├── popup.css               # 設定画面スタイル
│   └── popup.js                # 設定の保存・反映
└── tests/
    ├── dom-adapter.test.js     # プラットフォーム判定・未返信判定・入力送信の単体テスト
    └── llm-client.test.js      # 返信案生成・JSON抽出・レート制限フォールバックの単体テスト
```

---

## ローカル環境への引き継ぎ手順

### 1. リポジトリのクローンと作業ブランチのチェックアウト

```bash
git clone https://github.com/ikeda305pixel-alt/line-bumble-reply-assistant.git
cd line-bumble-reply-assistant

# 作業ブランチへ切り替え
git checkout feat/line-bumble-smart-reply
```

### 2. テストの実行

Node.js（v18以降）の標準テストランナーで即座にテストを実行できます：

```bash
npm test
```

### 3. Chrome / Edge への拡張機能の読み込み手順

1. Google Chrome（または Microsoft Edge）のアドレスバーに `chrome://extensions/` と入力して開きます。
2. 右上の **「デベロッパー モード」** を **ON** にします。
3. 左上の **「パッケージ化されていない拡張機能を読み込む」** をクリックします。
4. クローンした `line-bumble-reply-assistant` フォルダ（`manifest.json` のある場所）を選択します。
5. LINE（Web版）または Bumble（Web版）を開くと、右下に返信プランアシスタントが表示されます。
   - 拡張機能アイコンをクリックすると、Gemini APIキーやOpenAI APIキー、トーンの設定が可能です（初期状態のスマートモックでもすぐに動作確認できます）。
