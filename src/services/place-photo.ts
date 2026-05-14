/**
 * Google Places Photo Fetcher
 *
 * SpotCard / SampleTourScreen / BrowseScreen から共通利用される写真取得サービス。
 * EXPO_PUBLIC_GOOGLE_API_KEY (Bundle ID 制限付きの安全なキー) を使用。
 */

const GOOGLE_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_API_KEY || '';

interface FetchOptions {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  maxWidth?: number;
  maxHeight?: number;
}

export async function fetchPlacePhoto(opts: FetchOptions): Promise<string | null> {
  const { name, lat, lng, address, maxWidth = 800, maxHeight = 600 } = opts;
  if (!GOOGLE_API_KEY) return null;

  try {
    const query = address ? `${name} ${address.split(/[0-9０-９]/).shift()?.trim() || ''}`.trim() : name;
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': GOOGLE_API_KEY,
        'X-Goog-FieldMask': 'places.photos',
      },
      body: JSON.stringify({
        textQuery: query,
        locationBias: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: 200,
          },
        },
        languageCode: 'ja',
        maxResultCount: 1,
      }),
    });
    const data = await response.json();
    if (data.places?.[0]?.photos?.[0]?.name) {
      const photoName = data.places[0].photos[0].name;
      const mediaRes = await fetch(
        `https://places.googleapis.com/v1/${photoName}/media?maxHeightPx=${maxHeight}&maxWidthPx=${maxWidth}&key=${GOOGLE_API_KEY}&skipHttpRedirect=true`
      );
      const mediaData = await mediaRes.json();
      if (mediaData.photoUri) return mediaData.photoUri as string;
    }
    return null;
  } catch {
    return null;
  }
}
