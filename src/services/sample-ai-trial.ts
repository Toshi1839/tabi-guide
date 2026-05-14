/**
 * Sample Tour AI Chat Trial (1.0.5+)
 *
 * Sample Tour で 1 ユーザーあたり 1 回だけ AI チャットを試せる仕組み。
 * DL → サンプル試聴 → 「もっと知りたい」と思った瞬間に AI 回答を返すことで
 * 有料 AI チャット (¥100/月) へのコンバージョン導線を作る。
 *
 * 仕様:
 *   - キー: 'sample_ai_trial_used' (AsyncStorage)
 *   - 値: '1' = 既に使用済み
 *   - 一度使うと再利用不可（プレミアム購入のみが選択肢）
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'sample_ai_trial_used';

export async function isSampleAiTrialUsed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === '1';
  } catch {
    return false;
  }
}

export async function markSampleAiTrialUsed(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, '1');
  } catch {}
}

export async function resetSampleAiTrial(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {}
}
