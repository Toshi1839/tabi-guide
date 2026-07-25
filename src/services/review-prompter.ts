/**
 * Review Prompter (1.0.5)
 *
 * SKStoreReviewController を介した OS 標準のレビュー誘導ダイアログ。
 * App Store に遷移せず、アプリ内で完結する。Apple のルール:
 *   - 年に最大 3 回までしか実表示されない（OS 側が自動制御）
 *   - 過剰表示は逆効果なので、ユーザーが成功体験を得た直後にトリガーする
 *
 * 起動条件（複数満たした時のみ requestReview を呼ぶ）:
 *   - 累計使用 3 分以上（進行中セッションを含む）
 *   - 音声ガイド完走 2 回以上（または旧カウンタの再生開始 5 回以上）
 *   - 最後の表示から 180 日以上経過
 *
 * 1.0.7 で閾値を再調整（2026-07-25）:
 *   旧条件は「起動5回 AND 累計30分 AND 再生5回」の AND 三条件で、
 *   D1 リテンション 7% の実態では到達者がほぼ存在せず、リリース3ヶ月で
 *   評価 0 件（US/JP とも「評価件数が不十分」表示）→ 検索タイルに星が出ず
 *   インプ→閲覧 CTR 5.9% を押し下げる閉じたループになっていた。
 *   1.0.6 で Sample Tour + 英語 Neural2 音声が入り「自宅・GPS なし・初回
 *   セッション」で完結した成功体験が可能になったため、その瞬間に依頼できる
 *   閾値へ引き下げる。満足の証拠として「再生開始」ではなく「完走」を採用。
 *
 * 参考: docs/monetization.md §9 「ユーザーフィードバック収集の設計」
 */

import * as StoreReview from 'expo-store-review';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ============================================================
// AsyncStorage キー
// ============================================================
const KEY_LAUNCH_COUNT      = 'rp_launch_count';
const KEY_TOTAL_USE_SEC     = 'rp_total_use_sec';
const KEY_AUDIO_PLAY_COUNT  = 'rp_audio_play_count';   // 再生「開始」回数（1.0.5 からの旧カウンタ）
const KEY_AUDIO_DONE_COUNT  = 'rp_audio_done_count';   // 再生「完走」回数（1.0.7 追加）
const KEY_LAST_PROMPTED_AT  = 'rp_last_prompted_at';   // ISO datetime
const KEY_SESSION_START_AT  = 'rp_session_start_at';   // ISO datetime

// ============================================================
// 閾値
// ============================================================
const THRESHOLD_TOTAL_USE_SEC    = 3 * 60;   // 3 分（進行中セッションを含めて判定）
const THRESHOLD_AUDIO_DONE_COUNT = 2;        // 完走 2 回
// 旧ユーザー救済: 1.0.6 以前に「再生開始 5 回」を満たしていたのに旧 AND 条件
// （起動5回 + 累計30分）で一度も依頼されなかった層を、更新直後に対象化する
const LEGACY_AUDIO_PLAY_COUNT    = 5;
const COOLDOWN_DAYS_AFTER_PROMPT = 180;

// ============================================================
// 公開 API
// ============================================================

/**
 * アプリ起動時に呼ぶ。起動回数 + セッション開始時刻を記録。
 */
export async function onAppLaunch(): Promise<void> {
  try {
    const count = parseInt((await AsyncStorage.getItem(KEY_LAUNCH_COUNT)) || '0', 10) + 1;
    await AsyncStorage.setItem(KEY_LAUNCH_COUNT, String(count));
    await AsyncStorage.setItem(KEY_SESSION_START_AT, new Date().toISOString());
  } catch {}
}

/**
 * アプリがバックグラウンドに遷移する時に呼ぶ。セッション時間を累積。
 */
export async function onAppBackground(): Promise<void> {
  try {
    const startedAtStr = await AsyncStorage.getItem(KEY_SESSION_START_AT);
    if (!startedAtStr) return;
    const startedAt = new Date(startedAtStr).getTime();
    const now = Date.now();
    const sessionSec = Math.max(0, Math.floor((now - startedAt) / 1000));
    if (sessionSec === 0) return;
    const total = parseInt((await AsyncStorage.getItem(KEY_TOTAL_USE_SEC)) || '0', 10) + sessionSec;
    await AsyncStorage.setItem(KEY_TOTAL_USE_SEC, String(total));
    await AsyncStorage.removeItem(KEY_SESSION_START_AT);
  } catch {}
}

/**
 * 音声ガイド再生回数を加算（音声開始時に呼ぶ）。
 */
export async function onAudioPlay(): Promise<void> {
  try {
    const count = parseInt((await AsyncStorage.getItem(KEY_AUDIO_PLAY_COUNT)) || '0', 10) + 1;
    await AsyncStorage.setItem(KEY_AUDIO_PLAY_COUNT, String(count));
  } catch {}
}

/**
 * 音声ガイドを最後まで再生し終えた時に呼ぶ（1.0.7 追加）。
 * 「開始」ではなく「完走」が満足の証拠なので、レビュー依頼の主条件に使う。
 */
export async function onAudioComplete(): Promise<void> {
  try {
    const count = parseInt((await AsyncStorage.getItem(KEY_AUDIO_DONE_COUNT)) || '0', 10) + 1;
    await AsyncStorage.setItem(KEY_AUDIO_DONE_COUNT, String(count));
  } catch {}
}

/**
 * 累計使用秒数を返す。保存済みの累計に「進行中セッションの経過時間」を加算する。
 *
 * 重要: KEY_TOTAL_USE_SEC はバックグラウンド遷移時にしか加算されないため、
 * 保存値だけで判定すると初回セッション中は常に 0 になり、
 * 「自宅で Sample Tour を完走した直後に依頼する」という 1.0.7 の狙いが成立しない。
 */
async function getEffectiveTotalUseSec(): Promise<number> {
  const stored = parseInt((await AsyncStorage.getItem(KEY_TOTAL_USE_SEC)) || '0', 10);
  const startedAtStr = await AsyncStorage.getItem(KEY_SESSION_START_AT);
  if (!startedAtStr) return stored;
  const startedAt = new Date(startedAtStr).getTime();
  if (Number.isNaN(startedAt)) return stored;
  const sessionSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  return stored + sessionSec;
}

/**
 * 成功体験直後（音声ガイド完了時など）に呼ぶ。
 * 起動条件を満たしていれば SKStoreReviewController を呼び出す。
 *
 * Apple のルールで年 3 回までしか実表示されないため、呼んでも
 * 必ず出るとは限らない。OS 側に判断を委ねる設計。
 */
export async function maybeRequestReview(): Promise<void> {
  try {
    if (!(await StoreReview.isAvailableAsync())) return;
    if (!(await StoreReview.hasAction())) return;

    // クールダウン
    const lastStr = await AsyncStorage.getItem(KEY_LAST_PROMPTED_AT);
    if (lastStr) {
      const last = new Date(lastStr).getTime();
      const daysSince = (Date.now() - last) / (1000 * 60 * 60 * 24);
      if (daysSince < COOLDOWN_DAYS_AFTER_PROMPT) return;
    }

    // 閾値判定（1.0.7: 起動回数の条件は撤廃。初回セッションでも成立しうる）
    const totalSec   = await getEffectiveTotalUseSec();
    const doneCount  = parseInt((await AsyncStorage.getItem(KEY_AUDIO_DONE_COUNT)) || '0', 10);
    const playCount  = parseInt((await AsyncStorage.getItem(KEY_AUDIO_PLAY_COUNT)) || '0', 10);

    if (totalSec < THRESHOLD_TOTAL_USE_SEC) return;
    // 完走 2 回、または旧カウンタで再生開始 5 回（1.0.6 以前からの熱心なユーザー）
    if (doneCount < THRESHOLD_AUDIO_DONE_COUNT && playCount < LEGACY_AUDIO_PLAY_COUNT) return;

    // 条件 OK → OS にレビュー誘導を依頼
    await StoreReview.requestReview();
    await AsyncStorage.setItem(KEY_LAST_PROMPTED_AT, new Date().toISOString());
  } catch {
    // 失敗してもユーザー体験に影響しない（致命的でない）
  }
}

/**
 * デバッグ・テスト用: 各カウンタの現状を取得
 */
export async function getCounters(): Promise<{
  launch: number;
  totalSec: number;
  audioPlay: number;
  audioDone: number;
  lastPromptedAt: string | null;
}> {
  return {
    launch:    parseInt((await AsyncStorage.getItem(KEY_LAUNCH_COUNT)) || '0', 10),
    totalSec:  await getEffectiveTotalUseSec(),
    audioPlay: parseInt((await AsyncStorage.getItem(KEY_AUDIO_PLAY_COUNT)) || '0', 10),
    audioDone: parseInt((await AsyncStorage.getItem(KEY_AUDIO_DONE_COUNT)) || '0', 10),
    lastPromptedAt: await AsyncStorage.getItem(KEY_LAST_PROMPTED_AT),
  };
}
