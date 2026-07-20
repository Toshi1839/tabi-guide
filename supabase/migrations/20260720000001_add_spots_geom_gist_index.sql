-- ============================================================
-- Fix: nearby_spots の全行スキャン → 空間インデックス化
-- ============================================================
-- 症状: 亀有等でガイドスポットが「表示されたり、されなかったり」
--       （カウンター 0/0）。原因は nearby_spots RPC が呼ばれるたびに
--       spots 約125,881行を全行スキャンし、3.7秒かかっていたこと。
--
-- 根本原因: 関数は ST_DWithin(s.geom::geography, ...) と正しく書かれて
--           いたが、geom::geography というキャスト式に一致する GIST
--           インデックスが存在せず、どのインデックスも使えなかった
--           （既存は btree の id / latitude / category のみ）。
--           2026-07-01 の Free Plan（NANO compute）移行後、CPU 不足で
--           このクエリが間欠的に statement_timeout(57014) に達し、
--           アプリが静かにローカルサンプル（松戸のみ）へフォールバック
--           → 亀有では 0 件 → 「0/0」表示。
--
-- 修正: 関数のキャスト式に一致する functional GIST インデックスを追加。
--       ST_DWithin が index scan を使えるようになり ~3700ms → ~100ms。
--       サーバー側のみ。アプリ再ビルド・再審査は不要。
--
-- 検証(2026-07-20): 亀有 半径2km を10連発 → 成功10/10・0.1s前後
--       （修正前は 25% timeout・0.7〜4.8s）。
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_spots_geom_geography
  ON public.spots USING gist ((geom::geography));

ANALYZE public.spots;
