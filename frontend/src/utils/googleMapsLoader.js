// src/utils/googleMapsLoader.js
import axios from 'axios';

let cachedKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
let sdkPromise = null;

export async function resolveGoogleMapsApiKey() {
  if (cachedKey) return cachedKey;
  try {
    const res = await axios.get('/ecom/settings');
    const key = res.data?.settings?.googleMapsApiKey || '';
    if (key && String(key).trim()) {
      cachedKey = String(key).trim();
    }
  } catch (_) {
    // ignore settings fetch error if unauthorized/offline
  }
  return cachedKey;
}

export function loadGoogleMapsSdk() {
  if (typeof window !== 'undefined' && window.google?.maps?.Map) {
    return Promise.resolve({ maps: window.google.maps, apiKey: cachedKey || 'loaded' });
  }
  if (sdkPromise) return sdkPromise;

  sdkPromise = (async () => {
    const apiKey = await resolveGoogleMapsApiKey();
    if (!apiKey) {
      throw new Error('NO_GOOGLE_MAPS_KEY');
    }

    return new Promise((resolve, reject) => {
      // Handle Google Maps auth failure cleanly (invalid/unbilled key)
      window.gm_authFailure = () => {
        sdkPromise = null;
        reject(new Error('GOOGLE_MAPS_AUTH_FAILED'));
      };

      const existing = document.getElementById('google-maps-sdk');
      if (existing) {
        if (window.google?.maps?.Map) {
          resolve({ maps: window.google.maps, apiKey });
          return;
        }
        existing.addEventListener('load', () => {
          if (window.google?.maps?.Map) resolve({ maps: window.google.maps, apiKey });
          else reject(new Error('GOOGLE_MAPS_INIT_FAILED'));
        });
        existing.addEventListener('error', () => {
          sdkPromise = null;
          reject(new Error('GOOGLE_MAPS_LOAD_ERROR'));
        });
        return;
      }

      const script = document.createElement('script');
      script.id = 'google-maps-sdk';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.maps?.Map) {
          resolve({ maps: window.google.maps, apiKey });
        } else {
          sdkPromise = null;
          reject(new Error('GOOGLE_MAPS_INIT_FAILED'));
        }
      };
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error('GOOGLE_MAPS_LOAD_ERROR'));
      };
      document.head.appendChild(script);
    });
  })().catch((err) => {
    sdkPromise = null;
    throw err;
  });

  return sdkPromise;
}
