# AI街歩きガイド (tabi-guide)

日本国内向けの位置連動型旅ガイドアプリ。Expo (React Native) + TypeScript。
GPS連動で近くのスポットに近づくと自動で音声ガイドを再生。個人プロジェクト（Terveys事業とは別）。

**一次ターゲットは訪日外国人（英語ユーザー）**。日本語ユーザーは二次。
UI・音声・AIチャットはすべて ja/en の二言語で動く必要がある。

---

## ⚠️ 最初に読む — リポジトリに存在しないファイル

`.gitignore` で以下がリポジトリから除外されている。**Claude Code on the web など新規クローン環境では存在しない。**

| パス | 状態 | 内容 |
|---|---|---|
| `docs/` | **未コミット（ローカルのみ）** | `docs/monetization.md` = 収益化戦略の canonical state |
| `.claude/` | **未コミット（ローカルのみ）** | `session-log-YYYY-MM-DD.md` = 作業ログ |
| `scripts/` | **ignore 指定だが 1 ファイルだけ追跡済み** | `scripts/generate-english-all.js` のみ git 管理下。他のバッチ（TTS 生成・データ収集等）はローカルのみ |
| `/ios`, `/android` | 未コミット | `expo prebuild` 生成物。iOS ビルドはここで行う |
| `.env` | 未コミット | 実キー。テンプレートは `.env.example` |

**帰結:**
- 本ファイル内やコード内コメントの `docs/monetization.md` / `.claude/session-log-*.md` 参照は、
  **ローカル（~/Projects/tabi-guide/）でしか辿れない**。リモートセッションでは読めない前提で作業すること。
- リモートセッションで「ログを読んでから作業」ルールは適用不能。代わりに `git log` と本ファイルを一次情報とする。
- `/Volumes/Toshi SSD/...` を指すコメント（UI モックの pptx 等）も同様に外部ストレージ上でリモートからは辿れない。

---

## 現在のビルド（最終確認 2026-07-26 — 要再確認）

- App Store 配信中: **1.0.6 (Build 49)**（2026-07-24 承認・自動リリース、英語 Neural2 音声 505 件を初出荷）
- **1.0.7 (Build 50)**: 7/25 提出 → 7/26 metadata リジェクト → EULA リンクを概要に追記し再提出、審査待ちで記録が途切れている
  - 内容: GPS自動再生の英語化、レビュー閾値の再調整、UI英語化、IAP名英語化
  - ⚠️ サブスクを含む審査は**概要に EULA リンクが必須**
- `app.json` の `version` は **1.0.7**（コードは 1.0.7 相当）
- ⚠️ 上記は 2026-07-26 のコミット時点のスナップショット。**現在の審査状況・配信バージョンは App Store Connect で必ず確認すること**（本ファイルは自動更新されない）
- 凍結の定義: 「**新規機能への投資を始めない**」であって、完成済み成果（$0）の出荷は可
- Supabase は 2026-07-01 に Free Plan 移行済み（$0）。7日停止対策のキープアライブ稼働中

### 現在の最重要課題（2026-07-25 特定）
**評価0件が CTR を殺している。** インプ 3,460 → 閲覧 204 = CTR 5.9%。閲覧→DL は 22.5% と健全なので
ボトルネックは検索結果のタイル（アイコン・星・最初の3枚）。1.0.7 でレビュー閾値を修正済み。
月46DL・IAP 1件の規模では**価格・課金の最適化は統計的に無意味**。CTR とリテンションに集中する。

---

## 開発コマンド

```bash
npm install
npm start          # expo start（Expo Go / dev client）
npm run ios        # expo run:ios
npm run android    # expo run:android
npm run web        # expo start --web（react-native-maps は Web 非対応、後述の条件付き import 参照）
npx tsc --noEmit   # 型チェック（package.json に script は無い）
```

⚠️ `npm install` 前に `npx tsc --noEmit` を走らせると、`tsconfig.json` が `expo/tsconfig.base` を
解決できず `--jsx is not set` / `Cannot find module 'react'` が大量に出る。**コードの問題ではない。**
新規クローン環境（Claude Code on the web 等）では必ず `npm install` を先に実行すること。

**テスト・Lint は存在しない。** テストランナー、ESLint/Prettier 設定、CI ワークフローのいずれも未導入。
`npm test` は失敗する。品質確認は `npx tsc --noEmit` と実機確認のみ。
GitHub Actions は 2026-05-05 のキー漏洩を受けて意図的に削除済み（`ec68bdc`）。復活させないこと。

### ビルド方式（重要）
- **iOS ビルドは Xcode 直接で行う**（EAS Build は使わない）
- 手順: `open ios/AI.xcworkspace` → Xcode で Archive → Distribute App → App Store Connect
- 理由: EAS Build 月次枠温存、ローカル M2 Mac の方が速い、証明書設定済み
- `eas.json` は残っているが Build には未使用（`submit.production.ios.ascAppId = 6761404193` のみ実用）
- EAS Project ID: `1fbf1e35-aada-4b2d-9d0b-b2c15aeefed7`（プロジェクト登録のみ）
- Bundle ID: `com.tabishiroguide.app` / App Store ID: `6761404193`

---

## 技術スタック

- Expo SDK 54 / React Native 0.81.5 / React 19.1 / TypeScript 5.9（`strict: true`）
- Google Maps API (`react-native-maps` 1.20.1, iOS/Android)
- AsyncStorage（全ローカル状態。ユーザーアカウント・認証は無い）
- Supabase（PostGIS スポットDB + Storage + Edge Function）
- Claude API（AIチャット・`claude-haiku-4-5`、Supabase Edge Function 経由 2026-05-05〜）
- react-native-iap v14（アプリ内課金）
- expo-speech（端末TTS フォールバック）+ expo-av（事前生成MP3再生）
- expo-localization（端末言語判定）/ expo-store-review（レビュー誘導）

**状態管理ライブラリは使っていない。** `App.tsx` の useState と props ドリリングのみ。
ナビゲーションライブラリも実質未使用（`@react-navigation/*` は依存に残るが未使用）。
画面遷移は `App.tsx` の `screen` state と、各画面内の `Modal` で表現する。

---

## アーキテクチャ

### 画面遷移（App.tsx の `Screen` state）
```
onboarding ──┐
             ├─→ category（デフォルト）⇄ guide
onboarding_replay ─┘
```
- `onboarding`: 初回のみ（`AsyncStorage['onboarding_completed']` で判定）
- `onboarding_replay`: 「?」ボタンからの再生（AsyncStorage を書かない）
- `category`: カテゴリ／ジャンル選択（デフォルト画面）
- `guide`: GPS 連動のメインガイド画面

上記以外は **Modal** として親画面から開く:
`CategorySelectScreen` → SampleTourScreen / FeedbackMenu、`GuideScreen` → SpotCard → ChatModal、
`App.tsx` → InAppSurvey（category 表示中のみ）

### コアのデータフロー（GuideScreen）
```
watchPositionAsync (50m / 3s, Accuracy.Balanced)
   ↓ location 更新
fetchNearbySpots()  ← Supabase RPC `nearby_spots`（カテゴリ別に半径を変えて並列 fetch）
   ↓ 重複除去 → ジャンル/課金フィルタ → カテゴリ別件数上限
nearbySpots
   ↓ 各スポットとの距離 ≤ spot.radius か判定（10分クールダウン・toilet 除外）
triggerSpot() → 通知音 → SpeechService.speak()
```

**チューニング済みの定数（安易に変えない）:**

| 項目 | 値 | 場所 |
|---|---|---|
| 自動再生クールダウン | 10分（`visited_at` に永続化、24h超は掃除） | GuideScreen |
| 位置監視 | `distanceInterval: 50`, `timeInterval: 3000` | GuideScreen |
| 高速移動時の取得抑制 | `speed > 14` m/s（約50km/h）で再取得スキップ | GuideScreen |
| 検索半径 | その他 2km / restaurant 5km / toilet 500m | GuideScreen |
| restaurant 最低件数確保 | 10件。不足時 10→20→30km へ段階拡大 | spots-api.ts |
| 件数上限 | shrine_history 20 / attraction 15 / heritage 15 / restaurant 20(有料)・10(無料) / toilet 10 / craft beer 別枠10 | GuideScreen |
| 全スポットの `radius` | 50m | DB |

### 音声再生の優先順位（SpeechService.speak）
1. `audio_url`（ja: WaveNet MP3）/ `audio_url_en`（en: Neural2 MP3、505件）を expo-av で再生
2. MP3 が無い or 再生失敗 → expo-speech フォールバック
   - ja: `speech-dict.ts` の難読漢字辞書でひらがな変換 → iOS は **Otoya（拡張）** を優先選択
   - en: そのまま en-US

⚠️ **自動再生と手動再生で言語選択ロジックを必ず一致させること。**
1.0.7 まで自動再生が `'ja'` ハードコードで、英語ユーザーに日本語音声が流れていた（`ae206c2`）。
`language === 'en' && spot.audio_text_en ? audio_text_en : audio_text` / `audio_url_en : audio_url` が正解。

---

## ディレクトリ構成

```
App.tsx                     画面 state・IAP初期化・購入リスナー・AppState 監視
index.ts                    registerRootComponent
app.json                    Expo 設定（version, 権限, Maps キー, plugins）
src/
  components/
    SpotCard.tsx            スポット詳細カード（写真・音声・食べログ・AIチャット導線）
    ChatModal.tsx           AIチャット UI（無料1日3回）
    InAppSurvey.tsx         継続アンケート（起動10回目・90日クールダウン・3問）
    FeedbackMenu.tsx        評価/要望/バグ報告の3導線（App Store・mailto:）
    ModeToggle.tsx          観光/音楽モード切替 ※現在レンダリングされない（後述）
  data/
    categories.ts           CATEGORIES / RESTAURANT_GENRES（18ジャンル）
    sample-spots.ts         オフライン・DB障害時のフォールバック（松戸・東京）
    sample-tour-spots.ts    Sample Tour 用キュレーション5スポット（英語音声本文込み）
  screens/
    CategorySelectScreen.tsx  カテゴリ/ジャンル選択・課金UI・Sample Tour/Feedback 起動
    GuideScreen.tsx           GPS連動メイン画面（地図・近接検知・自動再生）
    OnboardingScreen.tsx      オンボーディング（6スライド + アンケート）
    SampleTourScreen.tsx      位置情報なしで試せるサンプルツアー（リテンション主軸）
    BrowseScreen.tsx          都市別/カテゴリ別ブラウズ ※現在到達不能（後述）
    MapBrowseScreen.tsx       都市マップ探索 ※BrowseScreen からのみ到達
    MusicVenuesScreen.tsx     Tonight in Tokyo ※現在到達不能（後述）
  services/
    supabase.ts             Supabase クライアント（URL/anon key ハードコード）
    spots-api.ts            nearby_spots RPC + カテゴリ展開 + クラフトビール(Places API)
    location.ts             権限・現在地・Haversine 距離（getDistance は各所から利用）
    speech.ts               音声再生（MP3 → expo-speech フォールバック）
    speech-dict.ts          難読漢字・地名・人名の読み辞書（TTS 用）
    claude-chat.ts          AIチャット（Wikipedia 補強 + カテゴリ別プロンプト + 無料枠管理）
    iap.ts                  課金（グルメパック / AIチャット月額）
    analytics.ts            匿名イベント送信（Supabase analytics_events）
    review-prompter.ts      SKStoreReviewController 誘導の閾値判定
    sample-ai-trial.ts      Sample Tour 内の AI 1回無料お試しフラグ
    place-photo.ts          Google Places 写真取得（共通版）
    music-venues-api.ts     music_venues RPC ※音楽モード用
    app-mode.ts             観光/音楽モードの永続化 ※音楽モード用
    iap.ts.backup           ⚠️ 誤コミットされたバックアップ（f8f7d31）。参照しない・消してよい
  types/index.ts            SpotCategory / Spot / UserPreferences 等
supabase/
  functions/claude-chat/    Edge Function（Anthropic API プロキシ）
  migrations/*.sql          一部のみ（後述）
scripts/generate-english-all.js  英語コンテンツ生成バッチ（ローカル実行のみ）
```

### 「削除せず非表示にする」規約
出荷対象から外した機能は**削除せずコメントアウトし、バージョン付きの理由コメントを残す**。
現在この状態にあるもの:

| 機能 | 状態 | 場所 |
|---|---|---|
| 音楽モード「Tonight in Tokyo」 | App.tsx の import / レンダリング分岐をコメントアウト。1.0.6+ の B3 アーキで復活予定 | `App.tsx`, `MusicVenuesScreen.tsx`, `music-venues-api.ts`, `app-mode.ts` |
| ModeToggle | `appMode && onModeChange` が渡された時のみ描画。App.tsx が渡していないので非表示 | `CategorySelectScreen.tsx:205` |
| BrowseScreen / MapBrowseScreen | Build 46 で Sample Tour に統合。import をコメントアウト | `CategorySelectScreen.tsx:20` |

これらのファイルを「未使用だから」と削除しないこと。逆に、新たに機能を隠す時も同じ形式に従う。

---

## データモデル

### カテゴリと展開ルール（重要）
UI 上のカテゴリと DB 上の `category` 値は **1:1 ではない**。`spots-api.ts` の `expandCategories()` で展開し、
取得後に逆方向へ再マッピングする。

| UI カテゴリ | DB の category 値 |
|---|---|
| `shrine_history`（史跡・寺社 🏯） | `historical` + `temple` |
| `attraction`（観光名所 🗺️） | `nature` + `museum` + `viewpoint` |
| `restaurant`（グルメ 🍜） | `restaurant` |
| `heritage`（文化遺産 🏛️） | `heritage` |
| `toilet`（トイレ 🚻） | `toilet` |

`SpotCategory` 型には両方の値が含まれる。DB クエリを書く時は展開後の値、UI 表示は展開前の値を使う。
`toilet` は `CATEGORIES` に実装済みだが、**自動カード表示・自動再生の対象外**（地図表示のみ）。

### Supabase

**プロジェクト:** `wnyaofugzxfnwvmqluer` / URL・anon key は `src/services/supabase.ts` にハードコード（意図的、RLS で保護）

| オブジェクト | 種別 | 用途 |
|---|---|---|
| `spots` | table | スポット本体。`geom` (geography) で PostGIS 検索 |
| `nearby_spots` | RPC | 近傍検索。引数 `user_lat, user_lng, radius_m, categories` |
| `music_venues` | table | 音楽会場 143件（1.0.5、現在非表示） |
| `nearby_music_venues` | RPC | 音楽会場の近傍検索 |
| `analytics_events` | table | 匿名イベント（`device_id`, `event_type`, `event_data`） |
| `audio-en` | storage bucket | 英語 Neural2 MP3（public read / 書き込みは service_role） |

⚠️ **`supabase/migrations/` は DB の全履歴ではない。** `spots` テーブル本体・`nearby_spots` RPC を作る
マイグレーションは存在せず、ダッシュボード側で作られている。**DB が source of truth**。
スキーマを知りたい時はマイグレーションではなく実 DB を確認すること。

⚠️ **`nearby_spots` は空間インデックス依存。** 2026-07-20 に `idx_spots_geom_geography`（functional GIST）を
追加して 3.7s → 0.1s に改善した（`20260720000001`）。Free Plan の NANO compute では、これが無いと
statement_timeout で静かに失敗し、アプリがローカルサンプル（松戸のみ）へフォールバックして
「スポット 0/0」になる。`nearby_spots` の `ST_DWithin` のキャスト式を変更する時は、
一致する GIST インデックスも同時に張り替えること。

### スポットデータ件数
- **2026-04-04 時点: 合計 18,676件**（史跡・寺社 7,643 / 観光名所 3,695 / グルメ 7,670 / 文化遺産 876）
- ただし 2026-07-20 のマイグレーションコメントは **約 125,881 行**を前提に書かれており、
  4月以降に大幅に増えている。**上記内訳は古い。実件数は DB で確認すること**
- 全スポット `radius`: 50m
- データソース: Google Places API + 食べログスクレイピング
- **OSM データは使用しない**（座標不正確・低品質のため 2026-04 に全削除済み、5,432 + 約980件）
- グルメは食べログベースのみ（Google Places 単体での収集は不可）。食べログ**評価スコアは非表示**、リンクのみ提供

### 対象地域
関東（東京・神奈川・埼玉・千葉・茨城・栃木・群馬）、関西（大阪・京都・奈良）、
東海（名古屋）、北陸（金沢）、東北（仙台・松島）、九州・中国（福岡・広島）、北海道（札幌）、箱根、日光
※神戸はデータ少（12件）のため対象地域表記から除外（DBには残存、近づけば表示）
※四国は v1 対象外

---

## 実装規約

### i18n
- **ライブラリは使わない。** `language: 'ja' | 'en'` を props で全画面に渡す
- 端末言語は `App.tsx` の `getDeviceLanguage()`（expo-localization）で一度だけ判定。ユーザーによる切替 UI（JA/EN ボタン）は削除済みで、
  `onLanguageChange` prop は CategorySelectScreen まで渡っているが本体では未使用（痕跡）
- 画面内の文言は 2 パターン:
  - 翻訳テーブル方式（`const T = { ja: {...}, en: {...} }`）— CategorySelectScreen, InAppSurvey
  - 三項演算子方式（`language === 'en' ? 'End' : '終了'`）— GuideScreen, ChatModal, FeedbackMenu
- データ側は `name_en` / `description_en` / `audio_text_en` / `label_en` が揃っている。**必ず英語側を使う分岐を書く**
- ⚠️ 日本語ハードコードは英語ユーザー（一次ターゲット）に直接刺さるバグ。UI を追加したら
  必ず `language` 分岐を入れる。過去に SpotCard のカテゴリラベル・GuideScreen の「終了」で漏れた（`19d2d65`）

### エラーハンドリング
「アプリ体験を壊さない」方針が徹底されている。真似ること。
- Analytics・レビュー誘導・アンケート・写真取得は **すべて `catch {}` で握りつぶす**
- Supabase RPC 失敗 → `sample-spots.ts` のローカルデータへフォールバック
- MP3 再生失敗 → expo-speech へフォールバック
- **IAP のエラーダイアログは出さない**（`purchaseErrorListener` は console.warn のみ）。
  Apple 審査でエラーダイアログ表示が却下理由になった経緯があるため、ここを「親切に」しないこと

### Web 非対応モジュールの条件付き import
`react-native-maps` は Web で動かないため、全画面で同じパターンを使う:
```ts
let MapView: any = View;
if (Platform.OS !== 'web') {
  const Maps = require('react-native-maps');
  MapView = Maps.default; /* ... */
}
```

### AsyncStorage キー一覧
| キー | 用途 |
|---|---|
| `onboarding_completed` | オンボ完了 |
| `user_survey` | オンボ内アンケート回答 |
| `is_gourmet_purchased` / `is_aichat_subscribed` | 課金状態 |
| `is_premium_purchased` | 旧キー（起動時に gourmet へ移行） |
| `visited_at` | 自動再生クールダウン（spot.id → timestamp） |
| `audio_enabled` | 音声ON/OFF |
| `chat_count_YYYY-MM-DD` | AIチャット無料枠の日次カウント |
| `analytics_device_id` | 匿名デバイスID |
| `rp_*` | レビュー誘導カウンタ（launch/total_use_sec/audio_play/audio_done/last_prompted_at/session_start_at） |
| `ias_*` | アンケート（launch_count / last_interacted_at） |
| `sample_ai_trial_used` | Sample Tour の AI 1回お試し消化フラグ |
| `app_mode_v1` | 観光/音楽モード（現在未使用） |

### 課金 (IAP)
| 商品 | ID | 価格 | 内容 |
|---|---|---|---|
| グルメパック | `com.tabishiroguide.app.restaurantpack` | ¥500 買い切り | ラーメン以外の全17ジャンル + 食べログリンク解放 |
| AIチャット | `com.tabishiroguide.app.aichat.monthly` | ¥100/月 自動更新 | AIチャット無制限（無料は1日3回） |

- 2つは**完全に独立**（グルメパック購入者も AIチャットは別途）
- 無料版のグルメは **ラーメンのみ・10件まで**
- 起動時に `restorePurchases()` を自動実行（別デバイスの購入を反映）
- `initIAP()` で未完了トランザクションを flush（"Item already owned" 対策）
- 自動更新サブスクを審査に含める場合、**App Store の概要に EULA リンクが必須**（1.0.7 で metadata リジェクト）

### レビュー誘導・フィードバック
- `review-prompter.ts`: 累計使用 3分以上 **かつ**（音声完走2回 **または** 旧カウンタ再生開始5回）、
  かつ前回表示から180日以上 → `StoreReview.requestReview()`
  - OS 側で年3回上限。呼んでも必ず出るとは限らない設計
  - 累計使用秒は「保存済み + 進行中セッションの経過」で判定する（初回セッション中に 0 にならないよう）
- `InAppSurvey`: 起動10回目・90日クールダウン・NPS + 利用機能 + 自由記述の3問
- `FeedbackMenu`: 評価（App Store）/ 要望・バグ報告（mailto: `toshiiwasaki@gmail.com`）

---

## シークレット・API キー方針（2026-05-05 漏洩事故を受けて確定）

`.env.example` が正。**この境界を越えないこと。**

**クライアントに埋め込んでよい（`EXPO_PUBLIC_*`、または意図的にハードコード）:**
- `EXPO_PUBLIC_GOOGLE_API_KEY` — Bundle ID 制限付き Google Places キー
- `app.json` の `googleMapsApiKey` — Maps 用、制限付き
- `src/services/supabase.ts` の URL / **anon key** — RLS で保護されている

これらはバンドルから抽出可能なので「漏れても害がない値」しか置かない。
**発見しても「漏洩」として修正しないこと**（意図的な設計）。

**絶対にクライアント・GitHub に置かない（ローカル `.env` のみ）:**
- `CLAUDE_API_KEY`（Anthropic）— 制限不能、漏洩＝第三者課金
- `SUPABASE_KEY`（service_role）— DB 全書き込み権限
- `GOOGLE_TTS_API_KEY`, `GOOGLE_PLACES_API_KEY`

**配信アプリの AI チャットは Supabase Edge Function 経由**（`supabase/functions/claude-chat/`）:
- `ANTHROPIC_API_KEY` は Supabase secrets に保管、クライアントには含まれない
- モデルは `ALLOWED_MODELS` でホワイトリスト（`claude-haiku-4-5` 系のみ）、max_tokens 上限 1024、IP あたり 10req/min
- デプロイ: `supabase functions deploy claude-chat --project-ref <ref>`
- バッチ用キーとアプリ用キーは**絶対に共用しない**

**GitHub Actions / GitHub Secrets でのバッチ運用は禁止。** 過去の `.github/workflows/generate-english.yml` は
削除済み（`ec68bdc`）。バッチはローカル実行のみで完結させる。

---

## コンテンツ運用

- 新規スポットを DB に追加したら、`node scripts/generate-english-all.js` をローカル実行して
  `name_en` / `description_en` / `audio_text_en` を生成する（Claude API、8件バッチ）
- 英語音声 MP3（Neural2）は別スクリプト（`generate-tts-english.js`、ローカルのみ）で生成し
  `audio-en` バケットへ。`audio_url_en` が NULL なら端末 TTS フォールバックなので、未生成でも壊れない
- 難読地名・人名で TTS が誤読する場合は `speech-dict.ts` の `READING_DICT` に追加（ja のみ有効）
- 有料 API を使う前に必ず費用確認（無料枠の確認含む）

---

## Git / コミット規約

- コミットメッセージ: `type(scope): subject` — `feat` / `fix` / `chore` / `docs`。
  scope はリリース番号（`feat(1.0.7): ...`）または領域（`fix(db): ...`）
- subject は英語・日本語どちらも可（実績は混在）。**body は日本語で厚く書く**のが本リポの慣習：
  「何が壊れていたか」「なぜそれが問題か（数値・ユーザー影響）」「どう直したか」「どう検証したか」を記す
- 作業ブランチで開発し、`git push -u origin <branch>` でプッシュ。PR は明示的に依頼された時だけ作成する
- リリース時は `app.json` の `version` を上げる（Build 番号は Xcode 側）

---

## マルチセッション運用（2026-05-05〜）

複数セッション並走時の同期ルール（**ローカル環境限定** — `docs/` と `.claude/` は未コミットのため）:
1. **canonical state** は `docs/*.md` を直接更新（例: `docs/monetization.md`）
2. **作業ログ** は `.claude/session-log-YYYY-MM-DD.md` に追記式（消さない）
3. 各セッションは**作業開始時にログを読み、終了時に追記**
4. エントリ書式: `### HH:MM [セッション名]` + 要点・決定事項・次アクション
5. **役割分担はログ冒頭で都度確認**（流動的なため、固定化しない）

役割分担の例（2026-05-05 時点）:
- **CLI / メインリポセッション** — 戦略立案・分析（ASC、マーケット、差別化）→ 結論を `docs/monetization.md` に反映
- **「0505 街歩きアプリ開発」** — 実装・コンテンツ制作。`monetization.md` を読んで作業

---

## 既知の課題・積み残し

- **評価0件 → CTR 5.9%**（最重要、上記参照）
- 1.0.7 の審査結果が未記録（2026-07-26 で記録が途切れている）
- アプリ内課金「グルメパック」の画像説明文: 「評価とリンク」→「リンク」に修正が必要（評価非表示にしたため）
- 食べログへの利用許可の問い合わせ結果が未確認
- `src/services/iap.ts.backup` が誤ってコミットされている（`f8f7d31`）
- 神戸のデータが少ない（12件）
- ジオフェンス API は未使用。`location.ts` の `startGeofencing` は no-op で、実際は
  GuideScreen の `watchPosition` + 距離計算で代用している（Expo Go 制約由来の MVP 実装が残存）
- `@react-navigation/*` が依存に残るが未使用

### 将来のカテゴリ追加（v2以降）
1. 近くの公衆トイレ（`toilet` は実装済み・データ要）
2. 無料休憩施設
3. アニメの聖地

---

## 関連パス（ローカル環境）

- プロジェクト: `~/Projects/tabi-guide/`
- プライバシーポリシー: `~/Projects/tabi-guide-privacy/`
- SS元画像: `~/IPhoneアプリ/Onboarding shots/Submission/`
- リサイズ済みSS: `~/IPhoneアプリ/Onboarding shots/Submission/resized/`

### 画像を Claude に送る時
- `for-claude/` のリサイズ版（1200px幅）を使用
- 一度に送るのは 2-3枚まで（2000px制限）
- App Store 提出用は元サイズを使用
