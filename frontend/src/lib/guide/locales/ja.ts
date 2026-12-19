import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_JA: GuideContent = {
  code: 'ja',
  dir: 'ltr',
  guideName: 'コンパクト銀河ヒッチハイク・ガイド (Hitchhiker’s Guide to Compact)',
  tagline: 'MacとスマートフォンでTerminus 1を高速に使いこなすローカルファースト活用ガイド。',
  epigraph: 'あわてるな (DON’T PANIC)',
  labels: {
    backToChat: 'チャットに戻る',
    languageLabel: '言語',
    searchPlaceholder: '使い方、コネクタ、プロンプトを検索…',
    allChapters: 'すべての章',
    saveToWorkspace: 'Workspaceに保存',
    savedToWorkspace: 'Workspaceに保存しました',
    tryPrompt: 'プロンプトを試す',
    autoBadge: '自動実行',
    confirmBadge: '承認ゲート',
    capabilityCol: '操作 / サービス',
    gateCol: '安全モード',
    behaviorCol: '動作内容',
    noMatches: '該当するセクションが見つかりません。検索語を消すか章を切り替えてください。',
    loadingLocale: 'ガイド言語を読み込み中…',
    footerNote: 'MacおよびAndroidで100%オフライン閲覧できるようローカル同梱されています。',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. 設計思想と構造',
      title: '1. Compactへようこそ — ポケットサイズの相棒',
      summary:
        'Compactは量子化1.57Bモデル Terminus 1 を端末上で直接動作させます。下書き・数値計算・PDF検索・Workspaceファイルをクラウド不要で処理でき、必要に応じてGoogle Workspaceと双方向連携できます。',
      callout:
        'モバイルでも高速な理由：固定された4〜5個のツール定義だけをKVプレフィックスに保持し（約98%キャッシュ再利用）、冗長なGoogle JSONをモデル外で約90%以上圧縮します。',
      sections: [
        {
          heading: 'ローカル知能ファースト',
          body: 'すべてはデフォルト選択済みの Terminus 1 コンポーザーから始まります：',
          bullets: [
            'インスタントモード（標準）：ThinkingをOFF（`reasoning_effort: none`）にし、ツール呼び出しと応答を最速化します。',
            'Thinkingモード：複雑な分析やデバッグ時にはThinkingピルをONにして推論過程を確認できます。',
            '厳密な計算（<1 ms）：消費税・ローンEMI・割合・単位変換は推測せずローカル電卓ツールへ確実にルーティングされます。',
          ],
        },
        {
          heading: '固定プレフィックス型ケイパビリティバス',
          bullets: [
            '5つの統一ツール（`workspace`、`calculate`、`web_lookup`、`connector`、PDF用の`search_docs`）で全機能を網羅。',
            '長文メールは自動的にWorkspace（`emails/*.md`）へ退避し、4,096トークン枠を圧迫しません。',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. クイックスタート',
      title: '2. Macとスマホでの最初の60秒',
      summary: 'そのまま質問を入力するか、添付ボタン・4つのCowork Playbooksからすぐ開始できます。',
      sections: [
        {
          heading: '入力欄と添付ファイル',
          bullets: [
            '`+` アイコンからPDF（ローカル `search_docs` 用に自動インデックス化）、画像、テキスト/コードファイルを添付できます。',
            '空のホーム画面では `Check Bookings`、`Email → Calendar`、`Expense CSV & GST`、`Drive / URL Brief` の各テンプレートをワンタップで入力可能。',
            'Settings → Developer Mode を有効にすると、TTFTや `tok/s` 速度、デバッグペイロードを確認できます。',
          ],
        },
        {
          heading: 'ヘッダー操作',
          bullets: [
            'Workspace：Macでは分割ペイン、Androidでは全画面シートとして `.md` / `.csv` / `.html` を開きます。',
            'Connect：Google Workspace接続時に緑色のドットと接続数を表示します。',
            'Terminus 1 メニュー：検出されたローカルランタイム間の切り替えに使用します。',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. Google連携',
      title: '3. ライブアプリ接続（バックエンド不要）',
      summary:
        'Terminus 1 から直接、予定の確認・空き枠検索・Gmail検索・予定変更を行えます。',
      callout: '中継サーバー不使用：OAuthトークンは端末のローカル領域のみに保存されます。',
      sections: [
        {
          heading: 'Google Workspace（Calendar, Gmail, Tasks, Drive, Contacts）',
          bullets: [
            '上部ヘッダーの Connect（または Workspace → Connections）を開きます。',
            'Mac / デスクトップWeb：Google Web OAuth Client IDを入力し Sign in から認可します。',
            'Android / テスト：「Paste access token instead」を開き、有効なBearerトークン（`ya29.…`）を貼って Connect Token を押します。',
            '緑の Connected 表示とアカウントメールを確認でき、ワンタップでいつでも解除できます。',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. 安全確認ゲート',
      title: '4. 自動読み取り vs. 承認確認ゲート',
      summary:
        '読み取りは即座に自動実行されます。データ変更・下書き作成・決済・外部アプリ起動の前に必ず承認カードで一時停止します。',
      safetyRows: [
        {
          capability: 'Calendar 予定一覧・空き時間検索',
          mode: 'auto',
          detail: '予定や空き枠を取得し、必要最小限のフィールドのみモデルへ渡します。',
        },
        {
          capability: 'Calendar 作成 / 日時変更 / 削除',
          mode: 'confirm',
          detail: 'API送信前にタイトル・日時・場所・Event IDを承認カードに表示します。',
        },
        {
          capability: 'Gmail 検索・MIME本文取得',
          mode: 'auto',
          detail: 'Base64URLをデコードし引用文を除去、長文はWorkspaceへ自動保存します。',
        },
        {
          capability: 'Gmail下書き / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: '宛先・件名・金額・送信内容をプレビュー表示し、Confirm押下まで待機します。',
        },
        {
          capability: 'Drive Docs/Sheets出力・Tasks一覧',
          mode: 'auto',
          detail: 'Google DocsをMarkdown、SheetsをCSVとしてWorkspaceへ直接取り込みます。',
        },
        {
          capability: '電卓・天気・タイマー',
          mode: 'auto',
          detail: '数値計算、Open-Meteo予報、タイマーを即時実行します。',
        },
      ],
      sections: [
        {
          heading: '確認設定のカスタマイズ',
          body: 'Settings → Developer Mode → Tools や Connections（Google Tasks変更時）から各ツールの確認動作を調整できます。',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. Workspaceと成果物',
      title: '5. Cowork Workspace — 表・チェックリスト・ウィジェット',
      summary: '会話の成果物をそのままプレビュー・編集・チャットへ固定（Pin）・書き出しできます。',
      sections: [
        {
          heading: 'リッチプレビュー（Preview / Raw / Edit）',
          bullets: [
            '表計算 `.csv`：行番号付きテーブルと数値列の自動合計（`Sum`）フッターを表示。',
            'アクション計画 `.md`：`- [ ]` チェックボックスをプレビュー上で直接クリックして更新できます。',
            'ウィジェット `.html`：安全なサンドボックスiframe内で単一HTMLアプリを動かします。',
          ],
        },
        {
          heading: '同期・ピン留め・書き出し',
          bullets: [
            'Pin to Chat：選択したファイルをトークン予算内で以降のターンへ常時参照させます。',
            'Link Mac Folder：デスクトップ版Chromiumではローカルフォルダを直接同期できます。',
            'Import / Export：`.md`、`.csv`、`.txt`、`.json`、`.html` の読込・共有に対応。',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. プロンプト集',
      title: '6. 実践プロンプト例（ワンクリック入力）',
      summary: '下の「プロンプトを試す」を押すと入力欄へそのままセットされます。',
      recipes: [
        {
          title: '明日の予定と空き枠を確認',
          tag: 'Calendar 読み取り',
          prompt: '明日のGoogle Calendarの予定と1時間の空き時間を確認して簡潔にまとめてください。',
          explanation: '`calendar.list` と `calendar.free_slots` を組み合わせて要約します。',
        },
        {
          title: '承認付きで安全にリスケジュール',
          tag: '承認ゲート',
          prompt: '明日のTeam Sync会議を午後4:00に変更してください。',
          explanation: '対象イベントIDを特定し、PATCH実行前に確認カードで停止します。',
        },
        {
          title: 'メール → カレンダー登録',
          tag: '複数ステップ',
          prompt: 'Gmailからフライトやホテルの予約メールを探し、予約番号付きのGoogle Calendar予定案を作成してください。',
          explanation: 'Gmail本文から詳細を抽出し `calendar.create` 承認カードを用意します。',
        },
        {
          title: '経費CSV + 消費税18%計算',
          tag: '計算 + CSV',
          prompt: 'Hotel 3200、Cab 850、Dinner 1300に18%の税を加算し、workspaceにexpenses.csvとして保存してください。',
          explanation: '精密計算を行い、合計行付きのCSVファイルをWorkspaceに保存します。',
        },
        {
          title: 'メモ → 操作可能なチェックリスト',
          tag: 'Workspace + Pin',
          prompt: 'ピン留めしたファイルから `- [ ]` 形式の実行計画 brief.md をworkspaceに保存してください。',
          explanation: 'クリック可能なMarkdownチェックリストを生成します。',
        },
      ],
      sections: [
        {
          heading: '1.57Bモデルを使いこなすコツ',
          body: 'ファイル名（`expenses.csv` など）・日時・件名を具体的に指定し、話題を切り替える際は `+ New Thread` を開くとKVキャッシュが高効率に保たれます。',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. オフラインとトラブル対処',
      title: '7. オフライン対応表とトラブルシューティング',
      summary: 'オフラインで動く範囲やポート・トークンの対処法をまとめています。',
      sections: [
        {
          heading: 'オフライン vs. オンライン',
          bullets: [
            '100%オフライン動作：Terminus 1会話・推論、Workspace `.md`/`.csv`/`.html`、Pin to Chat、電卓、ローカルPDF RAG（`search_docs`）、タイマー、ローカル `tasks.md`。',
            'ネットワーク必要：Google Calendar/Gmail/Tasks/Drive/Contacts、Open-Meteo天気、`web_lookup`。',
          ],
        },
        {
          heading: 'よくある解決策',
          bullets: [
            'ローカルポート（`11434` と `11435`）：`11434` のOllamaにモデルがない場合、自動で `127.0.0.1:11435` を検出します。SettingsのRefresh Modelsでも再検出できます。',
            'Googleトークン期限切れ：ブラウザOAuthトークンは約60分で切れるため、Connectから再認証してください。',
            '長いスレッドの遅延対策：`+ New Thread` で新しいスレッドを開始し、必要な1〜2ファイルだけをPinしてください。',
          ],
        },
      ],
    },
  ],
};
