// src/pages/sales/SalesBeatPage.jsx
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import {
  MapPin, Navigation, Play, CheckCircle2, Clock, Store,
  ArrowRight, ArrowLeft, Flag, RefreshCw, ChevronRight, ChevronDown, AlertCircle, Search, X, RotateCcw
} from 'lucide-react';
import RevisitReasonModal from '../../components/RevisitReasonModal';

const BEAT_CHECKIN_RADIUS_METERS = 300;

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((resolve) => {
    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    if (document.getElementById('leaflet-js')) {
      const waitForL = setInterval(() => {
        if (window.L) {
          clearInterval(waitForL);
          resolve();
        }
      }, 50);
      return;
    }
    const script = document.createElement('script');
    script.id = 'leaflet-js';
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => resolve();
    document.body.appendChild(script);
  });
}

export default function SalesBeatPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [dailyData, setDailyData] = useState(null);
  const [activeSessionData, setActiveSessionData] = useState(null);
  const [previewBeatId, setPreviewBeatId] = useState('');
  const [previewStops, setPreviewStops] = useState([]);
  const [selectedStopId, setSelectedStopId] = useState(null);
  const [eodSummary, setEodSummary] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [skipStore, setSkipStore] = useState(null);
  const [revisitModalStore, setRevisitModalStore] = useState(null);
  const [skipReason, setSkipReason] = useState('Store Closed');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [outOfRadiusInfo, setOutOfRadiusInfo] = useState(null);
  const [focusTopTen, setFocusTopTen] = useState(true);
  const [travelEtaMap, setTravelEtaMap] = useState({});
  const [etaSource, setEtaSource] = useState('gps_estimate');
  const [showCreateBeat, setShowCreateBeat] = useState(false);
  const [customBeatName, setCustomBeatName] = useState('');
  const [customBeatStoreIds, setCustomBeatStoreIds] = useState([]);
  const [showChangeBeatModal, setShowChangeBeatModal] = useState(false);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [finishReason, setFinishReason] = useState('');
  const [beatShopSearch, setBeatShopSearch] = useState('');
  const [expandedBeatKey, setExpandedBeatKey] = useState(null);
  const [liveCoords, setLiveCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('acquiring'); // acquiring | ready | error
  const [gpsError, setGpsError] = useState('');

  const [leafletLoaded, setLeafletLoaded] = useState(false);
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerRef = useRef(null);

  const fetchBeatState = async () => {
    setLoading(true);
    try {
      const [dailyRes, activeRes] = await Promise.all([
        axios.get('/field-sales/beats/daily'),
        axios.get('/field-sales/beats/sessions/active')
      ]);
      if (dailyRes.data?.success) {
        setDailyData(dailyRes.data.data);
      }
      if (activeRes.data?.success && activeRes.data.hasActiveSession) {
        setActiveSessionData(activeRes.data.data);
        if (activeRes.data.data.beat?._id) {
          setPreviewBeatId(activeRes.data.data.beat._id);
        }
      } else {
        setActiveSessionData(null);
      }
    } catch (err) {
      console.error('Failed to load daily beats:', err);
    } finally {
      setLoading(false);
    }
  };

  const refreshLiveGps = (silent = false) => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('error');
      setGpsError('GPS is not supported on this device.');
      return;
    }
    if (!silent) {
      setGpsStatus('acquiring');
      setGpsError('');
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          updatedAt: Date.now()
        };
        setLiveCoords(next);
        setGpsStatus('ready');
        setGpsError('');
      },
      (err) => {
        navigator.geolocation.getCurrentPosition(
          (pos2) => {
            const next = {
              latitude: pos2.coords.latitude,
              longitude: pos2.coords.longitude,
              accuracy: pos2.coords.accuracy ? Math.round(pos2.coords.accuracy) : null,
              updatedAt: Date.now()
            };
            setLiveCoords(next);
            setGpsStatus('ready');
            setGpsError('');
          },
          (err2) => {
            setGpsStatus('error');
            setGpsError(err2?.message || err?.message || 'Enable location access to unlock shop Check-In.');
          },
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 15000 }
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  };

  useEffect(() => {
    fetchBeatState();
    loadLeaflet().then(() => setLeafletLoaded(true));
    refreshLiveGps();
    let watchId = null;
    if ('geolocation' in navigator) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setLiveCoords({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
            updatedAt: Date.now()
          });
          setGpsStatus('ready');
          setGpsError('');
        },
        () => {},
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    }
    return () => {
      if (watchId != null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, []);

  useEffect(() => {
    if (!previewBeatId) return;
    axios.get(`/field-sales/beats/${previewBeatId}/route`)
      .then(res => {
        if (res.data?.success) setPreviewStops(res.data.data.stops || []);
      })
      .catch(() => {});
  }, [previewBeatId]);

  useEffect(() => {
    const mapStops = activeSessionData?.plannedList?.length ? activeSessionData.plannedList : previewStops;
    if (!leafletLoaded || !mapRef.current || mapStops.length === 0 || eodSummary || !activeSessionData) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        layerRef.current = null;
      }
      return;
    }
    const L = window.L;
    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapRef.current).setView([13.0695, 80.1304], 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap'
      }).addTo(mapInstanceRef.current);
      layerRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    }
    const layer = layerRef.current;
    layer.clearLayers();

    const PIN_COORDS = {
      '600077': [13.0695, 80.1304],
      '600056': [13.0473, 80.0945],
      '600050': [13.0878, 80.1774],
      '600037': [13.0853, 80.1752],
      '600040': [13.0850, 80.2101],
      '600101': [13.0891, 80.1945],
      '600110': [13.1488, 80.2306],
      '600001': [13.0951, 80.2879],
      '600017': [13.0418, 80.2341],
      '600078': [13.0405, 80.2008],
      '600095': [13.0692, 80.1636],
      '600122': [13.0410, 80.1112],
      '600125': [13.0258, 80.1558],
      '603210': [12.8336, 80.0685]
    };

    const coords = [];
    let selectedPt = null;
    mapStops.forEach((stop, idx) => {
      const st = stop.store;
      if (!st) return;
      let lat = Number(st.latitude);
      let lng = Number(st.longitude);
      const hasValidGps = st.latitude != null && st.longitude != null && !Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) > 1 && Math.abs(lng) > 1;
      if (!hasValidGps) {
        const base = PIN_COORDS[String(st.pincode || '').trim()] || [13.0695, 80.1304];
        const angle = (idx / Math.max(mapStops.length, 1)) * Math.PI * 1.65;
        const radius = 0.0018;
        lat = base[0] + radius * Math.cos(angle);
        lng = base[1] + radius * Math.sin(angle);
      }

      const pt = [lat, lng];
      coords.push(pt);
      const isSel = selectedStopId === st._id;
      if (isSel) selectedPt = pt;
      const seqNum = stop.sequence || idx + 1;
      const icon = L.divIcon({
        className: 'sales-stop-pin',
        html: `<div style="background:${isSel ? '#0f172a' : '#f59e0b'};color:${isSel ? '#fff' : '#0f172a'};font-weight:900;width:24px;height:24px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);font-size:10px;">${seqNum}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      const marker = L.marker(pt, { icon }).bindPopup(`<b>#${seqNum} ${st.name}</b><br/>${st.address || st.city || ''}`);
      marker.on('click', () => setSelectedStopId(st._id));
      marker.addTo(layer);
    });

    if (liveCoords?.latitude != null && liveCoords?.longitude != null) {
      const userPt = [liveCoords.latitude, liveCoords.longitude];
      const userIcon = L.divIcon({
        className: 'sales-user-gps-pin',
        html: '<div style="width:14px;height:14px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 4px rgba(37,99,235,0.28);"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7]
      });
      L.marker(userPt, { icon: userIcon }).bindPopup('<b>Your Live Location</b>').addTo(layer);
    }

    if (coords.length > 1) {
      L.polyline(coords, { color: '#d97706', weight: 3.5, opacity: 0.9 }).addTo(layer);
    }
    if (selectedPt) {
      mapInstanceRef.current.setView(selectedPt, 14);
    } else if (coords.length > 0) {
      mapInstanceRef.current.fitBounds(coords, { padding: [25, 25], maxZoom: 14 });
    }
    setTimeout(() => mapInstanceRef.current?.invalidateSize(), 250);
  }, [leafletLoaded, activeSessionData, previewStops, selectedStopId, eodSummary, liveCoords]);

  // Fetch live traffic / distance matrix ETA from current GPS to planned stops
  useEffect(() => {
    const stops = activeSessionData?.plannedList || [];
    const dests = stops
      .filter(s => s.status === 'PENDING' && s.store?.latitude && s.store?.longitude)
      .slice(0, 20)
      .map(s => ({ id: String(s.store._id), lat: s.store.latitude, lng: s.store.longitude }));
    if (dests.length === 0) return;

    let cancelled = false;
    const fetchEta = async (origin) => {
      try {
        const res = await axios.post('/field-sales/travel-eta', { origin, destinations: dests });
        if (!cancelled && res.data?.success) {
          setTravelEtaMap(res.data.data || {});
          setEtaSource(res.data.source || 'gps_estimate');
        }
      } catch (e) {}
    };

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => fetchEta({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => fetchEta({ lat: dests[0].lat, lng: dests[0].lng }),
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
      );
    } else {
      fetchEta({ lat: dests[0].lat, lng: dests[0].lng });
    }
    return () => { cancelled = true; };
  }, [activeSessionData?.beat?._id, activeSessionData?.plannedList?.length]);

  const handleStartBeat = async (beatId) => {
    setActionLoading(true);
    try {
      let latitude = 12.9249;
      let longitude = 80.1000;
      if (navigator.geolocation) {
        try {
          const pos = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 4000 })
          );
          latitude = pos.coords.latitude;
          longitude = pos.coords.longitude;
        } catch (e) {}
      }
      await axios.post('/field-sales/beats/sessions/start', { beatId, latitude, longitude });
      await fetchBeatState();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to start Beat');
    } finally {
      setActionLoading(false);
    }
  };

  const handleQuickCreateAndStartBeat = async (name, storeIds) => {
    if (!name || !storeIds || storeIds.length === 0) {
      alert('Please enter a Beat name and select at least 1 store');
      return;
    }
    const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+beat$/i, '').replace(/\s+/g, ' ');
    const targetKey = norm(name);
    const existing = (dailyData?.availableBeats || []).find(b => norm(b.name) === targetKey);
    if (existing?._id) {
      setShowCreateBeat(false);
      await handleStartBeat(existing._id);
      return;
    }
    setActionLoading(true);
    try {
      const code = `BT-${Date.now().toString().slice(-4)}`;
      const createRes = await axios.post('/field-sales/beats', {
        name: name.trim(),
        code,
        territory: name.trim(),
        storeIds
      });
      if (createRes.data?.success && createRes.data.data?._id) {
        setShowCreateBeat(false);
        setCustomBeatName('');
        setCustomBeatStoreIds([]);
        await handleStartBeat(createRes.data.data._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create Beat');
      setActionLoading(false);
    }
  };

  const handleCompleteBeat = async (reasonText = '') => {
    if (!activeSessionData?.session?._id) return;
    const hasRemaining = (activeSessionData?.remainingCount || 0) > 0;
    if (hasRemaining && !reasonText.trim()) {
      setFinishReason('');
      setShowFinishModal(true);
      return;
    }
    setActionLoading(true);
    try {
      const res = await axios.post(`/field-sales/beats/sessions/${activeSessionData.session._id}/complete`, {
        incompleteReason: reasonText.trim()
      });
      if (res.data?.success) {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
          layerRef.current = null;
        }
        setShowFinishModal(false);
        setFinishReason('');
        setEodSummary(res.data.data.summary);
        setActiveSessionData(null);
      }
    } catch (err) {
      alert('Failed to complete Beat');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSwitchActiveBeat = async (targetBeatId) => {
    if (!activeSessionData?.session?._id || !targetBeatId) return;
    setActionLoading(true);
    try {
      await axios.post(`/field-sales/beats/sessions/${activeSessionData.session._id}/switch`, {
        beatId: targetBeatId,
        overrideReason: 'Salesperson switched Beat'
      });
      setShowChangeBeatModal(false);
      await fetchBeatState();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to switch Beat');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSwitchToAreaBeat = async (area) => {
    setActionLoading(true);
    try {
      const code = `BT-${Date.now().toString().slice(-4)}`;
      const createRes = await axios.post('/field-sales/beats', {
        name: `${area.area} Beat`,
        code,
        territory: area.area,
        storeIds: area.storeIds
      });
      if (createRes.data?.success && createRes.data.data?._id) {
        await handleSwitchActiveBeat(createRes.data.data._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to switch Beat');
      setActionLoading(false);
    }
  };

  const getLiveCoords = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      return reject(new Error('GPS is not supported on this device. Please use a mobile device with GPS enabled.'));
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          updatedAt: Date.now()
        };
        setLiveCoords(next);
        setGpsStatus('ready');
        setGpsError('');
        resolve(next);
      },
      () => {
        navigator.geolocation.getCurrentPosition(
          (pos2) => {
            const next = {
              latitude: pos2.coords.latitude,
              longitude: pos2.coords.longitude,
              accuracy: pos2.coords.accuracy ? Math.round(pos2.coords.accuracy) : null,
              updatedAt: Date.now()
            };
            setLiveCoords(next);
            setGpsStatus('ready');
            setGpsError('');
            resolve(next);
          },
          (err2) => {
            if (liveCoords && Date.now() - (liveCoords.updatedAt || 0) <= 60000) {
              return resolve(liveCoords);
            }
            reject(new Error(err2?.message || 'Unable to get live GPS location. Please enable location permissions.'));
          },
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 15000 }
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  });

  const handlePinStoreGps = async (st) => {
    if (!st) return;
    if (!liveCoords?.latitude || !liveCoords?.longitude) {
      alert('Waiting for live GPS signal. Please enable location access and try again.');
      refreshLiveGps();
      return;
    }
    if (!window.confirm(`Are you physically standing at "${st.name}" right now?\n\nThis will save your current GPS location as this shop's fixed Check-In pin.`)) {
      return;
    }
    setActionLoading(true);
    try {
      const freshCoords = await getLiveCoords();
      await axios.put(`/stores/${st._id}/match-location`, {
        latitude: freshCoords.latitude,
        longitude: freshCoords.longitude,
        locationName: st.address || st.city || st.name
      });
      await fetchBeatState();
    } catch (err) {
      alert(err.response?.data?.message || err.message || 'Failed to pin shop GPS location.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckInStore = async (st, revisitOpts = null) => {
    if (!st) return;
    const isRevisit = Boolean(revisitOpts?.isRevisit);
    const revisitReason = revisitOpts?.revisitReason || '';
    setActionLoading(true);
    try {
      const coords = await getLiveCoords();
      const sLat = Number(st.latitude);
      const sLng = Number(st.longitude);
      const hasStoreGps =
        st.latitude != null &&
        st.longitude != null &&
        Number.isFinite(sLat) &&
        Number.isFinite(sLng) &&
        Math.abs(sLat) > 1 &&
        Math.abs(sLng) > 1;
      if (!hasStoreGps) {
        alert(`GPS location is not pinned for "${st.name}". Pin the shop GPS on-site before checking in.`);
        return;
      }
      const dist = haversineMeters(coords.latitude, coords.longitude, sLat, sLng);
      if (dist > BEAT_CHECKIN_RADIUS_METERS) {
        const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)}m`;
        alert(`You are not at ${st.name} (${distLabel} away). Check-In is allowed only within ${BEAT_CHECKIN_RADIUS_METERS}m of the shop.`);
        return;
      }

      const payload = {
        storeId: st._id,
        dealerId: st.dealerId?._id || st.dealerId,
        visitorName: 'Sales Representative',
        purpose: 'AUTO',
        latitude: coords.latitude,
        longitude: coords.longitude,
        remarks: isRevisit
          ? `Unexpected Beat Revisit at ${st.name}: ${revisitReason}`
          : `Beat Check-In at ${st.name}`
      };
      if (isRevisit) {
        payload.isRevisit = true;
        payload.revisitReason = revisitReason;
      }

      const res = await axios.post('/field-sales/visits/check-in', payload);
      if (res.data?.success) {
        const visit = res.data.data;
        const activeData = {
          visit,
          store: st,
          purpose: visit.purpose || 'Routine Beat',
          startedAt: new Date().toISOString()
        };
        setRevisitModalStore(null);
        localStorage.setItem('mansara_active_visit', JSON.stringify(activeData));
        navigate(`/sales/store-visit/${st._id}`, { state: activeData });
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.code === 'OUT_OF_RADIUS') {
        setOutOfRadiusInfo({ ...errData, targetStore: st });
      } else if (errData?.code === 'ALREADY_VISITED_TODAY' && !isRevisit) {
        setRevisitModalStore(st);
      } else {
        alert(errData?.message || err.message || 'Check-in failed');
      }
    } finally {
      setActionLoading(false);
    }
  };

  const openDirections = (st) => {
    if (st?.latitude != null && st?.longitude != null) {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${st.latitude},${st.longitude}`, '_blank');
    } else if (st?.address) {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(st.address)}`, '_blank');
    }
  };

  const handleSkipStoreSubmit = async (e) => {
    e.preventDefault();
    if (!skipStore || !activeSessionData?.session?._id) return;
    setActionLoading(true);
    try {
      await axios.post(`/field-sales/beats/sessions/${activeSessionData.session._id}/stop`, {
        storeId: skipStore._id,
        skipped: true,
        skipReason,
        rescheduleDate: rescheduleDate || null
      });
      setSkipStore(null);
      setRescheduleDate('');
      await fetchBeatState();
    } catch (err) {
      alert('Failed to record missed visit');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-xs font-bold text-slate-500">Loading Today's Beat...</div>
    );
  }

  // END-OF-DAY SUMMARY VIEW
  if (eodSummary) {
    return (
      <div className="max-w-lg mx-auto space-y-4 pb-20">
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h2 className="text-lg font-black text-slate-900">Daily Beat Completed!</h2>
          <p className="text-xs text-slate-600">{eodSummary.beatName}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-xl font-black text-slate-900">{eodSummary.visited} / {eodSummary.totalAssigned}</div>
            <div className="text-[11px] font-bold text-slate-500">Stores Visited</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-xl font-black text-amber-600">{eodSummary.actualDistanceKm} km</div>
            <div className="text-[11px] font-bold text-slate-500">Distance Covered</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-xl font-black text-emerald-600">{eodSummary.ordersTaken}</div>
            <div className="text-[11px] font-bold text-slate-500">Orders Taken</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
            <div className="text-xl font-black text-blue-600">{eodSummary.paymentCollections}</div>
            <div className="text-[11px] font-bold text-slate-500">Payments Collected</div>
          </div>
        </div>

        {eodSummary.incompleteReason && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900">
            <span className="font-black">Incomplete Beat Reason: </span>
            <span>{eodSummary.incompleteReason}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => { setEodSummary(null); fetchBeatState(); }}
          className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer shadow-xs"
        >
          Back to Daily Beats
        </button>
      </div>
    );
  }

  // ACTIVE BEAT DASHBOARD
  if (activeSessionData) {
    const { beat, totalStores, completedCount, remainingCount, progressPct, nextPlannedStop, plannedList } = activeSessionData;
    return (
      <div key="active-beat" className="max-w-2xl mx-auto space-y-4 pb-24">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base sm:text-lg font-black text-slate-900 truncate min-w-0">{beat?.name}</h1>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowChangeBeatModal(true)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Change Beat
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleCompleteBeat()}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer whitespace-nowrap"
              >
                Finish Beat
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-1">
            <div className="bg-slate-50 rounded-xl p-2.5">
              <div className="text-lg font-black text-slate-900">{totalStores}</div>
              <div className="text-[10px] font-bold text-slate-500">Total</div>
            </div>
            <div className="bg-emerald-50 rounded-xl p-2.5">
              <div className="text-lg font-black text-emerald-700">{completedCount}</div>
              <div className="text-[10px] font-bold text-emerald-700">Completed</div>
            </div>
            <div className="bg-amber-50 rounded-xl p-2.5">
              <div className="text-lg font-black text-amber-700">{remainingCount}</div>
              <div className="text-[10px] font-bold text-amber-700">Remaining</div>
            </div>
          </div>

          {/* Live GPS Verification Strip */}
          <div className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
            gpsStatus === 'ready'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : gpsStatus === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}>
            <div className="flex items-center gap-1.5 min-w-0 font-bold">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {gpsStatus === 'ready'
                  ? `GPS Ready${liveCoords?.accuracy ? ` (±${liveCoords.accuracy}m)` : ''} • Check-In unlocks within ${BEAT_CHECKIN_RADIUS_METERS}m`
                  : gpsStatus === 'error'
                  ? gpsError || 'Location access needed to unlock Check-In'
                  : 'Fetching live GPS location...'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => refreshLiveGps()}
              className="px-2 py-1 rounded-lg bg-white/80 hover:bg-white border border-current/20 text-[10px] font-black shrink-0 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${gpsStatus === 'acquiring' ? 'animate-spin' : ''}`} />
              <span>Refresh GPS</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-bold text-slate-600">
              <span>Beat Progress</span>
              <span>{progressPct}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        </div>

        {/* 2. Route Map */}
        <div className="bg-white border border-slate-200 rounded-2xl p-2.5 relative z-0 overflow-hidden" style={{ isolation: 'isolate' }}>
          <div ref={mapRef} className="w-full h-56 rounded-xl bg-slate-100 relative z-0" />
        </div>

        {/* 3. Planned Route List (10-store daily target @ 30 min/store + Travel ETA) */}
        {(() => {
          const displayedStops = (focusTopTen && plannedList.length > 10)
            ? plannedList.slice(0, 10)
            : plannedList;
          const estHours = ((displayedStops.length * 30) / 60).toFixed(1);
          const calcEtaText = (idx) => {
            if (idx === 0) return null;
            const prev = displayedStops[idx - 1]?.store;
            const cur = displayedStops[idx]?.store;
            if (!prev?.latitude || !prev?.longitude || !cur?.latitude || !cur?.longitude) return null;
            const toRad = (v) => (v * Math.PI) / 180;
            const dLat = toRad(cur.latitude - prev.latitude);
            const dLon = toRad(cur.longitude - prev.longitude);
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(prev.latitude)) * Math.cos(toRad(cur.latitude)) * Math.sin(dLon / 2) ** 2;
            const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            const mins = Math.max(3, Math.round((km / 20) * 60 + 2));
            return `${km.toFixed(1)} km • ~${mins} min`;
          };

          return (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <div>
                  <h3 className="text-xs font-black uppercase text-slate-500">
                    Beat Route ({displayedStops.length}{plannedList.length > 10 && focusTopTen ? ` of ${plannedList.length}` : ''} Stops)
                  </h3>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    ~30 min/store • Est. {estHours} hrs{plannedList.length > 10 ? ' (10-store daily target)' : ''}
                    {etaSource === 'google_traffic' ? ' • Live Traffic' : ''}
                  </p>
                </div>
                {plannedList.length > 10 && (
                  <button
                    type="button"
                    onClick={() => setFocusTopTen(prev => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black cursor-pointer shrink-0"
                  >
                    {focusTopTen ? `Show All (${plannedList.length})` : 'Focus First 10'}
                  </button>
                )}
              </div>
              {displayedStops.map((item, idx) => {
                const liveEta = travelEtaMap[String(item.store._id)];
                const eta = liveEta
                  ? `${liveEta.distanceText} • ${liveEta.durationText}${liveEta.trafficLevel === 'HEAVY' ? ' (Heavy Traffic)' : liveEta.trafficLevel === 'MODERATE' ? ' (Moderate Traffic)' : ''}`
                  : calcEtaText(idx);
                const sLat = Number(item.store?.latitude);
                const sLng = Number(item.store?.longitude);
                const hasStoreGps =
                  item.store?.latitude != null &&
                  item.store?.longitude != null &&
                  Number.isFinite(sLat) &&
                  Number.isFinite(sLng) &&
                  Math.abs(sLat) > 1 &&
                  Math.abs(sLng) > 1;
                const distMeters =
                  hasStoreGps && liveCoords?.latitude != null && liveCoords?.longitude != null
                    ? Math.round(haversineMeters(liveCoords.latitude, liveCoords.longitude, sLat, sLng))
                    : null;
                const inCheckInRange = distMeters !== null && distMeters <= BEAT_CHECKIN_RADIUS_METERS;
                const distText =
                  distMeters === null
                    ? null
                    : distMeters >= 1000
                    ? `${(distMeters / 1000).toFixed(1)} km away`
                    : `${distMeters}m away`;

                return (
                  <div
                    key={item.store._id}
                    onClick={() => setSelectedStopId(item.store._id)}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-2 text-xs cursor-pointer ${
                      item.status === 'COMPLETED'
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : inCheckInRange
                        ? 'bg-emerald-50/40 border-emerald-300'
                        : selectedStopId === item.store._id
                        ? 'bg-amber-50 border-amber-400'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-6 h-6 rounded-full font-black flex items-center justify-center shrink-0 text-[11px] ${
                        item.status === 'COMPLETED' ? 'bg-emerald-500 text-white' : inCheckInRange ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-800'
                      }`}>
                        {item.sequence}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{item.store.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.store.address || item.store.city}
                          {eta ? ` • ${eta}` : ''}
                        </div>
                        {item.status === 'PENDING' && (
                          <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                            {inCheckInRange ? (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                                At Location ({distMeters}m)
                              </span>
                            ) : !hasStoreGps ? (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                                Shop GPS Not Pinned
                              </span>
                            ) : distText ? (
                              <span className="text-[10px] font-semibold text-slate-500">
                                {distText}
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400">
                                Waiting for GPS
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
              {item.status === 'COMPLETED' ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-black text-emerald-700">Visited ✓</span>
                  {inCheckInRange && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={(e) => { e.stopPropagation(); setRevisitModalStore(item.store); }}
                      title="Unexpected revisit (does not increase daily visit count)"
                      className="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-black cursor-pointer flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Revisit</span>
                    </button>
                  )}
                </div>
              ) : item.status === 'SKIPPED' ? (
                <span className="text-[10px] font-black text-rose-600 shrink-0">Skipped</span>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setSkipStore(item.store); }}
                    className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-600 font-bold cursor-pointer"
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); openDirections(item.store); }}
                    title="Navigate to shop"
                    className="p-1.5 rounded-lg bg-slate-100 text-blue-600 cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                  </button>
                  {inCheckInRange ? (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={(e) => { e.stopPropagation(); handleCheckInStore(item.store); }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black cursor-pointer"
                    >
                      Check-In
                    </button>
                  ) : !hasStoreGps && liveCoords ? (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={(e) => { e.stopPropagation(); handlePinStoreGps(item.store); }}
                      title="Save your current location as this shop's GPS pin when you are at the shop"
                      className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      Pin GPS
                    </button>
                  ) : null}
                </div>
              )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* Unplanned / Newly Added Beat Stores available to add to Today's Route */}
        {(() => {
          const plannedIds = new Set(plannedList.map(p => String(p.store._id)));
          const extraStores = (beat?.stores || []).filter(st => !plannedIds.has(String(st._id)));
          if (extraStores.length === 0) return null;
          return (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-black uppercase text-slate-500 px-1">Other Beat Stores (Not in Today's Route)</h3>
              {extraStores.map(st => (
                <div key={st._id} className="p-3 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{st.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{st.address || st.city}</div>
                  </div>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={async () => {
                      setActionLoading(true);
                      try {
                        await axios.post(`/field-sales/beats/sessions/${activeSessionData.session._id}/add-stop`, { storeId: st._id });
                        await fetchBeatState();
                      } catch (e) {
                        alert('Failed to add store to route');
                      } finally {
                        setActionLoading(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-black shrink-0 cursor-pointer"
                  >
                    + Add to Route
                  </button>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Change Beat Modal */}
        {showChangeBeatModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md max-h-[85vh] overflow-y-auto p-4 space-y-3 text-xs shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-sm font-black text-slate-900">Change Today's Beat</h3>
                <button type="button" onClick={() => setShowChangeBeatModal(false)} className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold cursor-pointer">
                  Close
                </button>
              </div>

              {(dailyData?.availableBeats || []).length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-black uppercase text-slate-500">Configured Beats</p>
                  {dailyData.availableBeats.map(b => (
                    <div key={b._id} className="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-black text-slate-900">{b.name}</div>
                        <div className="text-[11px] text-slate-500">{b.stores?.length || 0} Stores</div>
                      </div>
                      <button
                        type="button"
                        disabled={actionLoading || b._id === beat?._id}
                        onClick={() => handleSwitchActiveBeat(b._id)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-black disabled:opacity-40 cursor-pointer"
                      >
                        {b._id === beat?._id ? 'Current' : 'Select'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {(dailyData?.storeAreas || []).length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-[10px] font-black uppercase text-slate-500">Beats from Shop Data</p>
                  {dailyData.storeAreas.map(area => (
                    <div key={area.area} className="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-black text-slate-900">{area.area}</div>
                        <div className="text-[11px] text-slate-500">{area.storeCount} Stores</div>
                      </div>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleSwitchToAreaBeat(area)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold cursor-pointer"
                      >
                        Select
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Missed / Skip Store Modal */}
        {skipStore && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <form onSubmit={handleSkipStoreSubmit} className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm p-4 space-y-3 text-xs shadow-xl">
              <h3 className="text-sm font-black text-slate-900">Skip / Missed Visit: {skipStore.name}</h3>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason *</label>
                <select value={skipReason} onChange={e => setSkipReason(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-2 font-medium">
                  <option value="Store Closed">Store Closed</option>
                  <option value="Owner Unavailable">Owner Unavailable</option>
                  <option value="No Order Today">No Order Today</option>
                  <option value="Time Constraint">Time Constraint</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Reschedule Date (Optional)</label>
                <input type="date" value={rescheduleDate} onChange={e => setRescheduleDate(e.target.value)} className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono" />
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setSkipStore(null)} className="flex-1 py-2 rounded-xl bg-slate-100 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={actionLoading} className="flex-1 py-2 rounded-xl bg-rose-500 text-white font-black cursor-pointer">
                  Confirm Skip
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Finish Incomplete Beat Reason Modal */}
        {showFinishModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!finishReason.trim()) return;
                handleCompleteBeat(finishReason);
              }}
              className="bg-white rounded-3xl p-5 w-full max-w-md space-y-4 text-xs shadow-2xl border border-slate-200"
            >
              <div>
                <h3 className="text-sm font-black text-slate-900">Finish Beat Early?</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {remainingCount} {remainingCount === 1 ? 'store is' : 'stores are'} still remaining. Please enter the reason why the Beat is not completed.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {['Shop Closed', 'Time Exceeded', 'Traffic / Vehicle Issue', 'Customer Unavailable', 'Weather / Rain'].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setFinishReason(r)}
                    className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-all ${
                      finishReason === r
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <textarea
                rows="2"
                required
                value={finishReason}
                onChange={(e) => setFinishReason(e.target.value)}
                placeholder="Enter reason for incomplete Beat..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowFinishModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !finishReason.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black cursor-pointer"
                >
                  {actionLoading ? 'Finishing...' : 'Confirm Finish Beat'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* You Are Not Here (Out of Radius) Modal */}
        {outOfRadiusInfo && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 w-full max-w-md space-y-3.5 text-xs shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-600">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <h3 className="text-sm font-black text-slate-900">You are not here</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOutOfRadiusInfo(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-slate-600 leading-relaxed">
                {outOfRadiusInfo.message} Check-in is only allowed within{' '}
                <span className="font-bold text-slate-900">{outOfRadiusInfo.radiusMeters || 300}m</span> of the store.
              </p>

              {outOfRadiusInfo.nearestStore ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
                  <p className="text-[11px] font-black text-emerald-800 uppercase">Nearest Store in Your Radius</p>
                  <p className="text-xs font-black text-slate-900">
                    {outOfRadiusInfo.nearestStore.name} ({outOfRadiusInfo.nearestStore.distanceMeters}m away)
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const ns = outOfRadiusInfo.nearestStore;
                      setOutOfRadiusInfo(null);
                      handleCheckInStore(ns);
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs cursor-pointer"
                  >
                    Check-In to {outOfRadiusInfo.nearestStore.name}
                  </button>
                </div>
              ) : outOfRadiusInfo.closestStore ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <p className="text-[11px] font-bold text-amber-900">
                    Closest store to your GPS: <span className="font-black">{outOfRadiusInfo.closestStore.name}</span>{' '}
                    ({outOfRadiusInfo.closestStore.distanceMeters >= 1000
                      ? `${(outOfRadiusInfo.closestStore.distanceMeters / 1000).toFixed(2)} km`
                      : `${outOfRadiusInfo.closestStore.distanceMeters}m`} away)
                  </p>
                </div>
              ) : null}

              <div className="flex gap-2">
                {outOfRadiusInfo.targetStore && (
                  <button
                    type="button"
                    onClick={() => openDirections(outOfRadiusInfo.targetStore)}
                    className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                  >
                    Get Directions
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOutOfRadiusInfo(null)}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // DAILY BEAT SELECTION & ROUTE PREVIEW
  const normBeatKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+beat$/i, '').replace(/\s+/g, ' ');
  const availableBeats = dailyData?.availableBeats || [];
  const existingBeatNamesSet = new Set(availableBeats.map(b => normBeatKey(b.name)));
  const storeAreas = (dailyData?.storeAreas || []).filter(
    a => a.storeCount >= 2 && !existingBeatNamesSet.has(normBeatKey(a.area))
  );
  const allStores = dailyData?.allStores || [];
  const defaultBeat = dailyData?.defaultBeat;
  const previewBeat = availableBeats.find(b => b._id === previewBeatId) || null;

  return (
    <div key="daily-beats" className="max-w-2xl mx-auto space-y-4 pb-24">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/sales')}
            className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0 shadow-2xs"
            aria-label="Back to Dashboard"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 leading-tight">
              {dailyData?.isAdminAssigned ? 'Your Beat' : 'Select Beat'}
            </h1>
          </div>
        </div>
        {!dailyData?.isAdminAssigned && (
          <button
            type="button"
            onClick={() => setShowCreateBeat(prev => !prev)}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer shrink-0"
          >
            {showCreateBeat ? 'Close' : '+ Choose / Create Beat'}
          </button>
        )}
      </div>

      {/* Tomorrow's Beat Preview */}
      {dailyData?.tomorrowBeat && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700">
              Tomorrow ({dailyData.tomorrowWeekday} • {dailyData.tomorrowDate})
            </span>
            <h3 className="text-xs font-black text-slate-900 truncate mt-0.5">
              {dailyData.tomorrowBeat.name}
            </h3>
            <p className="text-[11px] text-slate-500">
              {dailyData.tomorrowBeat.stores?.length || 0} Stores
              {dailyData.isTomorrowAdminAssigned ? ' • Admin Assigned' : ''}
            </p>
          </div>
          <span className="shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-600">
            Upcoming
          </span>
        </div>
      )}

      {/* Search by Shop Name or Beat */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={beatShopSearch}
          onChange={(e) => setBeatShopSearch(e.target.value)}
          placeholder="Search shop name to find its Beat, or search Beat..."
          className="w-full bg-white border border-slate-200 focus:border-amber-500 rounded-2xl pl-10 pr-9 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none shadow-2xs"
        />
        {beatShopSearch && (
          <button
            type="button"
            onClick={() => setBeatShopSearch('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Quick Create / Choose Custom Beat */}
      {!dailyData?.isAdminAssigned && showCreateBeat && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
          <h3 className="text-sm font-black text-slate-900">Create & Start Custom Beat</h3>
          <input
            type="text"
            value={customBeatName}
            onChange={(e) => setCustomBeatName(e.target.value)}
            placeholder="Beat / Area Name (e.g. Tambaram Beat)"
            className="w-full border border-slate-300 rounded-xl px-3 py-2 font-medium"
          />
          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {allStores.map(st => {
              const checked = customBeatStoreIds.includes(st._id);
              return (
                <label key={st._id} className={`flex items-center justify-between gap-2 p-2 rounded-xl border cursor-pointer ${checked ? 'bg-amber-50 border-amber-400' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setCustomBeatStoreIds(prev => checked ? prev.filter(id => id !== st._id) : [...prev, st._id])}
                    />
                    <span className="font-bold text-slate-900 truncate">{st.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 shrink-0">{st.city || st.zone || ''}</span>
                </label>
              );
            })}
          </div>
          <button
            type="button"
            disabled={actionLoading || !customBeatName || customBeatStoreIds.length === 0}
            onClick={() => handleQuickCreateAndStartBeat(customBeatName, customBeatStoreIds)}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer disabled:opacity-50"
          >
            Create & Start Beat ({customBeatStoreIds.length} stores)
          </button>
        </div>
      )}

      {(() => {
        const q = beatShopSearch.trim().toLowerCase();
        const matchStore = (st) =>
          String(st.name || '').toLowerCase().includes(q) ||
          String(st.city || '').toLowerCase().includes(q) ||
          String(st.address || '').toLowerCase().includes(q) ||
          String(st.pincode || '').toLowerCase().includes(q);

        const filteredBeats = q
          ? availableBeats.filter(b =>
              String(b.name || '').toLowerCase().includes(q) ||
              String(b.code || '').toLowerCase().includes(q) ||
              (b.stores || []).some(matchStore)
            )
          : availableBeats;

        const filteredAreas = q
          ? storeAreas.filter(a =>
              String(a.area || '').toLowerCase().includes(q) ||
              (a.stores || []).some(matchStore)
            )
          : storeAreas;

        return (
          <>
            {filteredBeats.length > 0 && (
              <div className="space-y-2.5">
                {filteredBeats.map(b => {
                  const isDefault = defaultBeat?._id === b._id;
                  const isSelected = previewBeat?._id === b._id;
                  const storesList = b.stores || [];
                  const matchedStores = q ? storesList.filter(matchStore) : storesList;
                  const isExpanded = expandedBeatKey === b._id || (q && matchedStores.length > 0 && !String(b.name || '').toLowerCase().includes(q));
                  return (
                    <div
                      key={b._id}
                      onClick={() => setPreviewBeatId(b._id)}
                      className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-2 ${
                        isSelected ? 'bg-amber-50/60 border-amber-500' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-900 text-white">
                            {isDefault && dailyData?.isAdminAssigned ? 'Admin Assigned' : b.code}
                          </span>
                          <h3 className="text-sm font-black text-slate-900 mt-1 truncate">{b.name}</h3>
                        </div>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={(e) => { e.stopPropagation(); handleStartBeat(b._id); }}
                          className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Start Beat</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                        <div className="flex items-center gap-4">
                          <span>{storesList.length} Stores</span>
                          <span>{b.estimatedDistanceKm || 0} km</span>
                          <span>~{Math.round((b.estimatedDurationMin || 0) / 60 * 10) / 10} hrs</span>
                        </div>
                        {storesList.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedBeatKey(prev => prev === b._id ? null : b._id);
                            }}
                            className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-800 font-bold cursor-pointer"
                          >
                            <span>{isExpanded ? 'Hide Shops' : 'View Shops'}</span>
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </div>

                      {isExpanded && matchedStores.length > 0 && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2 pt-2 border-t border-slate-100 max-h-48 overflow-y-auto space-y-1.5"
                        >
                          {matchedStores.map((st, idx) => (
                            <div key={st._id || idx} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px] flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <span className="font-bold text-slate-900 truncate">{st.name}</span>
                              </div>
                              <span className="text-[10px] text-slate-500 shrink-0 truncate max-w-[120px]">
                                {st.city || st.address || ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Always list all Beats grouped by Shop Data (City / Zone) */}
            {filteredAreas.length > 0 ? (
              <div className="space-y-2.5">
                <p className="text-xs font-black uppercase text-slate-500 px-1">
                  Beats from Shop Data ({filteredAreas.length})
                </p>
                {filteredAreas.map(area => {
                  const areaKey = `area:${area.area}`;
                  const areaStores = area.stores || [];
                  const matchedAreaStores = q ? areaStores.filter(matchStore) : areaStores;
                  const isAreaExpanded = expandedBeatKey === areaKey || (q && matchedAreaStores.length > 0 && !String(area.area || '').toLowerCase().includes(q));
                  return (
                    <div key={area.area} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 truncate">{area.area}</h3>
                          <div className="flex items-center gap-3 mt-0.5">
                            <p className="text-[11px] text-slate-500">{area.storeCount} {area.storeCount === 1 ? 'Store' : 'Stores'}</p>
                            {areaStores.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setExpandedBeatKey(prev => prev === areaKey ? null : areaKey)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
                              >
                                <span>{isAreaExpanded ? 'Hide Shops' : 'View Shops'}</span>
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isAreaExpanded ? 'rotate-180' : ''}`} />
                              </button>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleQuickCreateAndStartBeat(`${area.area} Beat`, area.storeIds)}
                          className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Start Beat</span>
                        </button>
                      </div>

                      {isAreaExpanded && matchedAreaStores.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 max-h-48 overflow-y-auto space-y-1.5">
                          {matchedAreaStores.map((st, idx) => (
                            <div key={st._id || idx} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px] flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <span className="font-bold text-slate-900 truncate">{st.name}</span>
                              </div>
                              <span className="text-[10px] text-slate-500 shrink-0 truncate max-w-[120px]">
                                {st.city || st.address || ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : filteredBeats.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
                {q ? `No Beats or shops matching "${beatShopSearch}".` : 'No stores or Beats found yet. Register a store in GPS Check-In or create a Beat above.'}
              </div>
            ) : null}
          </>
        );
      })()}
      <RevisitReasonModal
        open={Boolean(revisitModalStore)}
        storeName={revisitModalStore?.name}
        loading={actionLoading}
        onClose={() => !actionLoading && setRevisitModalStore(null)}
        onConfirm={(reason) => handleCheckInStore(revisitModalStore, { isRevisit: true, revisitReason: reason })}
      />
    </div>
  );
}
