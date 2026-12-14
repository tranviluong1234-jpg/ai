import { getNativeBridge } from '../bridge/runtimeEnv';

export interface GpsAddressResult {
  lat: number;
  lng: number;
  address: string;
  city?: string;
}

export interface PickedContactResult {
  name: string;
  phone: string;
  source: 'android_native' | 'web_contacts' | 'crm_fallback';
}

export function buildApiUrl(path: string, serverBaseUrl?: string): string {
  const cleanBase = (serverBaseUrl || '').trim().replace(/\/+$/, '');
  if (!cleanBase) return path;
  return `${cleanBase}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number,
  serverBaseUrl?: string
): Promise<{ address: string; city?: string }> {
  // Try app server proxy first
  try {
    const res = await fetch(
      buildApiUrl(`/api/geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`, serverBaseUrl)
    );
    if (res.ok) {
      const data = (await res.json()) as { address?: string; city?: string };
      if (data.address) {
        return { address: data.address, city: data.city };
      }
    }
  } catch {
    // Fallback below for offline/standalone APK
  }

  // Direct Nominatim CORS fallback for standalone APK
  try {
    const directRes = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&accept-language=vi`
    );
    if (directRes.ok) {
      const data = (await directRes.json()) as {
        display_name?: string;
        address?: { city?: string; town?: string; state?: string; province?: string };
      };
      const city =
        data.address?.city || data.address?.town || data.address?.state || data.address?.province;
      if (data.display_name) {
        return { address: data.display_name, city };
      }
    }
  } catch {
    // Fallback to raw coordinates
  }

  return { address: `${lat.toFixed(6)}, ${lng.toFixed(6)}` };
}

export async function locateCurrentGpsAddress(serverBaseUrl?: string): Promise<GpsAddressResult> {
  let geoApi: Geolocation | undefined;
  try {
    geoApi = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
  } catch {
    geoApi = undefined;
  }
  if (!geoApi) {
    throw new Error('Thiết bị hoặc khung Preview không hỗ trợ định vị GPS.');
  }

  const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
    let settled = false;
    const outerTimer = globalThis.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject({ code: 3 } as GeolocationPositionError);
      }
    }, 13_500);
    try {
      geoApi.getCurrentPosition(
        (p) => {
          if (settled) return;
          settled = true;
          globalThis.clearTimeout(outerTimer);
          resolve(p);
        },
        (err) => {
          if (settled) return;
          settled = true;
          globalThis.clearTimeout(outerTimer);
          reject(err);
        },
        {
          enableHighAccuracy: true,
          timeout: 12_000,
          maximumAge: 15_000,
        }
      );
    } catch (err) {
      if (!settled) {
        settled = true;
        globalThis.clearTimeout(outerTimer);
        reject(err);
      }
    }
  }).catch((err: GeolocationPositionError) => {
    if (err?.code === 1) {
      throw new Error('Quyền vị trí bị từ chối. Hãy bật GPS và cấp quyền vị trí.');
    }
    if (err?.code === 2) {
      throw new Error('Không xác định được tín hiệu GPS hiện tại.');
    }
    throw new Error('Quá thời gian chờ định vị GPS.');
  });

  const lat = pos.coords.latitude;
  const lng = pos.coords.longitude;
  const geo = await reverseGeocodeCoords(lat, lng, serverBaseUrl);

  return {
    lat,
    lng,
    address: geo.address,
    city: geo.city,
  };
}

export function getGoogleMapsUrl(address?: string, lat?: number, lng?: number): string {
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  const q = (address || '').trim();
  if (!q) return 'https://www.google.com/maps';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export async function tryPickNativeOrWebContact(): Promise<
  | { status: 'picked'; contact: PickedContactResult }
  | { status: 'needs_crm_picker' }
  | { status: 'cancelled' }
> {
  // 1. Android APK Native Bridge Contact Picker
  const bridge = getNativeBridge();
  if (bridge?.pickContact) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          window.removeEventListener('viluong-contact-picked', onPicked);
          resolve({ status: 'cancelled' });
        }
      }, 30_000);

      const onPicked = (ev: Event) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        window.removeEventListener('viluong-contact-picked', onPicked);
        const detail = (ev as CustomEvent<{ name?: string; phone?: string; cancelled?: boolean }>).detail;
        if (!detail || detail.cancelled) {
          resolve({ status: 'cancelled' });
          return;
        }
        resolve({
          status: 'picked',
          contact: {
            name: (detail.name || '').trim(),
            phone: (detail.phone || '').trim(),
            source: 'android_native',
          },
        });
      };

      window.addEventListener('viluong-contact-picked', onPicked);
      try {
        bridge.pickContact?.();
      } catch {
        settled = true;
        window.clearTimeout(timer);
        window.removeEventListener('viluong-contact-picked', onPicked);
        resolve({ status: 'needs_crm_picker' });
      }
    });
  }

  // 2. Mobile Chrome / Android WebView Contact Picker API
  try {
    const navWithContacts =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & {
            contacts?: {
              select?: (
                props: string[],
                opts?: { multiple?: boolean }
              ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
            };
          })
        : undefined;
    if (navWithContacts?.contacts?.select) {
      const picked = await navWithContacts.contacts.select(['name', 'tel'], { multiple: false });
      if (!picked || picked.length === 0) {
        return { status: 'cancelled' };
      }
      return {
        status: 'picked',
        contact: {
          name: picked[0].name?.[0] || '',
          phone: (picked[0].tel?.[0] || '').replace(/[^\d+]/g, ''),
          source: 'web_contacts',
        },
      };
    }
  } catch {
    return { status: 'needs_crm_picker' };
  }

  // 3. Desktop / Preview fallback -> open 3D CRM Contacts Floating Bubble
  return { status: 'needs_crm_picker' };
}

export interface PlaceSuggestion {
  id: string;
  displayName: string;
  lat: number;
  lng: number;
}

export async function suggestAddressPlaces(
  query: string,
  serverBaseUrl?: string
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  try {
    const res = await fetch(buildApiUrl(`/api/places/suggest?q=${encodeURIComponent(q)}`, serverBaseUrl));
    if (res.ok) {
      const data = (await res.json()) as { items?: PlaceSuggestion[] };
      if (Array.isArray(data.items) && data.items.length > 0) {
        return data.items;
      }
    }
  } catch {
    // Fallback below for offline / standalone APK
  }

  try {
    const direct = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&limit=6&accept-language=vi&q=${encodeURIComponent(q)}`
    );
    if (direct.ok) {
      const rows = (await direct.json()) as Array<{
        place_id?: number;
        display_name?: string;
        lat?: string;
        lon?: string;
      }>;
      return rows
        .filter((r) => r.display_name && r.lat && r.lon)
        .map((r, idx) => ({
          id: String(r.place_id ?? idx),
          displayName: r.display_name as string,
          lat: Number.parseFloat(r.lat as string),
          lng: Number.parseFloat(r.lon as string),
        }));
    }
  } catch {
    // ignore network failure
  }

  return [];
}
