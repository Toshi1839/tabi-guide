/**
 * MapBrowseScreen (1.0.5) — 都市別 Map 探索画面
 *
 * Browse → By City → 都市選択 → このマップ画面
 * Google Maps 風の体験：指で動かすとスポットが見える "実体験に近い" UX
 *
 * 表示中の地図範囲からスポットを取得 → マーカー表示 → タップで詳細
 * 位置情報を一度も使わずに「東京を歩く」体験を提供。
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Modal,
  ScrollView,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchNearbySpots } from '../services/spots-api';
import { SpeechService } from '../services/speech';
import { Analytics } from '../services/analytics';
import { fetchPlacePhoto } from '../services/place-photo';
import { Spot, SpotCategory } from '../types';

// react-native-maps を条件付き import
let MapView: any = View;
let Marker: any = View;
let PROVIDER_GOOGLE: any = undefined;
if (Platform.OS !== 'web') {
  const Maps = require('react-native-maps');
  MapView = Maps.default;
  Marker = Maps.Marker;
  PROVIDER_GOOGLE = Maps.PROVIDER_GOOGLE;
}

interface Props {
  cityId: string;
  cityName: string;
  centerLat: number;
  centerLng: number;
  language: 'ja' | 'en';
  onBack: () => void;
}

interface RegionState {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

// 観光カテゴリ
const SIGHTSEEING_CATEGORIES: SpotCategory[] = ['temple', 'historical', 'heritage', 'museum', 'viewpoint', 'nature', 'attraction'];

const CATEGORY_EMOJI: Record<string, string> = {
  temple: '🛕',
  historical: '🏯',
  heritage: '🏛️',
  museum: '🖼️',
  viewpoint: '🌄',
  nature: '🌿',
  attraction: '✨',
};

export default function MapBrowseScreen({ cityId, cityName, centerLat, centerLng, language, onBack }: Props) {
  const [region, setRegion] = useState<RegionState>({
    latitude: centerLat,
    longitude: centerLng,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  });
  const [spots, setSpots] = useState<Spot[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
  const regionDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 表示範囲からスポットを取得（debounce付き、race condition 対策つき）
  const fetchSeqRef = useRef(0);
  const loadSpotsForRegion = useCallback(async (r: RegionState) => {
    const seq = ++fetchSeqRef.current;
    // latitudeDelta から半径を計算 (1度 ≒ 111km)
    const radiusM = Math.min(20000, Math.max(500, r.latitudeDelta * 111000 * 0.7));
    setLoading(true);
    try {
      const data = await fetchNearbySpots(r.latitude, r.longitude, radiusM, SIGHTSEEING_CATEGORIES);
      // 新しいリクエストが来ていたら破棄（パンが速いとき）
      if (seq !== fetchSeqRef.current) return;
      // 表示は最大30マーカー（メモリ・描画コスト抑制でクラッシュ防止）
      setSpots(data.slice(0, 30));
    } catch {
      if (seq === fetchSeqRef.current) setSpots([]);
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, []);

  // 初回 + 表示範囲変更時にロード
  useEffect(() => {
    Analytics.trackEvent('map_browse_opened', { city_id: cityId });
    loadSpotsForRegion(region);
    return () => {
      if (regionDebounceRef.current) clearTimeout(regionDebounceRef.current);
    };
  }, [cityId]); // eslint-disable-line

  const handleRegionChangeComplete = (r: RegionState) => {
    setRegion(r);
    if (regionDebounceRef.current) clearTimeout(regionDebounceRef.current);
    // debounce 600ms に増加（連続パン時の API 過呼び防止）
    regionDebounceRef.current = setTimeout(() => loadSpotsForRegion(r), 600);
  };

  const handleMarkerTap = (spot: Spot) => {
    Analytics.trackEvent('map_browse_marker_tapped', { spot_id: spot.id, city_id: cityId });
    setSelectedSpot(spot);
  };

  const t = language === 'en'
    ? { back: '← Back', exploringCity: 'Exploring', hint: 'Drag the map · Pinch to zoom · Tap a marker' }
    : { back: '← 戻る', exploringCity: '探索中', hint: '地図をドラッグ · ピンチで拡大 · マーカーをタップ' };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.backText}>{t.back}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>📍 {t.exploringCity}: {cityName}</Text>
        <Text style={styles.hint}>{t.hint}</Text>
      </View>

      {Platform.OS !== 'web' && (
        <View style={styles.mapWrap}>
          <MapView
            style={styles.map}
            provider={PROVIDER_GOOGLE}
            initialRegion={region}
            onRegionChangeComplete={handleRegionChangeComplete}
            showsUserLocation={false}
            showsPointsOfInterest={true}
            showsCompass={true}
            mapType="standard"
          >
            {spots.map(spot => (
              <Marker
                key={spot.id}
                coordinate={{ latitude: spot.latitude, longitude: spot.longitude }}
                onPress={() => handleMarkerTap(spot)}
              >
                <View style={styles.marker}>
                  <Text style={styles.markerEmoji}>
                    {CATEGORY_EMOJI[spot.category] || '📍'}
                  </Text>
                </View>
              </Marker>
            ))}
          </MapView>
          {loading && (
            <View style={styles.loadingBadge}>
              <ActivityIndicator size="small" color="#4361ee" />
              <Text style={styles.loadingText}>{language === 'en' ? 'Loading spots...' : 'スポット取得中...'}</Text>
            </View>
          )}
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              {language === 'en' ? `${spots.length} spots visible` : `${spots.length}件表示中`}
            </Text>
          </View>
        </View>
      )}

      {/* スポット詳細モーダル */}
      <SpotDetailModal
        spot={selectedSpot}
        language={language}
        onClose={() => setSelectedSpot(null)}
      />
    </SafeAreaView>
  );
}

// ============================================================
// スポット詳細モーダル (写真 + 説明 + 音声)
// ============================================================
function SpotDetailModal({ spot, language, onClose }: { spot: Spot | null; language: 'ja' | 'en'; onClose: () => void }) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (!spot) {
      setPhotoUrl(null);
      return;
    }
    let cancelled = false;
    setPhotoLoading(true);
    fetchPlacePhoto({
      name: spot.name,
      lat: spot.latitude,
      lng: spot.longitude,
      address: spot.address || undefined,
    })
      .then(url => { if (!cancelled) setPhotoUrl(url); })
      .finally(() => { if (!cancelled) setPhotoLoading(false); });
    return () => { cancelled = true; };
  }, [spot?.id]);

  if (!spot) return null;
  const name = language === 'en' ? (spot.name_en || spot.name) : spot.name;
  const desc = language === 'en' ? (spot.description_en || spot.description) : spot.description;
  const audioText = language === 'en' ? (spot.audio_text_en || spot.audio_text) : spot.audio_text;
  const hasAudio = !!(audioText && audioText.trim());

  const handlePlay = async () => {
    if (!hasAudio) return;
    setIsPlaying(true);
    Analytics.trackEvent('map_browse_play_start', { spot_id: spot.id });
    try {
      // onDone で完了/停止を検知 → UI 同期
      await SpeechService.speak(audioText!, language, undefined, () => {
        setIsPlaying(false);
      });
    } catch {
      setIsPlaying(false);
    }
  };
  const handleStop = async () => {
    await SpeechService.stop();
    setIsPlaying(false);
  };
  const handleClose = async () => {
    await SpeechService.stop();
    setIsPlaying(false);
    onClose();
  };

  return (
    <Modal visible={!!spot} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
            <TouchableOpacity onPress={handleClose} style={styles.modalClose}>
              <Text style={{ fontSize: 22 }}>✕</Text>
            </TouchableOpacity>

            {photoLoading ? (
              <View style={styles.photoBox}>
                <ActivityIndicator size="large" color="#4361ee" />
              </View>
            ) : photoUrl ? (
              <Image source={{ uri: photoUrl }} style={styles.photoBox} resizeMode="cover" />
            ) : (
              <View style={[styles.photoBox, { alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ fontSize: 48 }}>{CATEGORY_EMOJI[spot.category] || '📍'}</Text>
              </View>
            )}

            <Text style={styles.modalName}>{name}</Text>
            {spot.address ? <Text style={styles.modalMeta}>📍 {spot.address}</Text> : null}
            {desc ? <Text style={styles.modalDesc}>{desc}</Text> : null}

            {hasAudio ? (
              <TouchableOpacity
                style={[styles.playButton, isPlaying && styles.playButtonActive]}
                onPress={isPlaying ? handleStop : handlePlay}
              >
                <Text style={styles.playButtonIcon}>{isPlaying ? '⏹' : '▶'}</Text>
                <Text style={styles.playButtonText}>
                  {isPlaying
                    ? (language === 'en' ? 'Stop' : '停止')
                    : (language === 'en' ? 'Listen' : '音声を聞く')}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.noAudioBox}>
                <Text style={styles.noAudioText}>
                  {language === 'en' ? 'Audio not available' : '音声は未登録'}
                </Text>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F8FA' },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E4EA',
  },
  backButton: { paddingVertical: 6 },
  backText: { fontSize: 14, color: '#4361ee', fontWeight: '500' },
  title: { fontSize: 18, fontWeight: '700', color: '#1A2230', marginTop: 2 },
  hint: { fontSize: 12, color: '#7A8492', marginTop: 4 },
  mapWrap: { flex: 1 },
  map: { flex: 1 },
  marker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#4361ee',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerEmoji: { fontSize: 18 },
  loadingBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  loadingText: { fontSize: 12, color: '#1A2230', marginLeft: 6, fontWeight: '500' },
  countBadge: {
    position: 'absolute',
    bottom: 16,
    left: 12,
    backgroundColor: 'rgba(26,34,48,0.85)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  countBadgeText: { fontSize: 12, color: '#FFFFFF', fontWeight: '600' },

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
  photoBox: { width: '100%', height: 200, borderRadius: 14, marginTop: 6, backgroundColor: '#E0E4EA' },
  modalName: { fontSize: 20, fontWeight: '700', color: '#1A2230', marginTop: 14 },
  modalMeta: { fontSize: 13, color: '#52606D', marginTop: 4 },
  modalDesc: { fontSize: 14, color: '#1A2230', lineHeight: 21, marginTop: 12 },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4361ee',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 20,
  },
  playButtonActive: { backgroundColor: '#E53E3E' },
  playButtonIcon: { fontSize: 18, color: '#FFFFFF', marginRight: 8 },
  playButtonText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  noAudioBox: {
    paddingVertical: 12,
    backgroundColor: '#F3F5F8',
    borderRadius: 12,
    marginTop: 18,
    alignItems: 'center',
  },
  noAudioText: { fontSize: 13, color: '#7A8492' },
});
