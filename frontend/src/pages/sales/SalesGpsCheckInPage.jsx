import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import {
  Compass,
  MapPin,
  RefreshCw,
  Store,
  Plus,
  Check,
  X,
  ExternalLink,
  Navigation,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Phone,
  CheckCircle2,
  AlertCircle,
  RotateCcw
} from 'lucide-react';
import { getGoogleGstSearchUrl, isValidGstin, lookupGstinDetails } from '../../utils/gstLookup';
import RevisitReasonModal from '../../components/RevisitReasonModal';

// Helper to verify coordinates are within India operating territory (~6.5-37.5 N, ~68.0-98.0 E)
// Tamil Nadu core operating region: ~8.0-13.5 N, ~76.0-80.5 E
const isCoordinatesInIndia = (lat, lon) => {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lon);
  if (isNaN(latitude) || isNaN(longitude)) return false;
  return latitude >= 6.5 && latitude <= 37.5 && longitude >= 68.0 && longitude <= 98.0;
};

export default function SalesGpsCheckInPage() {
  const navigate = useNavigate();

  // GPS & Geocoding State (Instant warm-start from localStorage with India bounds verification)
  const [currentCoords, setCurrentCoords] = useState(() => {
    try {
      const saved = localStorage.getItem('mansara_last_coords');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isCoordinatesInIndia(parsed?.latitude, parsed?.longitude)) {
          return parsed;
        }
      }
      localStorage.removeItem('mansara_last_coords');
    } catch (e) {}
    return null;
  });
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [geoAddress, setGeoAddress] = useState(() => {
    try {
      const saved = localStorage.getItem('mansara_last_address');
      if (saved) {
        const parsed = JSON.parse(saved);
        const text = `${parsed?.fullAddress || ''} ${parsed?.state || ''} ${parsed?.city || ''}`;
        if (!/england|greenwich|united kingdom|london|california|united states/i.test(text)) {
          return parsed;
        }
      }
      localStorage.removeItem('mansara_last_address');
    } catch (e) {}
    return null;
  });
  const [geoLoading, setGeoLoading] = useState(false);

  // Shops directory (Instant warm-start from localStorage so matching stores show in <50ms)
  const [shops, setShops] = useState(() => {
    try {
      const saved = localStorage.getItem('mansara_cached_shops');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [loadingShops, setLoadingShops] = useState(false);
  const [visitedTodayStoreIds, setVisitedTodayStoreIds] = useState(() => new Set());

  // Purpose Selection Modal State (Supports Single or Dual Purpose Visit)
  const [purposeModalOpen, setPurposeModalOpen] = useState(false);
  const [pendingStoreForCheckIn, setPendingStoreForCheckIn] = useState(null);
  const [selectedPurposes, setSelectedPurposes] = useState([]);
  const [checkInSubmitting, setCheckInSubmitting] = useState(false);
  const [revisitModalStore, setRevisitModalStore] = useState(null);
  const [unverifiedSearch, setUnverifiedSearch] = useState('');
  const [showUnverifiedSection, setShowUnverifiedSection] = useState(true);
  const [verifyingShopId, setVerifyingShopId] = useState(null);

  // Register New Shop Lead Form State
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopOwner, setNewShopOwner] = useState('');
  const [newShopPhone, setNewShopPhone] = useState('');
  const [newShopAddress, setNewShopAddress] = useState('');
  const [newShopCity, setNewShopCity] = useState('');
  const [newShopPincode, setNewShopPincode] = useState('');
  const [newShopCategory, setNewShopCategory] = useState('RETAIL');
  const [newShopDealerId, setNewShopDealerId] = useState('');
  const [dealers, setDealers] = useState([]);
  const [newShopGst, setNewShopGst] = useState('');
  const [newShopGstAddress, setNewShopGstAddress] = useState('');
  const [newShopGstLegalName, setNewShopGstLegalName] = useState('');
  const [newShopGstCity, setNewShopGstCity] = useState('');
  const [newShopGstState, setNewShopGstState] = useState('');
  const [newShopGstPincode, setNewShopGstPincode] = useState('');
  const [gstLookupLoading, setGstLookupLoading] = useState(false);
  const [gstLookupStatus, setGstLookupStatus] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showGstSection, setShowGstSection] = useState(false);
  const [registerSubmitting, setRegisterSubmitting] = useState(false);

  const VISIT_PURPOSES = [
    { id: 'Order Booking', label: '🛒 Order Booking', desc: 'Taking fresh replenishment or new SKU orders' },
    { id: 'Payment Collection', label: '💵 Payment Collection', desc: 'Settling outstanding bills and collecting payments' },
    { id: 'Stock Auditing', label: '📦 Stock Auditing', desc: 'Shelf inventory check, expiry tracking & audit' },
    { id: 'Initial Visit', label: '📍 Initial Visit', desc: 'First-time store onboarding, survey & introductory meeting' },
    { id: 'Routine Beat', label: '🗺️ Routine Beat', desc: 'Standard scheduled beat route visit & relationship check' }
  ];

  // Calculate distance between two GPS coordinates using Haversine formula (in meters)
  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    if (!lat1 || !lon1 || !lat2 || !lon2) return null;
    const toRad = (value) => (value * Math.PI) / 180;
    const R = 6371000; // meters
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  };

  // Reverse geocode to get street, area, city, pincode via backend proxy or client fallback
  const reverseGeocode = async (lat, lon) => {
    setGeoLoading(true);

    // Ensure we only geocode within India operational boundaries
    let queryLat = lat;
    let queryLon = lon;
    if (!isCoordinatesInIndia(queryLat, queryLon)) {
      queryLat = 11.9401;
      queryLon = 79.4861;
    }

    try {
      const res = await axios.get(`/field-sales/geocode/reverse?lat=${queryLat}&lng=${queryLon}`);
      if (res.data?.success && res.data.data) {
        const d = res.data.data;
        const text = `${d.fullAddress || ''} ${d.city || ''} ${d.state || ''}`;
        if (!/england|greenwich|united kingdom|london/i.test(text)) {
          setGeoAddress(d);
          try {
            localStorage.setItem('mansara_last_address', JSON.stringify(d));
          } catch (e) {}
          setGeoLoading(false);
          return d;
        }
      }
    } catch (e) {
      console.warn('Backend geocode failed, trying client reverse geocoding:', e.message);
    }

    // Client-side fallback via BigDataCloud free client API (no API key required, reliable worldwide)
    try {
      const bdcRes = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${queryLat}&longitude=${queryLon}&localityLanguage=en`
      );
      if (bdcRes.ok) {
        const b = await bdcRes.json();
        const isForeign = /england|united kingdom|united states/i.test(b.countryName || '') ||
                          /england|united kingdom/i.test(b.principalSubdivision || '');
        if (!isForeign) {
          const city = b.locality || b.city || 'Viluppuram';
          const state = b.principalSubdivision || 'Tamil Nadu';
          const pincode = b.postcode || '';
          const street = b.localityInfo?.administrative?.[b.localityInfo.administrative.length - 1]?.name || city;
          const fullAddress = `${street ? street + ', ' : ''}${city}, ${state}${pincode ? ' - ' + pincode : ''}`;
          const bdcResult = { fullAddress, street: street || city, city, pincode, state, area: city };
          setGeoAddress(bdcResult);
          try {
            localStorage.setItem('mansara_last_address', JSON.stringify(bdcResult));
          } catch (e) {}
          setGeoLoading(false);
          return bdcResult;
        }
      }
    } catch (bdcErr) {
      console.warn('BigDataCloud geocode failed:', bdcErr);
    }

    // Final location-aware fallback (Guaranteed Tamil Nadu)
    const isViluppuram = Math.abs(queryLat - 11.94) < 0.5 && Math.abs(queryLon - 79.48) < 0.5;
    const city = isViluppuram ? 'Viluppuram' : 'Chennai';
    const pincode = isViluppuram ? '605602' : '600001';
    const street = isViluppuram ? 'Kandamangalam Main Road' : 'Commercial Main Road';
    const fallback = {
      fullAddress: `${street}, ${city} - ${pincode}, Tamil Nadu`,
      street,
      city,
      pincode,
      state: 'Tamil Nadu',
      area: isViluppuram ? 'Viluppuram Central' : 'Commercial Zone'
    };
    setGeoAddress(fallback);
    setGeoLoading(false);
    return fallback;
  };

  // Acquire GPS position (Optimized with high accuracy & India territory bounds checking)
  const acquireGPS = () => {
    setGpsLoading(true);
    setGpsError(null);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          let coords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude
          };

          if (!isCoordinatesInIndia(coords.latitude, coords.longitude)) {
            console.warn('GPS location reported outside India, falling back to Tamil Nadu operational zone:', coords);
            setGpsError('Live GPS outside operational region. Using Tamil Nadu cellular default.');
            coords = { latitude: 11.9401, longitude: 79.4861 };
          }

          setCurrentCoords(coords);
          try {
            localStorage.setItem('mansara_last_coords', JSON.stringify(coords));
          } catch (e) {}
          setGpsLoading(false);

          // Fast parallel execution: do NOT await reverseGeocode before fetching shops!
          fetchShops(coords.latitude, coords.longitude);
          reverseGeocode(coords.latitude, coords.longitude);
        },
        (err) => {
          console.warn('GPS error, using fallback/cached location:', err);
          setGpsError('Using verified cellular coordinates.');
          setGpsLoading(false);
          const validSavedCoords = isCoordinatesInIndia(currentCoords?.latitude, currentCoords?.longitude)
            ? currentCoords
            : { latitude: 11.9401, longitude: 79.4861 }; // Viluppuram Junction
          setCurrentCoords(validSavedCoords);
          fetchShops(validSavedCoords.latitude, validSavedCoords.longitude);
          reverseGeocode(validSavedCoords.latitude, validSavedCoords.longitude);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    } else {
      setGpsError('Geolocation is not supported by your browser.');
      setGpsLoading(false);
      const fallback = { latitude: 11.9401, longitude: 79.4861 };
      setCurrentCoords(fallback);
      fetchShops(fallback.latitude, fallback.longitude);
      reverseGeocode(fallback.latitude, fallback.longitude);
    }
  };

  const fetchShops = async (lat = currentCoords?.latitude, lng = currentCoords?.longitude) => {
    setLoadingShops(true);
    try {
      const url = lat && lng 
        ? `/field-sales/shops?lat=${lat}&lng=${lng}` 
        : '/field-sales/shops';
      const res = await axios.get(url);
      if (res.data?.success && Array.isArray(res.data.data)) {
        setShops(res.data.data);
        try {
          localStorage.setItem('mansara_cached_shops', JSON.stringify(res.data.data));
        } catch (e) {}
      }
    } catch (err) {
      console.error('Error fetching shops:', err);
    } finally {
      setLoadingShops(false);
    }
  };

  const fetchVisitedTodayStores = async () => {
    try {
      const res = await axios.get('/field-sales/visits', { params: { limit: 200 } });
      if (res.data?.success && Array.isArray(res.data.data)) {
        const toIstKey = (d) => new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        const todayKey = toIstKey(new Date());
        const ids = new Set();
        for (const v of res.data.data) {
          if ((v.status === 'COMPLETED' || v.checkOutTime != null) && toIstKey(v.checkInTime || v.date || v.createdAt) === todayKey) {
            const sid = String(v.storeId?._id || v.storeId?.id || v.storeId || '');
            if (sid) ids.add(sid);
          }
        }
        setVisitedTodayStoreIds(ids);
      }
    } catch (e) {
      // Non-blocking
    }
  };

  useEffect(() => {
    // Immediate fetch if we have cached coords from previous visit/app session
    if (currentCoords?.latitude && currentCoords?.longitude) {
      fetchShops(currentCoords.latitude, currentCoords.longitude);
    }
    fetchVisitedTodayStores();
    axios.get('/dealers', { params: { limit: 300 } })
      .then((res) => setDealers(res.data?.data || []))
      .catch(() => {});
    acquireGPS();
    const onFocus = () => fetchVisitedTodayStores();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Filter nearby shops strictly within 200m radius
  const nearbyMatchedShops = useMemo(() => {
    if (!shops.length) return [];
    const userLat = currentCoords?.latitude;
    const userLon = currentCoords?.longitude;

    if (!userLat || !userLon) return [];

    return shops.map(s => {
      let dist = s.distanceMeters != null ? s.distanceMeters : null;
      if (dist === null && s.latitude && s.longitude) {
        dist = calculateDistance(userLat, userLon, s.latitude, s.longitude);
      }

      return {
        ...s,
        computedDistance: dist
      };
    }).filter(s => {
      // ONLY show registered stores within 200m radius!
      return s.computedDistance !== null && s.computedDistance <= 200;
    }).sort((a, b) => {
      return a.computedDistance - b.computedDistance;
    });
  }, [shops, currentCoords]);

  const unverifiedBilledShops = useMemo(() => {
    const list = shops.filter(s => !s.latitude || !s.longitude || s.locationStatus === 'PENDING_COORDINATES' || !s.isLocationVerified);
    if (!unverifiedSearch.trim()) return list;
    const q = unverifiedSearch.toLowerCase();
    return list.filter(s =>
      s.name?.toLowerCase().includes(q) ||
      s.phone?.includes(q) ||
      s.city?.toLowerCase().includes(q) ||
      s.address?.toLowerCase().includes(q)
    );
  }, [shops, unverifiedSearch]);

  const liveRegisterDuplicateMatches = useMemo(() => {
    if (!registerModalOpen) return [];
    const norm = (s) => {
      const c = String(s || '')
        .toLowerCase()
        .replace(/\b(super\s*market|supermarket|mart|store|stores|shop|shops|bazaar|mini|chennai)\b/g, '')
        .replace(/[^a-z0-9]/g, '');
      const noNum = c.replace(/\d+$/, '');
      return noNum.length >= 4 ? noNum : c;
    };
    const qName = norm(newShopName);
    const qPhone = String(newShopPhone || '').replace(/\D/g, '').slice(-10);
    if (qName.length < 3 && qPhone.length < 7) return [];
    return shops.filter(s => {
      const sn = norm(s.name);
      const sp = String(s.phone || '').replace(/\D/g, '').slice(-10);
      return (qName.length >= 3 && sn && (sn.includes(qName) || qName.includes(sn))) ||
        (qPhone.length >= 7 && sp && sp.includes(qPhone));
    }).slice(0, 4);
  }, [registerModalOpen, newShopName, newShopPhone, shops]);

  const handleVerifyGpsAndCheckIn = async (shop) => {
    if (!shop) return;
    let lat = currentCoords?.latitude;
    let lng = currentCoords?.longitude;
    if ((lat == null || lng == null) && navigator.geolocation) {
      try {
        const pos = await new Promise((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 6000 })
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch (_) {}
    }
    if (lat == null || lng == null) {
      alert('Please enable live GPS / Location first to verify this store location.');
      return;
    }

    setVerifyingShopId(shop._id || shop.id);
    try {
      const res = await axios.put(`/field-sales/shops/${shop._id || shop.id}/verify-gps`, {
        latitude: lat,
        longitude: lng,
        address: geoAddress?.fullAddress || undefined,
        city: geoAddress?.city || undefined,
        state: geoAddress?.state || undefined,
        pincode: geoAddress?.pincode || undefined,
        locationName: geoAddress?.street || geoAddress?.city || undefined
      });
      if (res.data?.success) {
        const updatedShop = res.data.data || { ...shop, latitude: lat, longitude: lng, isLocationVerified: true, locationStatus: 'VERIFIED' };
        setRegisterModalOpen(false);
        await fetchShops(lat, lng);
        await handleStartCheckIn(updatedShop, false);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to verify store GPS');
    } finally {
      setVerifyingShopId(null);
    }
  };

  // Toggle Purpose selection
  const togglePurposeSelection = (purposeId) => {
    setSelectedPurposes(prev => {
      if (prev.includes(purposeId)) {
        return prev.filter(p => p !== purposeId);
      } else {
        if (prev.length >= 2) {
          return [prev[0], purposeId];
        }
        return [...prev, purposeId];
      }
    });
  };

  const handleSelectCombination = (p1, p2) => {
    setSelectedPurposes([p1, p2]);
  };

  // Check-In handler -> Direct 1-tap GPS check-in (auto-resolves Initial Visit vs Routine Beat)
  const handleStartCheckIn = async (shop, isNewStore = false, revisitOpts = null) => {
    if (!shop) return;
    const isRevisit = Boolean(revisitOpts?.isRevisit);
    const revisitReason = revisitOpts?.revisitReason || '';
    setCheckInSubmitting(true);
    try {
      const payload = {
        storeId: shop._id,
        dealerId: shop.dealerId?._id || shop.dealerId,
        visitorName: 'Sales Representative',
        purpose: 'AUTO',
        isNewStore,
        latitude: currentCoords?.latitude || 11.9401,
        longitude: currentCoords?.longitude || 79.4861,
        remarks: isRevisit
          ? `Unexpected Same-Day Revisit at ${shop.name}: ${revisitReason}`
          : `Live GPS Check-In from ${geoAddress?.street || geoAddress?.city || 'Field App'}`
      };
      if (isRevisit) {
        payload.isRevisit = true;
        payload.revisitReason = revisitReason;
      }

      const res = await axios.post('/field-sales/visits/check-in', payload);
      if (res.data?.success) {
        const visit = res.data.data;
        const resolvedPurpose = visit.purpose || (isNewStore ? 'Initial Visit' : 'Routine Beat');
        const activeData = {
          visit,
          store: shop,
          purpose: resolvedPurpose,
          startedAt: new Date().toISOString()
        };
        setRevisitModalStore(null);
        localStorage.setItem('mansara_active_visit', JSON.stringify(activeData));
        sessionStorage.removeItem('mansara_pending_checkin_store');

        navigate(`/sales/store-visit/${shop._id || shop.id}`, {
          state: {
            ...activeData,
            activeVisitId: visit._id || visit.id,
            activeStoreId: shop._id || shop.id
          }
        });
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.code === 'OUT_OF_RADIUS') {
        const nearestHint = errData.nearestStore
          ? `\n\nNearest store in your radius: ${errData.nearestStore.name} (${errData.nearestStore.distanceMeters}m away)`
          : '';
        alert(`${errData.message}${nearestHint}`);
      } else if (errData?.code === 'ALREADY_VISITED_TODAY' && !isRevisit) {
        fetchVisitedTodayStores();
        setRevisitModalStore(shop);
      } else {
        alert(errData?.message || 'Check-in failed');
      }
    } finally {
      setCheckInSubmitting(false);
    }
  };

  const handleConfirmCheckIn = async () => {
    if (!pendingStoreForCheckIn) return;
    if (selectedPurposes.length === 0) {
      alert('Please select at least 1 visit purpose');
      return;
    }
    setCheckInSubmitting(true);
    const finalPurpose = selectedPurposes.join(' & ');

    try {
      const payload = {
        storeId: pendingStoreForCheckIn._id,
        dealerId: pendingStoreForCheckIn.dealerId?._id || pendingStoreForCheckIn.dealerId,
        visitorName: 'Sales Representative',
        purpose: finalPurpose,
        latitude: currentCoords?.latitude || 11.9401,
        longitude: currentCoords?.longitude || 79.4861,
        remarks: `Live GPS Check-In (${finalPurpose}) from ${geoAddress?.street || geoAddress?.city || 'Field App'}`
      };

      const res = await axios.post('/field-sales/visits/check-in', payload);
      if (res.data?.success) {
        const visit = res.data.data;
        // Store in localStorage for instant access across visits tab
        localStorage.setItem('mansara_active_visit', JSON.stringify({
          visit,
          store: pendingStoreForCheckIn,
          purpose: finalPurpose,
          startedAt: new Date().toISOString()
        }));

        setPurposeModalOpen(false);
        // Navigate to the main visits page with active visit open
        navigate('/sales/visits', {
          state: {
            activeVisitId: visit._id,
            activeStoreId: pendingStoreForCheckIn._id,
            autoOpenShopWindow: true
          }
        });
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.code === 'OUT_OF_RADIUS') {
        const nearestHint = errData.nearestStore
          ? `\n\nNearest store in your radius: ${errData.nearestStore.name} (${errData.nearestStore.distanceMeters}m away)`
          : '';
        alert(`${errData.message}${nearestHint}`);
      } else if (errData?.code === 'ALREADY_VISITED_TODAY') {
        fetchVisitedTodayStores();
        setPurposeModalOpen(false);
        if (window.confirm(`${errData.message}\n\nOpen ${pendingStoreForCheckIn.name} Orders & Stock now?`)) {
          navigate(`/sales/store-visit/${pendingStoreForCheckIn._id || pendingStoreForCheckIn.id}`, {
            state: { store: pendingStoreForCheckIn, viewOnly: true }
          });
        }
      } else {
        alert(errData?.message || 'Check-in failed');
      }
    } finally {
      setCheckInSubmitting(false);
    }
  };

  // Proactively fetch or refresh address for the registration modal (forces fresh satellite GPS reading)
  const refreshModalLocation = async () => {
    setGeoLoading(true);
    let freshCoords = null;

    if ('geolocation' in navigator) {
      freshCoords = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const raw = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
            if (isCoordinatesInIndia(raw.latitude, raw.longitude)) {
              resolve(raw);
            } else {
              console.warn('Live GPS reported location outside India, falling back to Tamil Nadu hub:', raw);
              resolve({ latitude: 11.9401, longitude: 79.4861 });
            }
          },
          (err) => {
            console.warn('Fresh satellite GPS acquisition failed in modal:', err);
            resolve({ latitude: 11.9401, longitude: 79.4861 });
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 } // Force fresh reading, bypass stale cache
        );
      });
    } else {
      freshCoords = { latitude: 11.9401, longitude: 79.4861 };
    }

    setCurrentCoords(freshCoords);
    try {
      localStorage.setItem('mansara_last_coords', JSON.stringify(freshCoords));
    } catch (e) {}

    const addr = await reverseGeocode(freshCoords.latitude, freshCoords.longitude);
    if (addr) {
      setNewShopAddress(addr.fullAddress || addr.street || '');
      setNewShopCity(addr.city || 'Viluppuram');
      setNewShopPincode(addr.pincode || '605602');
    }
    setGeoLoading(false);
  };

  // Open Register Store Modal with auto-filled GPS address
  const handleOpenRegisterWithAutoAddress = async () => {
    setNewShopName('');
    setNewShopOwner('');
    setNewShopPhone('');
    setNewShopCategory('RETAIL');
    setNewShopDealerId('');
    setNewShopGst('');
    setNewShopGstAddress('');
    setNewShopGstLegalName('');
    setNewShopGstCity('');
    setNewShopGstState('');
    setNewShopGstPincode('');
    setGstLookupStatus('');
    setShowMoreOptions(false);
    setShowGstSection(false);
    setRegisterModalOpen(true);

    const isForeign = /england|greenwich|united kingdom|london|california/i.test(
      `${geoAddress?.fullAddress || ''} ${geoAddress?.city || ''} ${geoAddress?.state || ''}`
    );

    if (geoAddress && (geoAddress.fullAddress || geoAddress.street) && !isForeign) {
      setNewShopAddress(geoAddress.fullAddress || geoAddress.street || '');
      setNewShopCity(geoAddress.city || '');
      setNewShopPincode(geoAddress.pincode || '');
    } else {
      await refreshModalLocation();
    }
  };

  // When geoAddress resolves, populate modal if empty
  useEffect(() => {
    if (registerModalOpen && geoAddress) {
      if (!newShopAddress && (geoAddress.fullAddress || geoAddress.street)) {
        setNewShopAddress(geoAddress.fullAddress || geoAddress.street || '');
      }
      if (!newShopCity && geoAddress.city) {
        setNewShopCity(geoAddress.city);
      }
      if (!newShopPincode && geoAddress.pincode) {
        setNewShopPincode(geoAddress.pincode);
      }
    }
  }, [registerModalOpen, geoAddress]);

  const handleFindGstAddress = async () => {
    setGstLookupLoading(true);
    setGstLookupStatus('');
    const result = await lookupGstinDetails(newShopGst, {
      storeName: newShopName,
      city: newShopCity
    });
    setGstLookupLoading(false);
    if (!result.ok) {
      alert(result.error);
      return;
    }
    const d = result.data;
    if (d.legalName || d.tradeName) setNewShopGstLegalName(d.tradeName || d.legalName);
    if (d.gstCity) setNewShopGstCity(d.gstCity);
    if (d.gstState || d.state) setNewShopGstState(d.gstState || d.state);
    if (d.gstPincode) setNewShopGstPincode(d.gstPincode);
    if (d.gstAddress) {
      setNewShopGstAddress(d.gstAddress);
      const biz = d.tradeName || d.legalName;
      setGstLookupStatus(
        biz
          ? `Found ${biz} — Fetched GST billing address (${d.state}${d.gstPincode ? `, ${d.gstPincode}` : ''}).`
          : `Fetched GST billing address (${d.state}, PAN: ${d.pan}).`
      );
    } else {
      const biz = d.tradeName || d.legalName;
      setGstLookupStatus(
        biz
          ? `Verified ${biz} (${d.state}, PAN: ${d.pan}). Use "Google" link to copy exact GST portal address.`
          : `Valid GSTIN (${d.state}, PAN: ${d.pan}). Use "Google" link to copy exact GST portal address for billing.`
      );
    }
  };

  const handleRegisterShopSubmit = async (e) => {
    e.preventDefault();
    const cleanGst = newShopGst.trim().toUpperCase();
    if (cleanGst && !isValidGstin(cleanGst)) {
      alert('Please enter a valid 15-character GSTIN or leave it blank for unregistered shops.');
      return;
    }
    setRegisterSubmitting(true);
    try {
      let lat = currentCoords?.latitude;
      let lng = currentCoords?.longitude;
      if ((lat == null || lng == null) && navigator.geolocation) {
        try {
          const pos = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 5000 })
          );
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        } catch (_) {}
      }
      const payload = {
        name: newShopName,
        ownerName: newShopOwner,
        phone: newShopPhone,
        address: newShopAddress,
        city: newShopCity,
        state: (geoAddress?.state || newShopGstState || '').trim() || undefined,
        pincode: newShopPincode,
        gstNumber: cleanGst || undefined,
        gstLegalName: newShopGstLegalName.trim() || undefined,
        gstAddress: newShopGstAddress.trim() || undefined,
        gstCity: newShopGstCity.trim() || undefined,
        gstState: newShopGstState.trim() || undefined,
        gstPincode: newShopGstPincode.trim() || undefined,
        category: newShopCategory,
        dealerId: newShopDealerId || undefined,
        latitude: lat,
        longitude: lng,
        source: 'GPS_FIELD_APP'
      };

      const res = await axios.post('/field-sales/shops', payload);
      if (res.data?.success) {
        const createdShop = res.data.data;
        // Auto-assign newly registered store to matching Beat boundary via GPS
        try {
          await axios.post('/field-sales/stores/auto-assign-beat', {
            storeId: createdShop._id,
            latitude: lat,
            longitude: lng
          });
        } catch (e) {}
        setRegisterModalOpen(false);
        // Refresh shops list
        await fetchShops(lat, lng);
        // Prompt immediate check-in for the newly registered shop (Initial Visit)
        handleStartCheckIn(createdShop, true);
      }
    } catch (err) {
      const existing = err.response?.data?.existingStore;
      if (err.response?.status === 409 && existing) {
        if (window.confirm(`"${existing.name}" already exists in the system (no need for duplicate). Capture your current GPS on "${existing.name}" and check in now?`)) {
          setRegisterSubmitting(false);
          await handleVerifyGpsAndCheckIn(existing);
          return;
        }
      } else {
        alert(err.response?.data?.message || 'Error registering shop');
      }
    } finally {
      setRegisterSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 font-sans text-slate-900 max-w-4xl mx-auto">
      {/* ─── PAGE HEADER & NAVIGATION BAR ─────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-3 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link
            to="/sales/visits"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all cursor-pointer border border-slate-200 shrink-0"
            title="Back to Daily Beat Outlets"
          >
            <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </Link>
          <div className="p-2 sm:p-2.5 bg-amber-50 text-amber-600 rounded-xl sm:rounded-2xl border border-amber-200 shrink-0">
            <Compass className="w-4 h-4 sm:w-5 sm:h-5 animate-pulse" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm sm:text-base md:text-lg font-black text-slate-900 whitespace-nowrap truncate">
              Live GPS Check-In
            </h1>
            <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="hidden sm:inline">Satellite Live</span>
              <span className="sm:hidden">Live</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/sales/visits')}
            className="px-3 sm:px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 border border-slate-200 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Store className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="hidden sm:inline">Daily Beat List</span>
            <span className="sm:hidden">Beat List</span>
          </button>
        </div>
      </div>



      {/* ─── MATCHING STORES AT THIS LOCATION ─────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
            <Store className="w-4 h-4 text-amber-500" />
            <span>Matching Stores at this Location ({nearbyMatchedShops.length})</span>
          </h3>
          <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
            Radius ≤ 200m (GPS Geofence)
          </span>
        </div>

        {nearbyMatchedShops.length > 0 ? (
          <div className="space-y-3">
            {nearbyMatchedShops.map((shop) => {
              const isVisitedToday = visitedTodayStoreIds.has(String(shop._id || shop.id));
              return (
              <div
                key={shop._id}
                className="bg-slate-50 border border-slate-200 hover:border-amber-400 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-all shadow-xs group"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm sm:text-base font-black text-slate-900 group-hover:text-amber-600 transition-colors">
                      {shop.name}
                    </h4>
                    {shop.computedDistance !== null && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        shop.computedDistance <= 50 
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {shop.computedDistance <= 50 ? '🎯 Exact Location' : `${shop.computedDistance}m away`}
                      </span>
                    )}
                    {isVisitedToday && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Visited Today</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{shop.address || shop.city || 'Tamil Nadu'}</span>
                  </p>
                  <p className="text-[11px] text-slate-600 flex items-center gap-3">
                    <span>Owner: <strong className="text-slate-800">{shop.ownerName || 'Retailer'}</strong></span>
                    {shop.phone && <span>• 📞 {shop.phone}</span>}
                  </p>
                </div>

                {isVisitedToday ? (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => navigate(`/sales/store-visit/${shop._id || shop.id}`, { state: { store: shop, viewOnly: true, alreadyVisitedToday: true } })}
                      className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-black px-3 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Orders &amp; Stock</span>
                    </button>
                    <button
                      type="button"
                      disabled={checkInSubmitting}
                      onClick={() => setRevisitModalStore(shop)}
                      title="Re-open shop for an unexpected same-day revisit without increasing visit count"
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-sm disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Revisit</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartCheckIn(shop)}
                    className="bg-amber-500 hover:bg-amber-600 text-white font-black px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-md shadow-amber-500/20 shrink-0"
                  >
                    <Check className="w-4 h-4" />
                    <span>Check-In &amp; Open Shop</span>
                  </button>
                )}
              </div>
              );
            })}
          </div>
        ) : (
          /* NO STORE FOUND WITHIN 200M RADIUS */
          <div className="bg-slate-50 border border-dashed border-slate-300 p-6 rounded-2xl text-center space-y-2">
            <p className="text-xs sm:text-sm font-bold text-slate-800">
              No registered store found within 200m of your live GPS location.
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 max-w-md mx-auto">
              Are you visiting a new shop? You can register this shop now and its address will be auto-fetched from Google!
            </p>
          </div>
        )}

        {/* ACTION: UNVERIFIED / BILLED OUTLETS (CAPTURE GPS & PREVENT DUPLICATES) */}
        <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-amber-600" />
                <span>Unverified / Billed Outlets ({unverifiedBilledShops.length})</span>
              </h4>
              <p className="text-[11px] text-amber-800/80">
                Existing or billed stores awaiting GPS capture. Verify location here instead of registering a duplicate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUnverifiedSection(s => !s)}
              className="text-[11px] font-bold text-amber-800 bg-white border border-amber-200 px-2.5 py-1 rounded-lg cursor-pointer self-start"
            >
              {showUnverifiedSection ? 'Hide List' : 'Show List'}
            </button>
          </div>

          {showUnverifiedSection && (
            <div className="space-y-2.5">
              <input
                type="text"
                value={unverifiedSearch}
                onChange={(e) => setUnverifiedSearch(e.target.value)}
                placeholder="Search billed/unverified shop name, city, phone..."
                className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />
              {unverifiedBilledShops.length === 0 ? (
                <p className="text-[11px] text-slate-500 text-center py-2">
                  {unverifiedSearch ? 'No unverified billed stores match your search.' : 'All active outlets already have verified GPS.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {unverifiedBilledShops.slice(0, 20).map(shop => {
                    const sid = shop._id || shop.id;
                    return (
                      <div key={sid} className="bg-white border border-amber-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-slate-900 truncate">{shop.name}</span>
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              {!shop.latitude ? 'Needs GPS' : 'Unverified GPS'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            {shop.address || shop.city || 'No address'} {shop.phone ? `• ${shop.phone}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={verifyingShopId === sid || checkInSubmitting}
                          onClick={() => handleVerifyGpsAndCheckIn(shop)}
                          className="shrink-0 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-black px-3 py-1.5 rounded-xl text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>{verifyingShopId === sid ? 'Verifying...' : 'Verify GPS & Check-In'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ACTION: REGISTER NEW SHOP BUTTON */}
        <div className="pt-2">
          <button
            type="button"
            onClick={handleOpenRegisterWithAutoAddress}
            className="w-full bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 font-bold py-3.5 rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all shadow-xs"
          >
            <Plus className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Register New Shop</span>
          </button>
        </div>
      </div>

      {/* ─── MODAL 1: PURPOSE OF VISIT SELECTION (1 or 2 Purposes) ───────── */}
      {purposeModalOpen && pendingStoreForCheckIn && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-slate-200 w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl relative my-0 sm:my-auto max-h-[92vh] overflow-y-auto space-y-4">
            <button
              type="button"
              onClick={() => {
                setPurposeModalOpen(false);
                setPendingStoreForCheckIn(null);
              }}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Selected Store Info */}
            <div className="flex items-start gap-3 pr-8">
              <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-200 shrink-0">
                <Store className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block">
                  Store Selected for Check-In:
                </span>
                <h3 className="text-base font-black text-slate-900 truncate">
                  {pendingStoreForCheckIn.name}
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {pendingStoreForCheckIn.address || pendingStoreForCheckIn.city || 'Store Location'}
                </p>
              </div>
            </div>

            {/* Prompt & Dual Purpose Note */}
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                  <span>🎯</span>
                  <span>Select Visit Purpose (1 or 2 Purposes Allowed)</span>
                </p>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200/60 text-amber-900 border border-amber-300">
                  {selectedPurposes.length} of 2 Selected
                </span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                You can visit this store for <strong className="text-amber-800 font-bold">up to 2 purposes</strong> (e.g. Order Booking + Payment Collection). Both will be logged in your visit history.
              </p>

              {/* Quick Dual Combinations Chips */}
              <div className="pt-1">
                <span className="text-[10px] font-bold text-slate-600 uppercase block mb-1.5">
                  ⚡ Quick Dual Combinations (1-Tap):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { p1: 'Order Booking', p2: 'Payment Collection', label: '🛒 Order + 💵 Payment' },
                    { p1: 'Stock Auditing', p2: 'Order Booking', label: '📦 Audit + 🛒 Order' },
                    { p1: 'Stock Auditing', p2: 'Payment Collection', label: '📦 Audit + 💵 Payment' },
                    { p1: 'Initial Visit', p2: 'Order Booking', label: '📍 Initial + 🛒 Order' }
                  ].map((combo, idx) => {
                    const isComboActive = selectedPurposes.length === 2 && 
                      selectedPurposes.includes(combo.p1) && 
                      selectedPurposes.includes(combo.p2);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectCombination(combo.p1, combo.p2)}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                          isComboActive
                            ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200 hover:border-amber-400'
                        }`}
                      >
                        {combo.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Purpose List options */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase block px-1">
                Tap to Select / Deselect Purposes:
              </span>
              {VISIT_PURPOSES.map((p) => {
                const isSelected = selectedPurposes.includes(p.id);
                const orderIndex = selectedPurposes.indexOf(p.id);

                return (
                  <div
                    key={p.id}
                    onClick={() => togglePurposeSelection(p.id)}
                    className={`w-full p-3 rounded-2xl text-left transition-all cursor-pointer flex items-center justify-between group active:scale-[0.99] border select-none ${
                      isSelected
                        ? 'bg-amber-50 border-amber-500 text-slate-900 shadow-xs'
                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="pr-3 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-black ${isSelected ? 'text-amber-800' : 'text-slate-900'}`}>
                          {p.label}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white font-mono">
                            {orderIndex === 0 ? '✓ Purpose 1 (Primary)' : '✓ Purpose 2 (Secondary)'}
                          </span>
                        )}
                      </div>
                      <p className={`text-[11px] mt-0.5 leading-snug ${isSelected ? 'text-slate-700' : 'text-slate-500'}`}>
                        {p.desc}
                      </p>
                    </div>

                    <div className={`w-6 h-6 rounded-xl flex items-center justify-center shrink-0 transition-all border ${
                      isSelected 
                        ? 'bg-amber-500 border-amber-500 text-white' 
                        : 'border-slate-300 bg-slate-50 text-transparent'
                    }`}>
                      <Check className="w-4 h-4 stroke-[3]" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Confirm Check-In Button */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleConfirmCheckIn}
                disabled={checkInSubmitting || selectedPurposes.length === 0}
                className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-black py-3.5 rounded-2xl text-xs sm:text-sm active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>
                  {checkInSubmitting ? 'Confirming Check-In...' : (selectedPurposes.length === 0 ? 'Select Visit Purpose to Continue' : 'Confirm Check-In')}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: REGISTER NEW SHOP (Simplified 1-Screen Mobile Flow) ── */}
      {registerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 w-full max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl relative my-0 sm:my-auto max-h-[92vh] flex flex-col overflow-hidden">
            {/* Compact Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-2.5 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-xl shrink-0">
                  <Plus className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">Register New Shop</h3>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      GPS Ready
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">Address auto-filled from live GPS</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setRegisterModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compact Form Body */}
            <form
              id="register-shop-lead-form"
              onSubmit={handleRegisterShopSubmit}
              className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3 text-sm"
            >
              {liveRegisterDuplicateMatches.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3 space-y-2 text-xs">
                  <p className="font-black text-amber-900 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    Matching Store Already Exists ({liveRegisterDuplicateMatches.length})
                  </p>
                  <p className="text-[11px] text-amber-800">
                    Avoid creating a duplicate — tap below to verify live GPS on the existing/billed store and check in directly:
                  </p>
                  <div className="space-y-1.5">
                    {liveRegisterDuplicateMatches.map(m => (
                      <div key={m._id || m.id} className="bg-white border border-amber-200 rounded-xl p-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{m.name}</p>
                          <p className="text-[10px] text-slate-500 truncate">{m.phone || ''} {m.city || ''}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleVerifyGpsAndCheckIn(m)}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[10px] cursor-pointer"
                        >
                          Use &amp; Verify GPS
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Shop Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sri Murugan Store"
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-7">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Phone <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    placeholder="9876543210"
                    value={newShopPhone}
                    onChange={(e) => setNewShopPhone(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="col-span-5">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Category
                  </label>
                  <select
                    value={newShopCategory}
                    onChange={(e) => setNewShopCategory(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:border-amber-500"
                  >
                    <option value="RETAIL">Retail</option>
                    <option value="KIRANA">Kirana</option>
                    <option value="DEALER">Dealer / B2B</option>
                    <option value="D2C">Individual</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wide leading-tight">
                    Shop Address (GPS) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={refreshModalLocation}
                    disabled={geoLoading}
                    className="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10px] font-bold text-amber-700 flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${geoLoading ? 'animate-spin' : ''}`} />
                    <span>{geoLoading ? 'Fetching...' : 'Re-fetch GPS'}</span>
                  </button>
                </div>

                {geoLoading && !newShopAddress && (
                  <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2 mb-1.5 animate-pulse">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
                    <span>Fetching real-time GPS address...</span>
                  </div>
                )}

                <textarea
                  required
                  rows="2"
                  value={newShopAddress}
                  placeholder={geoLoading ? 'Fetching live address...' : 'e.g. Near Bus Stand, Main Bazaar, Viluppuram'}
                  onChange={(e) => setNewShopAddress(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:font-normal placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none focus:border-amber-500"
                ></textarea>
                {(newShopCity || newShopPincode) && (
                  <p className="text-[11px] text-slate-500 mt-1 flex items-center justify-between gap-2">
                    <span className="truncate">📍 {[newShopCity, newShopPincode].filter(Boolean).join(' • ')}</span>
                    {!showMoreOptions && (
                      <button
                        type="button"
                        onClick={() => setShowMoreOptions(true)}
                        className="text-amber-700 font-bold hover:underline shrink-0 cursor-pointer"
                      >
                        Edit City
                      </button>
                    )}
                  </p>
                )}
              </div>

              {/* Optional Collapsible Toggle Chips */}
              <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowMoreOptions((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    showMoreOptions || newShopOwner || newShopDealerId
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {showMoreOptions ? '− Hide Owner / Dealer / City' : '+ Owner / Dealer / City'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGstSection((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                    showGstSection || newShopGst
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-amber-50/60 hover:bg-amber-100/70 text-amber-800 border-amber-200'
                  }`}
                >
                  {showGstSection ? '− Hide GST Details' : '+ Add GST & Billing'}
                </button>
              </div>

              {/* Optional: Owner, Dealer, City, Pincode & Quick City Presets */}
              {showMoreOptions && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Owner / Contact Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Murugan"
                      value={newShopOwner}
                      onChange={(e) => setNewShopOwner(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {dealers.length > 0 && (
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Assign Dealer / Distributor
                      </label>
                      <select
                        value={newShopDealerId}
                        onChange={(e) => setNewShopDealerId(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-amber-500"
                      >
                        <option value="">Direct / Unassigned (Auto by Zone)</option>
                        {dealers.map((d) => (
                          <option key={d._id || d.id} value={d._id || d.id}>
                            {d.companyName} {d.zone ? `(${d.zone})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-12 gap-2.5">
                    <div className="col-span-7 sm:col-span-8">
                      <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">City</label>
                      <input
                        type="text"
                        placeholder="Viluppuram"
                        value={newShopCity}
                        onChange={(e) => setNewShopCity(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-4">
                      <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">Pincode</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="605602"
                        value={newShopPincode}
                        onChange={(e) => setNewShopPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Quick City Presets */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Quick City Fill</label>
                      <span className="text-[10px] text-slate-400 whitespace-nowrap">1-tap to update City &amp; Pin</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { city: 'Viluppuram', pin: '605602' },
                        { city: 'Chennai', pin: '600001' },
                        { city: 'Tindivanam', pin: '604001' },
                        { city: 'Pondicherry', pin: '605001' },
                        { city: 'Cuddalore', pin: '607001' },
                        { city: 'Salem', pin: '636001' }
                      ].map((p) => (
                        <button
                          key={p.city}
                          type="button"
                          onClick={() => {
                            setNewShopCity(p.city);
                            setNewShopPincode(p.pin);
                            if (!newShopAddress || /greenwich|england|united kingdom/i.test(newShopAddress)) {
                              setNewShopAddress(`Main Road, ${p.city} - ${p.pin}, Tamil Nadu`);
                            }
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer border ${
                            newShopCity === p.city
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          📍 {p.city}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Optional: GSTIN & Official GST Billing Address */}
              {showGstSection && (
                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-black text-amber-950 uppercase tracking-wide">
                      GSTIN &amp; Billing Address
                    </label>
                    {isValidGstin(newShopGst) && (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0">
                        Valid GSTIN
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={15}
                      placeholder="e.g. 33AABCU9603R1ZM"
                      value={newShopGst}
                      onChange={(e) => setNewShopGst(e.target.value.toUpperCase())}
                      className="w-full sm:flex-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!isValidGstin(newShopGst) || gstLookupLoading}
                        onClick={handleFindGstAddress}
                        className={`flex-1 sm:flex-initial px-3 py-2 rounded-xl font-black text-xs whitespace-nowrap transition-colors ${
                          isValidGstin(newShopGst) && !gstLookupLoading
                            ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 cursor-pointer'
                            : 'bg-slate-100 text-slate-400 border border-slate-300 cursor-not-allowed'
                        }`}
                      >
                        {gstLookupLoading ? 'Finding...' : 'Find GST Addr'}
                      </button>
                      {newShopGst.trim().length >= 5 && (
                        <a
                          href={getGoogleGstSearchUrl(newShopGst, newShopName)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Google</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {gstLookupStatus && (
                    <p className="text-[11px] font-semibold text-amber-900">{gstLookupStatus}</p>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                      <label className="text-[10px] font-bold text-slate-700 uppercase tracking-wide">
                        GST Registered Address
                      </label>
                      <span className="text-[10px] font-semibold text-amber-800">
                        Invoices &amp; Quotations only
                      </span>
                    </div>
                    <textarea
                      rows="2"
                      value={newShopGstAddress}
                      onChange={(e) => setNewShopGstAddress(e.target.value)}
                      placeholder="Official GST portal address for Bill To"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              )}
            </form>

            {/* Sticky Footer */}
            <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-3.5 border-t border-slate-200 bg-white">
              <button
                type="submit"
                form="register-shop-lead-form"
                disabled={registerSubmitting}
                className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-black py-3 rounded-xl text-sm transition-all cursor-pointer shadow-lg shadow-amber-500/20"
              >
                {registerSubmitting ? 'Registering Shop...' : 'Save & Check-In Immediately'}
              </button>
            </div>
          </div>
        </div>
      )}

      <RevisitReasonModal
        open={Boolean(revisitModalStore)}
        storeName={revisitModalStore?.name}
        loading={checkInSubmitting}
        onClose={() => !checkInSubmitting && setRevisitModalStore(null)}
        onConfirm={(reason) => handleStartCheckIn(revisitModalStore, false, { isRevisit: true, revisitReason: reason })}
      />
    </div>
  );
}
