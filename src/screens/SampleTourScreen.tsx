/**
 * SampleTourScreen — 1.0.5 のリテンション改善主軸
 *
 * 設計目標:
 *   - DL 後の初回起動で **30秒以内に「これは何のアプリか」を理解**
 *   - 位置情報なし・オフラインで音声ガイドが再生できる
 *   - 5スポットで日本旅行の主要体験を網羅
 *
 * 参考: docs/monetization.md §9
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  Modal,
  ScrollView,
  Platform,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SAMPLE_TOUR_SPOTS, SampleTourSpot } from '../data/sample-tour-spots';
import { SpeechService } from '../services/speech';
import { Analytics } from '../services/analytics';
import { fetchPlacePhoto } from '../services/place-photo';
import { isSampleAiTrialUsed, markSampleAiTrialUsed } from '../services/sample-ai-trial';
import { sendChatMessage } from '../services/claude-chat';
import { fetchNearbySpots } from '../services/spots-api';
import { Spot, SpotCategory } from '../types';

// react-native-maps を条件付き import (GuideScreen と同じパターン)
let MapView: any = View;
let Marker: any = View;
let Callout: any = View;
let PROVIDER_GOOGLE: any = undefined;
if (Platform.OS !== 'web') {
  const Maps = require('react-native-maps');
  MapView = Maps.default;
  Marker = Maps.Marker;
  Callout = Maps.Callout;
  PROVIDER_GOOGLE = Maps.PROVIDER_GOOGLE;
}

// 周辺スポットのカテゴリ（観光向け）
const NEARBY_CATEGORIES: SpotCategory[] = ['temple', 'historical', 'heritage', 'museum', 'viewpoint', 'nature', 'attraction'];

const NEARBY_CATEGORY_EMOJI: Record<string, string> = {
  temple: '🛕',
  historical: '🏯',
  heritage: '🏛️',
  museum: '🖼️',
  viewpoint: '🌄',
  nature: '🌿',
  attraction: '✨',
};

interface Props {
  language: 'ja' | 'en';
  onClose: () => void;
}

export default function SampleTourScreen({ language, onClose }: Props) {
  const [selectedSpot, setSelectedSpot] = useState<SampleTourSpot | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    Analytics.trackEvent('sample_tour_opened', { language });
  }, [language]);

  const handleSelect = (spot: SampleTourSpot) => {
    Analytics.trackEvent('sample_tour_spot_tapped', {
      spot_id: spot.id,
      spot_name: spot.name_en,
    });
    setSelectedSpot(spot);
  };

  const handlePlay = async (spot: SampleTourSpot) => {
    setIsPlaying(true);
    Analytics.trackEvent('sample_tour_play_start', {
      spot_id: spot.id,
      language,
    });
    try {
      const text = language === 'en' ? spot.audio_text_en : spot.audio_text_ja;
      // 1.0.5: 英語は事前生成 Neural2 MP3 があれば優先 (なければ端末 TTS)
      const audioUrl = language === 'en' ? spot.audio_url_en : undefined;
      // onDone コールバックで完了/停止を検知 → UI 状態を同期
      await SpeechService.speak(text, language, audioUrl, () => {
        setIsPlaying(false);
        Analytics.trackEvent('sample_tour_completed', { spot_id: spot.id, language });
      });
    } catch (e) {
      Analytics.trackEvent('sample_tour_play_failed', { spot_id: spot.id });
      setIsPlaying(false);
    }
  };

  const handleStop = async () => {
    await SpeechService.stop();
    setIsPlaying(false);
  };

  const handleCloseModal = async () => {
    await SpeechService.stop();
    setIsPlaying(false);
    setSelectedSpot(null);
  };

  const t = language === 'en'
    ? {
        screenTitle: 'Sample Tours',
        screenSubtitle: 'Hear what tabi-guide sounds like — no location needed',
        listenButton: 'Listen to Audio Guide',
        stopButton: 'Stop',
        closeButton: 'Close',
        back: '← Back',
      }
    : {
        screenTitle: 'サンプル音声ガイド',
        screenSubtitle: 'tabi-guideの音声ガイドを試聴。位置情報なしで再生可能',
        listenButton: '音声ガイドを聞く',
        stopButton: '停止',
        closeButton: '閉じる',
        back: '← 戻る',
      };

  const renderItem = ({ item }: { item: SampleTourSpot }) => {
    const name = language === 'en' ? item.name_en : item.name;
    const tagline = language === 'en' ? item.tagline_en : item.tagline_ja;
    return (
      <TouchableOpacity style={styles.card} onPress={() => handleSelect(item)}>
        <View style={styles.cardIcon}>
          <Text style={styles.cardEmoji}>{item.emoji}</Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardCity}>{item.city}</Text>
          <Text style={styles.cardName} numberOfLines={1}>{name}</Text>
          <Text style={styles.cardTagline} numberOfLines={2}>{tagline}</Text>
        </View>
        <Text style={styles.cardChevron}>›</Text>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backButton}>
          <Text style={styles.backText}>{t.back}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>🎧 {t.screenTitle}</Text>
        <Text style={styles.subtitle}>{t.screenSubtitle}</Text>
      </View>

      <FlatList
        data={SAMPLE_TOUR_SPOTS}
        keyExtractor={(s) => s.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
      />

      <SampleTourDetailModal
        spot={selectedSpot}
        language={language}
        isPlaying={isPlaying}
        onPlay={handlePlay}
        onStop={handleStop}
        onClose={handleCloseModal}
        t={t}
      />
    </SafeAreaView>
  );
}

// ============================================================
// 詳細モーダル — 実スポット詳細 (写真 + 説明 + 音声 + AI Trial)
// ============================================================
interface ModalProps {
  spot: SampleTourSpot | null;
  language: 'ja' | 'en';
  isPlaying: boolean;
  onPlay: (spot: SampleTourSpot) => void;
  onStop: () => void;
  onClose: () => void;
  t: { listenButton: string; stopButton: string; closeButton: string };
}

function SampleTourDetailModal({ spot, language, isPlaying, onPlay, onStop, onClose, t }: ModalProps) {
  // 写真と AI Trial 状態は spot が変わるたびにリセット
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [trialUsed, setTrialUsed] = useState(true); // 初期 true で誤呼び防止
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAsking, setAiAsking] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  // 1.0.5 (Build 46): 周辺スポット (中心スポット周辺 1km 以内、最大 20件)
  const [nearbySpots, setNearbySpots] = useState<Spot[]>([]);
  // Build 48: 周辺スポット取得中フラグ（初回コールドスタート対策）
  const [nearbyLoading, setNearbyLoading] = useState(false);
  // 周辺スポットの音声再生状態 (タップしたピンの id)
  const [playingNearbyId, setPlayingNearbyId] = useState<string | null>(null);

  useEffect(() => {
    if (!spot) {
      setPhotoUrl(null);
      setAiQuestion('');
      setAiAnswer(null);
      setAiError(null);
      setNearbySpots([]);
      setNearbyLoading(false);
      setPlayingNearbyId(null);
      return;
    }
    // スポット切替時にも周辺音声状態リセット
    setPlayingNearbyId(null);
    // 写真取得 (cancellable)
    let cancelled = false;
    setPhotoLoading(true);
    fetchPlacePhoto({
      name: spot.name,
      lat: spot.latitude,
      lng: spot.longitude,
    })
      .then(url => { if (!cancelled) setPhotoUrl(url); })
      .finally(() => { if (!cancelled) setPhotoLoading(false); });
    // Trial 使用状況確認
    isSampleAiTrialUsed().then(used => { if (!cancelled) setTrialUsed(used); });
    // 周辺スポット取得 (半径 1km、観光カテゴリ、最大 20件)
    setNearbyLoading(true);
    setNearbySpots([]);
    fetchNearbySpots(spot.latitude, spot.longitude, 1000, NEARBY_CATEGORIES)
      .then(data => {
        if (cancelled) return;
        // 中心スポット自身 (db_spot_id) は除外
        const filtered = data.filter(s => s.id !== spot.db_spot_id).slice(0, 20);
        setNearbySpots(filtered);
      })
      .catch(() => { if (!cancelled) setNearbySpots([]); })
      .finally(() => { if (!cancelled) setNearbyLoading(false); });
    return () => { cancelled = true; };
  }, [spot?.id]);

  // 周辺スポットの音声再生
  const handleNearbyPlay = async (s: Spot) => {
    const text = language === 'en' ? (s.audio_text_en || s.audio_text || '') : (s.audio_text || '');
    if (!text) return;
    setPlayingNearbyId(s.id);
    Analytics.trackEvent('sample_nearby_play', { spot_id: s.id, lang: language });
    try {
      // 1.0.5: 事前生成 MP3 があれば優先 (en: Neural2 / ja: WaveNet)
      const audioUrl = language === 'en' ? s.audio_url_en : s.audio_url;
      await SpeechService.speak(text, language, audioUrl, () => {
        setPlayingNearbyId(curr => (curr === s.id ? null : curr));
      });
    } catch {
      setPlayingNearbyId(null);
    }
  };
  const handleNearbyStop = async () => {
    await SpeechService.stop();
    setPlayingNearbyId(null);
  };

  if (!spot) return null;
  const name = language === 'en' ? spot.name_en : spot.name;
  const tagline = language === 'en' ? spot.tagline_en : spot.tagline_ja;
  const description = language === 'en' ? spot.description_en : spot.description_ja;
  const audioText = language === 'en' ? spot.audio_text_en : spot.audio_text_ja;

  // AI Trial: spot を擬似 Spot オブジェクトとして claude-chat に渡す
  const handleAskAi = async () => {
    if (!aiQuestion.trim() || aiAsking) return;
    if (trialUsed) return;
    setAiAsking(true);
    setAiError(null);
    setAiAnswer(null);
    try {
      const pseudoSpot: Spot = {
        id: spot.db_spot_id || spot.id,
        name: spot.name,
        name_en: spot.name_en,
        description: description,
        description_en: spot.description_en,
        audio_text: spot.audio_text_ja,
        audio_text_en: spot.audio_text_en,
        category: 'temple', // Spot 型必須、適当な観光向け値
        latitude: spot.latitude,
        longitude: spot.longitude,
        radius: 50,
        address: '',
      } as Spot;
      // isPremium=true で渡すと無料枠制限を回避 (Sample Trial は別カウント)
      const { reply, error } = await sendChatMessage(
        aiQuestion.trim(),
        pseudoSpot,
        [],
        language,
        true
      );
      if (error) {
        setAiError(error);
      } else {
        setAiAnswer(reply);
        await markSampleAiTrialUsed();
        setTrialUsed(true);
        Analytics.trackEvent('sample_ai_trial_used', { spot_id: spot.id });
      }
    } catch (e: any) {
      setAiError(e?.message || 'Network error');
    } finally {
      setAiAsking(false);
    }
  };

  const t2 = language === 'en'
    ? {
        askAi: 'Ask AI about this spot',
        askAiSubtitle: '1 free question — try the AI guide',
        askAiInputPlaceholder: 'e.g. What\'s the best time to visit?',
        askAiSend: 'Send',
        askAiUsed: '✓ Trial used — upgrade for unlimited',
        aiThinking: 'AI is thinking...',
      }
    : {
        askAi: 'AIに質問してみる',
        askAiSubtitle: '1回限り無料 — AIガイドを試せます',
        askAiInputPlaceholder: '例: ベストな訪問時期は？',
        askAiSend: '送信',
        askAiUsed: '✓ 体験済み — プレミアム購入で無制限',
        aiThinking: 'AI が考えています...',
      };

  return (
    <Modal visible={!!spot} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.modalSheet}>
          <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            <TouchableOpacity onPress={onClose} style={styles.modalClose}>
              <Text style={{ fontSize: 22 }}>✕</Text>
            </TouchableOpacity>

            {/* 写真ヘッダー (Google Places から取得) */}
            {photoLoading ? (
              <View style={styles.photoBox}>
                <ActivityIndicator size="large" color="#4361ee" />
              </View>
            ) : photoUrl ? (
              <View style={styles.photoBox}>
                <Image source={{ uri: photoUrl }} style={styles.photo} resizeMode="cover" />
                <View style={styles.photoBadge}>
                  <Text style={styles.photoBadgeText}>{spot.emoji} {spot.city}</Text>
                </View>
              </View>
            ) : (
              <View style={styles.photoFallback}>
                <Text style={styles.modalEmoji}>{spot.emoji}</Text>
              </View>
            )}

            <View style={styles.modalHeader}>
              <Text style={styles.modalName}>{name}</Text>
              <Text style={styles.modalTagline}>{tagline}</Text>
            </View>

            {/* 地図プレビュー + 周辺スポット探索 — 「ご近所散策」体験 */}
            {Platform.OS !== 'web' && (
              <View style={styles.mapContainer}>
                <MapView
                  // Build 48: nearbySpots が空→件数あり に変わったら MapView を再マウントして
                  // マーカー取りこぼし（初回コールドスタート）を防ぐ
                  key={`map-${spot.id}-${nearbySpots.length > 0 ? 'with-nearby' : 'central-only'}`}
                  style={styles.map}
                  provider={PROVIDER_GOOGLE}
                  initialRegion={{
                    latitude: spot.latitude,
                    longitude: spot.longitude,
                    latitudeDelta: 0.012,
                    longitudeDelta: 0.012,
                  }}
                  scrollEnabled={true}
                  zoomEnabled={true}
                  pitchEnabled={false}
                  rotateEnabled={false}
                  showsUserLocation={false}
                  showsPointsOfInterest={true}
                  showsCompass={false}
                  mapType="standard"
                >
                  {/* 中心スポット (Sample Tour で選んだスポット) — 強調マーカー */}
                  <Marker
                    coordinate={{
                      latitude: spot.latitude,
                      longitude: spot.longitude,
                    }}
                    title={name}
                    description={tagline}
                  >
                    <View style={styles.mapMarkerCentral}>
                      <Text style={styles.mapMarkerEmoji}>{spot.emoji}</Text>
                    </View>
                  </Marker>

                  {/* 周辺スポット — 通常マーカー + Callout */}
                  {nearbySpots.map(ns => {
                    const nsName = language === 'en' ? (ns.name_en || ns.name) : ns.name;
                    const playing = playingNearbyId === ns.id;
                    const hasAudio = !!((language === 'en' ? (ns.audio_text_en || ns.audio_text) : ns.audio_text) || '').trim();
                    return (
                      <Marker
                        key={ns.id}
                        coordinate={{ latitude: ns.latitude, longitude: ns.longitude }}
                      >
                        <View style={styles.mapMarkerNearby}>
                          <Text style={styles.mapMarkerNearbyEmoji}>
                            {NEARBY_CATEGORY_EMOJI[ns.category] || '📍'}
                          </Text>
                        </View>
                        {/* タップで Callout (吹き出し) — モーダルではなく地図内ポップアップ */}
                        <Callout
                          tooltip={false}
                          onPress={() => {
                            if (!hasAudio) return;
                            if (playing) handleNearbyStop();
                            else handleNearbyPlay(ns);
                          }}
                        >
                          <View style={styles.calloutBox}>
                            <Text style={styles.calloutName} numberOfLines={1}>{nsName}</Text>
                            {ns.address ? (
                              <Text style={styles.calloutAddress} numberOfLines={1}>{ns.address}</Text>
                            ) : null}
                            {hasAudio ? (
                              <Text style={styles.calloutAction}>
                                {playing
                                  ? (language === 'en' ? '⏹ Tap to stop' : '⏹ タップで停止')
                                  : (language === 'en' ? '▶ Tap to listen' : '▶ タップで音声再生')}
                              </Text>
                            ) : (
                              <Text style={styles.calloutNoAudio}>
                                {language === 'en' ? 'No audio yet' : '音声なし'}
                              </Text>
                            )}
                          </View>
                        </Callout>
                      </Marker>
                    );
                  })}
                </MapView>
                <View style={styles.mapHintBox}>
                  <Text style={styles.mapHintText}>
                    {nearbyLoading
                      ? (language === 'en' ? '📍 Loading nearby spots…' : '📍 周辺スポットを読み込み中…')
                      : (language === 'en'
                          ? `📍 ${nearbySpots.length} nearby spots · Tap pins to explore`
                          : `📍 周辺 ${nearbySpots.length} スポット · ピンをタップで音声再生`)}
                  </Text>
                </View>
              </View>
            )}

            <Text style={styles.modalDescription}>{description}</Text>

            {/* 大きな再生ボタン */}
            <TouchableOpacity
              style={[styles.playButton, isPlaying && styles.playButtonActive]}
              onPress={() => (isPlaying ? onStop() : onPlay(spot))}
            >
              <Text style={styles.playButtonIcon}>{isPlaying ? '⏹' : '▶'}</Text>
              <Text style={styles.playButtonText}>
                {isPlaying ? t.stopButton : t.listenButton}
              </Text>
            </TouchableOpacity>

            {/* AI Trial セクション */}
            <View style={styles.aiSection}>
              <Text style={styles.aiSectionTitle}>🤖 {t2.askAi}</Text>
              {!trialUsed ? (
                <>
                  <Text style={styles.aiSectionSubtitle}>{t2.askAiSubtitle}</Text>
                  <TextInput
                    style={styles.aiInput}
                    value={aiQuestion}
                    onChangeText={setAiQuestion}
                    placeholder={t2.askAiInputPlaceholder}
                    placeholderTextColor="#A6B0C2"
                    editable={!aiAsking}
                    maxLength={120}
                    multiline
                  />
                  <TouchableOpacity
                    style={[styles.aiSendButton, (!aiQuestion.trim() || aiAsking) && styles.aiSendButtonDisabled]}
                    onPress={handleAskAi}
                    disabled={!aiQuestion.trim() || aiAsking}
                  >
                    {aiAsking ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.aiSendButtonText}>{t2.askAiSend}</Text>
                    )}
                  </TouchableOpacity>
                  {aiError && <Text style={styles.aiError}>{aiError}</Text>}
                </>
              ) : aiAnswer ? null : (
                <Text style={styles.aiUsedText}>{t2.askAiUsed}</Text>
              )}
              {aiAnswer && (
                <View style={styles.aiAnswerBox}>
                  <Text style={styles.aiAnswerText}>{aiAnswer}</Text>
                  <Text style={styles.aiUsedTextSmall}>{t2.askAiUsed}</Text>
                </View>
              )}
            </View>

            {/* 朗読テキストもスクロール可能に表示（学習用） */}
            <Text style={styles.transcript}>{audioText}</Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ============================================================
// Styles
// ============================================================
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F8FA' },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E4EA',
    backgroundColor: '#FFFFFF',
  },
  backButton: { paddingVertical: 6 },
  backText: { fontSize: 14, color: '#4361ee', fontWeight: '500' },
  title: { fontSize: 22, fontWeight: '700', color: '#1A2230', marginTop: 4 },
  subtitle: { fontSize: 13, color: '#7A8492', marginTop: 4 },
  listContent: { paddingHorizontal: 12, paddingVertical: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  cardIcon: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#EEF1F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardEmoji: { fontSize: 32 },
  cardBody: { flex: 1, marginLeft: 14 },
  cardCity: { fontSize: 11, color: '#7A8492', fontWeight: '500', letterSpacing: 0.5 },
  cardName: { fontSize: 16, fontWeight: '600', color: '#1A2230', marginTop: 2 },
  cardTagline: { fontSize: 12, color: '#52606D', marginTop: 4 },
  cardChevron: { fontSize: 28, color: '#C9CFD8', marginLeft: 8 },

  // モーダル
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 16,
    maxHeight: '88%',
  },
  modalClose: { alignSelf: 'flex-end', padding: 4 },
  modalHeader: { alignItems: 'center', marginVertical: 12 },
  modalEmoji: { fontSize: 56 },
  modalCity: { fontSize: 12, color: '#7A8492', fontWeight: '500', marginTop: 8, letterSpacing: 0.8 },
  modalName: { fontSize: 22, fontWeight: '700', color: '#1A2230', marginTop: 4, textAlign: 'center' },
  modalTagline: { fontSize: 14, color: '#52606D', marginTop: 6, textAlign: 'center' },
  modalDescription: { fontSize: 14, color: '#1A2230', lineHeight: 21, marginTop: 12 },
  mapContainer: {
    height: 220,
    marginTop: 16,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#E0E4EA',
  },
  map: { flex: 1 },
  mapMarker: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 2,
    borderColor: '#4361ee',
  },
  mapMarkerEmoji: { fontSize: 22 },
  // 中心スポット (Sample Tour 5)
  mapMarkerCentral: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 3,
    borderColor: '#E53E3E',
  },
  // 周辺スポット
  mapMarkerNearby: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    borderWidth: 1.5,
    borderColor: '#4361ee',
  },
  mapMarkerNearbyEmoji: { fontSize: 16 },
  // Callout (地図内吹き出し)
  calloutBox: {
    minWidth: 160,
    maxWidth: 240,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  calloutName: { fontSize: 13, fontWeight: '700', color: '#1A2230' },
  calloutAddress: { fontSize: 11, color: '#7A8492', marginTop: 2 },
  calloutAction: { fontSize: 12, color: '#4361ee', fontWeight: '600', marginTop: 6 },
  calloutNoAudio: { fontSize: 11, color: '#A6B0C2', marginTop: 6 },
  mapHintBox: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    backgroundColor: 'rgba(26,34,48,0.8)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  mapHintText: { fontSize: 11, color: '#FFFFFF', fontWeight: '500' },
  // 写真
  photoBox: {
    height: 200,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#E0E4EA',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  photo: { width: '100%', height: '100%' },
  photoBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(26,34,48,0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  photoBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  photoFallback: {
    height: 200,
    borderRadius: 14,
    backgroundColor: '#EEF1F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  // AI Trial
  aiSection: {
    marginTop: 20,
    padding: 16,
    backgroundColor: '#F4F7FF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D9E2FF',
  },
  aiSectionTitle: { fontSize: 15, fontWeight: '700', color: '#1A2230' },
  aiSectionSubtitle: { fontSize: 12, color: '#52606D', marginTop: 4 },
  aiInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D7DCE2',
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
    minHeight: 64,
    fontSize: 14,
    color: '#1A2230',
    textAlignVertical: 'top',
  },
  aiSendButton: {
    marginTop: 10,
    paddingVertical: 12,
    backgroundColor: '#4361ee',
    borderRadius: 10,
    alignItems: 'center',
  },
  aiSendButtonDisabled: { backgroundColor: '#C9CFD8' },
  aiSendButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  aiError: { color: '#E53E3E', fontSize: 12, marginTop: 8 },
  aiUsedText: { fontSize: 12, color: '#7A8492', marginTop: 8 },
  aiUsedTextSmall: { fontSize: 11, color: '#7A8492', marginTop: 8 },
  aiAnswerBox: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#4361ee',
  },
  aiAnswerText: { fontSize: 14, color: '#1A2230', lineHeight: 21 },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4361ee',
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 20,
  },
  playButtonActive: { backgroundColor: '#E53E3E' },
  playButtonIcon: { fontSize: 18, color: '#FFFFFF', marginRight: 8 },
  playButtonText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  transcript: {
    fontSize: 13,
    color: '#52606D',
    lineHeight: 20,
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E0E4EA',
  },
});
