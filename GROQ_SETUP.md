# NEMU TEST 3.71 - Groq 接続手順

この構成は **テスト版専用** です。本番の `index.html` は変更しません。

## 役割

- `test346.html`: Groq Workerへ最新の質問文だけを送信します。
- `groq-worker.js`: Cloudflare Worker用の中継プログラムです。
- Groq APIキー: Cloudflare WorkerのSecret `GROQ_API_KEY` にだけ保存します。
- Groqが使えない場合（未設定・通信失敗・429等）は、NEMU内の既存Qwen3 1.7Bへ戻ります。
- 会話履歴、NEMUの記憶、プロフィール、端末内知識はGroqへ送信しません。

## 1. Groq APIキーを作成

1. https://console.groq.com/ を開いてアカウントを作成・ログインします。
2. API Keysから新しいキーを作成します。
3. 無料プランの範囲だけで試します。有料プランへの変更や課金設定は行わないでください。
4. APIキーは自分の手元で保管してください。ChatGPT、GitHub、NEMUのHTMLには貼り付けないでください。

## 2. Cloudflare Workerを作成

1. https://dash.cloudflare.com/ にログインします。
2. Workers & Pagesを開き、Create application / Create Workerを選択します。
3. Worker名を例として `nemu-groq-proxy` にします。
4. 作成後、Edit codeを開きます。
5. GitHubリポジトリの `groq-worker.js` の内容をすべてコピーして貼り付け、Deployします。
6. WorkerのSettings → Variables and Secrets（またはBindings → Variables and Secrets）を開きます。
7. Secretを追加します。名前は `GROQ_API_KEY`、値は手順1で作成したAPIキーです。
8. 保存・再デプロイします。

**重要:** APIキーを通常のVariableではなくSecretとして登録してください。キーをGitHubへコミットしないでください。

## 3. NEMU TESTへ接続

1. Workerの公開URLを確認します。通常は `https://nemu-groq-proxy.<あなたのサブドメイン>.workers.dev` の形式です。
2. NEMU TEST 3.71を開きます。
3. 「脳の状態」を開きます。
4. GroqサーバーAI欄へWorker URLを入力し、「接続先を保存」を押します。
5. 「接続テスト」を押します。
6. 成功したら、通常の会話を送ってください。

## 4. 無料枠とフォールバック

- Groqのモデル別無料枠はアカウントのLimits画面で確認してください。上限に達すると429となり、NEMUはローカル1.7Bへ戻ります。
- Cloudflare Workers Freeにも日次リクエスト・CPU等の上限があります。
- 無料枠の上限、モデル提供条件、アカウント状態は変更されることがあります。
- 有料プランに自動で切り替わる設計にはしていません。

## 5. セキュリティ上の注意

WorkerはGitHub PagesのNEMUオリジンだけにCORS許可を返します。ただし、CORSは認証機能ではなく、公開Worker URLを直接呼ぶスクリプトを完全には防げません。URLを公開・共有せず、Cloudflare側で利用状況を監視してください。異常な利用があればWorkerを停止し、Groq APIキーを再発行してください。

Groqの通常の推論APIは入力・出力をデフォルトでは保持しないと説明されていますが、信頼性・不正利用対応の例外的な一時保持があり得ます。詳細は https://console.groq.com/docs/your-data を確認してください。

## 6. 動作確認の意味

接続テストは、Worker経由でGroqに1回リクエストします。成功しても無料枠が無制限という意味ではありません。まず少数の会話で日本語品質・速度・回答の正確さを比較し、1.7Bより良いと確認できるまでは本番版へ移行しません。
