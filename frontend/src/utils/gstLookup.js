import axios from 'axios';

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function normalizeGstin(value) {
  return String(value || '').trim().toUpperCase();
}

export function isValidGstin(value) {
  return GSTIN_REGEX.test(normalizeGstin(value));
}

export function getGoogleGstSearchUrl(gstin, storeName = '') {
  const query = [normalizeGstin(gstin), String(storeName || '').trim(), 'GST address']
    .filter(Boolean)
    .join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

export async function lookupGstinDetails(gstin, { storeName = '', city = '' } = {}) {
  const cleanGst = normalizeGstin(gstin);
  if (!isValidGstin(cleanGst)) {
    return { ok: false, error: 'Please enter a valid 15-character GSTIN (e.g. 33AABCU9603R1ZM).' };
  }
  try {
    const res = await axios.get(`/field-sales/gst/${cleanGst}`, {
      params: {
        ...(storeName ? { storeName } : {}),
        ...(city ? { city } : {})
      }
    });
    if (res.data?.success && res.data.data) {
      return { ok: true, data: res.data.data };
    }
    return { ok: false, error: res.data?.message || 'Unable to verify GSTIN' };
  } catch (err) {
    return {
      ok: false,
      error: err.response?.data?.message || err.message || 'GSTIN verification failed'
    };
  }
}
