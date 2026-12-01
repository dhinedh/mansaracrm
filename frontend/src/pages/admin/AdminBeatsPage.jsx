// src/pages/admin/AdminBeatsPage.jsx
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  MapPin, Users, Store, CheckCircle2, Plus, ArrowUp, ArrowDown,
  Save, Sparkles, Navigation, Calendar, Trash2, RefreshCw, Layers, Activity
} from 'lucide-react';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => resolve();
    document.body.appendChild(script);
  });
}

export default function AdminBeatsPage() {
  const [activeTab, setActiveTab] = useState('beats'); // 'beats' | 'mapping' | 'route' | 'monitor'
  const [beats, setBeats] = useState([]);
  const [unassignedStores, setUnassignedStores] = useState([]);
  const [allStores, setAllStores] = useState([]);
  const [salesTeam, setSalesTeam] = useState([]);
  const [reports, setReports] = useState(null);
  const [loading, setLoading] = useState(true);

  // Selected Beat for Mapping / Route
  const [selectedBeatId, setSelectedBeatId] = useState('');
  const [selectedStoreIdsToAdd, setSelectedStoreIdsToAdd] = useState([]);
  const [routeStops, setRouteStops] = useState([]);
  const [saving, setSaving] = useState(false);

  // Create / Edit Beat Form
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBeatId, setEditingBeatId] = useState(null);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newTerritory, setNewTerritory] = useState('');
  const [newDays, setNewDays] = useState(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  const [newSalespersons, setNewSalespersons] = useState([]);
  const [newCenterLat, setNewCenterLat] = useState('');
  const [newCenterLng, setNewCenterLng] = useState('');
  const [newRadiusKm, setNewRadiusKm] = useState('5');
  const [newStatus, setNewStatus] = useState('ACTIVE');
  const [newStoreIds, setNewStoreIds] = useState([]);
  const [modalStoreSearch, setModalStoreSearch] = useState('');

  // Daily Assignment
  const [assignBeatId, setAssignBeatId] = useState('');
  const [assignSalespersonId, setAssignSalespersonId] = useState('');
  const [assignDate, setAssignDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Leaflet Map refs & Polygon Geofence Drawing
  const [leafletLoaded, setLeafletLoaded] = useState(false);
  const [drawingPolygon, setDrawingPolygon] = useState(false);
  const [polygonPoints, setPolygonPoints] = useState([]);
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerRef = useRef(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [beatsRes, teamRes, repRes] = await Promise.all([
        axios.get('/field-sales/beats'),
        axios.get('/field-sales/admin/team').catch(() => ({ data: { data: [] } })),
        axios.get('/field-sales/beats/reports').catch(() => ({ data: { data: null } }))
      ]);

      if (beatsRes.data?.success) {
        const d = beatsRes.data.data;
        setBeats(d.beats || []);
        setUnassignedStores(d.unassignedStores || []);
        setAllStores(d.allStores || []);
        if (!selectedBeatId && d.beats?.length > 0) {
          setSelectedBeatId(d.beats[0]._id);
          setAssignBeatId(d.beats[0]._id);
        }
      }
      const teamList = teamRes.data?.data || [];
      setSalesTeam(teamList);
      if (!assignSalespersonId && teamList.length > 0) {
        setAssignSalespersonId(teamList[0]._id || teamList[0].id);
      }
      if (repRes.data?.success) {
        setReports(repRes.data.data);
      }
    } catch (err) {
      console.error('Error loading Beat management data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
    loadLeaflet().then(() => setLeafletLoaded(true));
  }, []);

  const fetchBeatRoute = async (bId) => {
    if (!bId) return;
    try {
      const res = await axios.get(`/field-sales/beats/${bId}/route`);
      if (res.data?.success) {
        setRouteStops(res.data.data.stops || []);
      }
    } catch (e) {
      console.warn('Route fetch error:', e);
    }
  };

  useEffect(() => {
    if (selectedBeatId) {
      fetchBeatRoute(selectedBeatId);
      const b = beats.find(x => x._id === selectedBeatId);
      setPolygonPoints(b?.boundary?.polygon || []);
    }
  }, [selectedBeatId, beats]);

  // Render Leaflet Route Map + Polygon Geofence
  useEffect(() => {
    if (activeTab !== 'route' || !leafletLoaded || !mapRef.current) return;
    const L = window.L;
    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapRef.current).setView([12.9249, 80.1000], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap'
      }).addTo(mapInstanceRef.current);
      layerRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    }

    const map = mapInstanceRef.current;
    const onMapClick = (e) => {
      if (!drawingPolygon) return;
      setPolygonPoints(prev => [...prev, [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))]]);
    };
    map.off('click');
    map.on('click', onMapClick);

    const layer = layerRef.current;
    layer.clearLayers();

    if (polygonPoints.length >= 3) {
      L.polygon(polygonPoints, { color: '#2563eb', fillColor: '#3b82f6', fillOpacity: 0.15, weight: 2 }).addTo(layer);
    }
    polygonPoints.forEach((pt, idx) => {
      L.circleMarker(pt, { radius: 5, color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 1 })
        .bindTooltip(`Vertex ${idx + 1}`)
        .addTo(layer);
    });

    const coords = [];
    routeStops.forEach((stop, idx) => {
      const st = stop.store;
      if (st?.latitude != null && st?.longitude != null) {
        const pt = [Number(st.latitude), Number(st.longitude)];
        coords.push(pt);
        const icon = L.divIcon({
          className: 'beat-stop-pin',
          html: `<div style="background:#f59e0b;color:#0f172a;font-weight:900;width:26px;height:26px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);font-size:11px;">${idx + 1}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });
        L.marker(pt, { icon }).bindPopup(`<b>#${idx + 1} ${st.name}</b><br/>${st.address || ''}`).addTo(layer);
      }
    });

    if (coords.length > 1) {
      L.polyline(coords, { color: '#d97706', weight: 3, dashArray: '6 4' }).addTo(layer);
    }
    const fitPts = coords.length > 0 ? coords : polygonPoints;
    if (fitPts.length > 0 && !drawingPolygon) {
      map.fitBounds(fitPts, { padding: [30, 30] });
    }
    setTimeout(() => map.invalidateSize(), 150);

    return () => { map.off('click', onMapClick); };
  }, [activeTab, leafletLoaded, routeStops, polygonPoints, drawingPolygon]);

  const handleSavePolygon = async () => {
    if (!selectedBeatId) return;
    setSaving(true);
    try {
      const cur = beats.find(x => x._id === selectedBeatId);
      await axios.put(`/field-sales/beats/${selectedBeatId}`, {
        boundary: {
          ...(cur?.boundary || {}),
          polygon: polygonPoints
        }
      });
      setDrawingPolygon(false);
      await fetchAll();
      alert('Polygon geofence saved!');
    } catch (e) {
      alert('Failed to save geofence');
    } finally {
      setSaving(false);
    }
  };

  const selectedBeat = beats.find(b => b._id === selectedBeatId) || null;

  const openCreateModal = () => {
    setEditingBeatId(null);
    setNewName('');
    setNewCode('');
    setNewTerritory('');
    setNewDays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    setNewSalespersons([]);
    setNewCenterLat('');
    setNewCenterLng('');
    setNewRadiusKm('5');
    setNewStatus('ACTIVE');
    setNewStoreIds([]);
    setModalStoreSearch('');
    setShowCreateModal(true);
  };

  const openEditModal = (beat) => {
    setEditingBeatId(beat._id);
    setNewName(beat.name || '');
    setNewCode(beat.code || '');
    setNewTerritory(beat.territory || '');
    setNewDays(beat.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    setNewSalespersons((beat.assignedSalespersons || []).map(u => u._id || u));
    setNewCenterLat(beat.boundary?.centerLat ?? '');
    setNewCenterLng(beat.boundary?.centerLng ?? '');
    setNewRadiusKm(String(beat.boundary?.radiusKm ?? 5));
    setNewStatus(beat.status || 'ACTIVE');
    setNewStoreIds((beat.stores || []).map(s => String(s._id || s)));
    setModalStoreSearch('');
    setShowCreateModal(true);
  };

  const handleCreateBeat = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: newName,
        code: newCode,
        territory: newTerritory,
        workingDays: newDays,
        assignedSalespersons: newSalespersons,
        status: newStatus,
        storeIds: newStoreIds,
        boundary: {
          centerLat: newCenterLat !== '' ? Number(newCenterLat) : null,
          centerLng: newCenterLng !== '' ? Number(newCenterLng) : null,
          radiusKm: Number(newRadiusKm) || 5
        }
      };
      const res = editingBeatId
        ? await axios.put(`/field-sales/beats/${editingBeatId}`, payload)
        : await axios.post('/field-sales/beats', payload);
      if (res.data?.success) {
        setShowCreateModal(false);
        setEditingBeatId(null);
        setSelectedBeatId(res.data.data._id);
        await fetchAll();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save Beat');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStoreConfig = async (storeId, visitFrequency, storePriority) => {
    try {
      await axios.put(`/field-sales/beats/stores/${storeId}/config`, { visitFrequency, storePriority });
      await fetchAll();
    } catch (e) {
      alert('Failed to update store config');
    }
  };

  const handleAssignStores = async () => {
    if (!selectedBeatId || selectedStoreIdsToAdd.length === 0) return;
    setSaving(true);
    try {
      await axios.post(`/field-sales/beats/${selectedBeatId}/stores`, { storeIds: selectedStoreIdsToAdd });
      setSelectedStoreIdsToAdd([]);
      await fetchAll();
      await fetchBeatRoute(selectedBeatId);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to assign stores');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveStore = async (storeId) => {
    if (!selectedBeatId) return;
    try {
      await axios.delete(`/field-sales/beats/${selectedBeatId}/stores/${storeId}`);
      await fetchAll();
      await fetchBeatRoute(selectedBeatId);
    } catch (err) {
      alert('Failed to remove store');
    }
  };

  const moveStop = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= routeStops.length) return;
    const copy = [...routeStops];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setRouteStops(copy.map((s, i) => ({ ...s, sequence: i + 1 })));
  };

  const handleSaveRoute = async () => {
    if (!selectedBeatId) return;
    setSaving(true);
    try {
      await axios.put(`/field-sales/beats/${selectedBeatId}/route`, {
        orderedStoreIds: routeStops.map(s => s.store._id)
      });
      await fetchBeatRoute(selectedBeatId);
      await fetchAll();
      alert('Route sequence saved!');
    } catch (err) {
      alert('Failed to save route');
    } finally {
      setSaving(false);
    }
  };

  const handleOptimizeRoute = async (firstStoreId = null) => {
    if (!selectedBeatId) return;
    setSaving(true);
    try {
      await axios.post('/field-sales/routes/optimize', {
        beatId: selectedBeatId,
        ...(firstStoreId && { firstStoreId }),
        save: true
      });
      await fetchBeatRoute(selectedBeatId);
      await fetchAll();
      if (!firstStoreId) alert('Route optimized automatically!');
    } catch (err) {
      alert('Failed to optimize route');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignDailyBeat = async (e) => {
    e.preventDefault();
    if (!assignBeatId || !assignSalespersonId) return;
    setSaving(true);
    try {
      await axios.post('/field-sales/beats/assignments', {
        beatId: assignBeatId,
        salespersonId: assignSalespersonId,
        date: assignDate
      });
      alert('Daily Beat assigned to salesperson!');
      fetchAll();
    } catch (err) {
      alert('Failed to assign daily beat');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Beat & Route Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Define sales territories, map stores, optimize visit routes & monitor field execution
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchAll}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                const res = await axios.post('/field-sales/beats/auto-generate');
                if (res.data?.success) {
                  alert(res.data.message);
                  await fetchAll();
                }
              } catch (e) {
                alert('Failed to generate Beats');
              } finally {
                setSaving(false);
              }
            }}
            className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-xs font-bold text-indigo-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-Generate</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Create Beat</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 p-4 rounded-2xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Active Beats</span>
          <div className="text-2xl font-black text-slate-900 mt-1">{beats.length}</div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded-2xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Mapped Stores</span>
          <div className="text-2xl font-black text-emerald-600 mt-1">{allStores.length - unassignedStores.length}</div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded-2xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Unassigned Queue</span>
          <div className="text-2xl font-black text-amber-600 mt-1">{unassignedStores.length}</div>
        </div>
        <div className="bg-white border border-slate-200 p-4 rounded-2xl">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Visited Today</span>
          <div className="text-2xl font-black text-blue-600 mt-1">{reports?.metrics?.totalVisitedToday ?? 0}</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'beats', label: '1. Beats & Territories', icon: Layers },
          { id: 'mapping', label: '2. Store Mapping', icon: Store },
          { id: 'route', label: '3. Route Planner & Map', icon: Navigation },
          { id: 'monitor', label: '4. Daily Assign & Monitor', icon: Activity }
        ].map(t => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                active ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BEATS LIST */}
      {activeTab === 'beats' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {beats.length === 0 ? (
            <div className="col-span-full bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              No Beats created yet. Click <b>Create Beat</b> to define your first sales territory.
            </div>
          ) : beats.map(b => (
            <div
              key={b._id}
              onClick={() => setSelectedBeatId(b._id)}
              className={`bg-white border rounded-2xl p-4 space-y-3 cursor-pointer transition-all ${
                selectedBeatId === b._id ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    {b.code}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 mt-1">{b.name}</h3>
                  <p className="text-[11px] text-slate-500">{b.territory || 'General Territory'}</p>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${b.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {b.status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                <div>
                  <div className="text-sm font-black text-slate-900">{b.stores?.length || 0}</div>
                  <div className="text-[10px] text-slate-500">Stores</div>
                </div>
                <div>
                  <div className="text-sm font-black text-slate-900">{b.estimatedDistanceKm || 0} km</div>
                  <div className="text-[10px] text-slate-500">Distance</div>
                </div>
                <div>
                  <div className="text-sm font-black text-slate-900">{Math.round((b.estimatedDurationMin || 0) / 60 * 10) / 10} hr</div>
                  <div className="text-[10px] text-slate-500">Est. Time</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {(b.workingDays || []).map(d => (
                  <span key={d} className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{d}</span>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); openEditModal(b); }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setSelectedBeatId(b._id); setActiveTab('mapping'); }}
                  className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Map Stores
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setSelectedBeatId(b._id); setActiveTab('route'); }}
                  className="flex-1 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-800 border border-amber-200 cursor-pointer"
                >
                  Plan Route
                </button>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!window.confirm(`Delete Beat "${b.name}"?`)) return;
                    try {
                      await axios.delete(`/field-sales/beats/${b._id}`);
                      if (selectedBeatId === b._id) setSelectedBeatId('');
                      await fetchAll();
                    } catch (err) {
                      alert('Failed to delete Beat');
                    }
                  }}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Delete Beat"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: STORE MAPPING */}
      {activeTab === 'mapping' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Unassigned Stores Queue */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900">Unassigned Stores ({unassignedStores.length})</h3>
              <div className="flex items-center gap-2">
                <select
                  value={selectedBeatId}
                  onChange={(e) => setSelectedBeatId(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                >
                  {beats.map(b => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
                <button
                  type="button"
                  disabled={saving || selectedStoreIdsToAdd.length === 0 || !selectedBeatId}
                  onClick={handleAssignStores}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  Add to Beat ({selectedStoreIdsToAdd.length})
                </button>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto space-y-1.5">
              {unassignedStores.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">All active stores are assigned to a Beat.</p>
              ) : unassignedStores.map(st => {
                const checked = selectedStoreIdsToAdd.includes(st._id);
                return (
                  <label
                    key={st._id}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer text-xs ${
                      checked ? 'bg-amber-50 border-amber-400' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setSelectedStoreIdsToAdd(prev =>
                          checked ? prev.filter(id => id !== st._id) : [...prev, st._id]
                        )}
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{st.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{st.address || st.city}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {st.latitude ? `${Number(st.latitude).toFixed(3)}, ${Number(st.longitude).toFixed(3)}` : 'No GPS'}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Right: Selected Beat Stores */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-black text-slate-900">
              {selectedBeat ? `${selectedBeat.name} — Assigned Stores (${selectedBeat.stores?.length || 0})` : 'Select a Beat'}
            </h3>
            <div className="max-h-96 overflow-y-auto space-y-1.5">
              {(selectedBeat?.stores || []).map((st, idx) => (
                <div key={st._id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-900 truncate">{idx + 1}. {st.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{st.address || st.city}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={st.visitFrequency || 'WEEKLY'}
                      onChange={(e) => handleUpdateStoreConfig(st._id, e.target.value, st.storePriority || 'REGULAR')}
                      className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[10px] font-bold"
                    >
                      <option value="DAILY">Daily</option>
                      <option value="THRICE_WEEKLY">3x/wk</option>
                      <option value="TWICE_WEEKLY">2x/wk</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                    </select>
                    <select
                      value={st.storePriority || 'REGULAR'}
                      onChange={(e) => handleUpdateStoreConfig(st._id, st.visitFrequency || 'WEEKLY', e.target.value)}
                      className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[10px] font-bold"
                    >
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="REGULAR">Regular</option>
                      <option value="LOW">Low</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveStore(st._id)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove from Beat"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ROUTE PLANNER & MAP */}
      {activeTab === 'route' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <select
                value={selectedBeatId}
                onChange={(e) => setSelectedBeatId(e.target.value)}
                className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              >
                {beats.map(b => <option key={b._id} value={b._id}>{b.name} ({b.stores?.length || 0} stores)</option>)}
              </select>

              <div className="flex items-center gap-2">
                {selectedBeat && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedBeat)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold cursor-pointer"
                  >
                    Edit Beat
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving || routeStops.length < 2}
                  onClick={() => handleOptimizeRoute()}
                  className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto-Optimize</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveRoute}
                  className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Route</span>
                </button>
              </div>
            </div>

            {routeStops.length > 0 && (
              <div className="flex items-center gap-2 bg-amber-50/70 border border-amber-200 rounded-xl p-2.5 text-xs">
                <span className="font-bold text-amber-900 shrink-0">First Shop (#1):</span>
                <select
                  value={routeStops[0]?.store?._id || ''}
                  disabled={saving}
                  onChange={(e) => handleOptimizeRoute(e.target.value)}
                  className="flex-1 bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900"
                >
                  {routeStops.map((s) => (
                    <option key={s.store._id} value={s.store._id}>
                      {s.store.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="max-h-[420px] overflow-y-auto space-y-2">
              {routeStops.map((stop, idx) => (
                <div key={stop.store._id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 font-black flex items-center justify-center shrink-0 text-[11px]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{stop.store.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {stop.distanceFromPrevKm > 0 ? `${stop.distanceFromPrevKm} km from prev • ~${stop.etaMin} min` : 'Start stop'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {idx > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleOptimizeRoute(stop.store._id)}
                        className="px-2 py-1 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-black text-[10px] cursor-pointer"
                        title="Set as First Shop & Reorder Route"
                      >
                        Set #1
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => moveStop(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 rounded bg-white border border-slate-200 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStop(idx, 1)}
                      disabled={idx === routeStops.length - 1}
                      className="p-1 rounded bg-white border border-slate-200 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
              <span className="font-bold text-slate-700">
                {drawingPolygon ? 'Click map to add boundary points' : `Geofence (${polygonPoints.length} pts)`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDrawingPolygon(prev => !prev)}
                  className={`px-2.5 py-1.5 rounded-lg font-bold border cursor-pointer ${drawingPolygon ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-100 text-slate-700 border-slate-200'}`}
                >
                  {drawingPolygon ? 'Stop Drawing' : 'Draw Geofence'}
                </button>
                {polygonPoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPolygonPoints([])}
                    className="px-2.5 py-1.5 rounded-lg font-bold bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePolygon}
                  className="px-2.5 py-1.5 rounded-lg font-black bg-emerald-600 text-white cursor-pointer disabled:opacity-50"
                >
                  Save Geofence
                </button>
              </div>
            </div>
            <div ref={mapRef} className="w-full h-[430px] rounded-xl bg-slate-100" />
          </div>
        </div>
      )}

      {/* TAB 4: DAILY ASSIGNMENT & LIVE MONITOR */}
      {activeTab === 'monitor' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAssignDailyBeat} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900">Assign Daily Beat</h3>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Salesperson</label>
              <select
                value={assignSalespersonId}
                onChange={(e) => setAssignSalespersonId(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-medium"
              >
                {salesTeam.map(u => <option key={u._id || u.id} value={u._id || u.id}>{u.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Beat</label>
              <select
                value={assignBeatId}
                onChange={(e) => setAssignBeatId(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-medium"
              >
                {beats.map(b => <option key={b._id} value={b._id}>{b.name} ({b.stores?.length || 0} stores)</option>)}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Date</label>
              <input
                type="date"
                value={assignDate}
                onChange={(e) => setAssignDate(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
            >
              Assign Beat
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-black text-slate-900">Today's Active & Completed Beat Sessions</h3>
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Orders: ₹{(reports?.metrics?.totalOrderValue || 0).toLocaleString()}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
                  Collected: ₹{(reports?.metrics?.totalPaymentsCollected || 0).toLocaleString()}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200">
                  Missed: {reports?.metrics?.missedVisitsCount || 0}
                </span>
              </div>
            </div>
            {(reports?.sessions || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No Beat sessions started today yet.</p>
            ) : (
              <div className="space-y-2.5">
                {reports.sessions.map(s => {
                  const total = s.plannedStops?.length || 0;
                  const done = s.actualStops?.filter(a => !a.skipped).length || 0;
                  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                  return (
                    <div key={s._id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-black text-slate-900">{s.salespersonId?.name || 'Salesperson'}</span>
                          <span className="text-slate-500"> • {s.beatId?.name} ({s.beatId?.code})</span>
                        </div>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${s.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                          {s.status}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 flex-wrap gap-2">
                        <span>{done} / {total} Stores Visited ({pct}%)</span>
                        <span>Distance: {s.totalDistanceKm || 0} km / Planned {s.beatId?.estimatedDistanceKm || 0} km</span>
                        <span>Started {new Date(s.startTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE / EDIT BEAT MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateBeat} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3 text-xs shadow-xl">
            <h3 className="text-base font-black text-slate-900">{editingBeatId ? 'Edit Beat' : 'Create New Beat'}</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Beat Name *</label>
                <input required value={newName} onChange={e => setNewName(e.target.value)} placeholder="Tambaram Beat" className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Beat Code *</label>
                <input required value={newCode} onChange={e => setNewCode(e.target.value)} placeholder="BT-001" className="w-full border border-slate-300 rounded-xl px-3 py-2 uppercase" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Territory / Area</label>
                <input value={newTerritory} onChange={e => setNewTerritory(e.target.value)} placeholder="Tambaram, Selaiyur, Camp Road" className="w-full border border-slate-300 rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Status</label>
                <select value={newStatus} onChange={e => setNewStatus(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2.5 py-2 font-bold">
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
            </div>
            {salesTeam.length > 0 && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">Assigned Salespersons</label>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {salesTeam.map(u => {
                    const uid = u._id || u.id;
                    const on = newSalespersons.includes(uid);
                    return (
                      <button
                        key={uid}
                        type="button"
                        onClick={() => setNewSalespersons(prev => on ? prev.filter(x => x !== uid) : [...prev, uid])}
                        className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-white text-slate-600 border-slate-200'}`}
                      >
                        {u.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Stores in Beat ({newStoreIds.length} selected)</label>
              </div>
              <input
                type="text"
                value={modalStoreSearch}
                onChange={e => setModalStoreSearch(e.target.value)}
                placeholder="Search store name or city..."
                className="w-full border border-slate-300 rounded-xl px-3 py-1.5 mb-1.5 text-xs"
              />
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1 bg-slate-50">
                {allStores
                  .filter(st => !modalStoreSearch || `${st.name} ${st.city || ''}`.toLowerCase().includes(modalStoreSearch.toLowerCase()))
                  .map(st => {
                    const sid = String(st._id);
                    const checked = newStoreIds.includes(sid);
                    return (
                      <label key={sid} className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-white cursor-pointer">
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setNewStoreIds(prev => checked ? prev.filter(x => x !== sid) : [...prev, sid])}
                          />
                          <span className="font-bold text-slate-800 truncate">{st.name}</span>
                        </span>
                        <span className="text-[10px] text-slate-500 shrink-0">{st.city || ''}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Working Days</label>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map(d => {
                  const on = newDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setNewDays(prev => on ? prev.filter(x => x !== d) : [...prev, d])}
                      className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-white text-slate-600 border-slate-200'}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Center Lat</label>
                <input type="number" step="any" value={newCenterLat} onChange={e => setNewCenterLat(e.target.value)} placeholder="12.9249" className="w-full border border-slate-300 rounded-xl px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Center Lng</label>
                <input type="number" step="any" value={newCenterLng} onChange={e => setNewCenterLng(e.target.value)} placeholder="80.1000" className="w-full border border-slate-300 rounded-xl px-2.5 py-2" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Radius (km)</label>
                <input type="number" step="any" value={newRadiusKm} onChange={e => setNewRadiusKm(e.target.value)} className="w-full border border-slate-300 rounded-xl px-2.5 py-2" />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 py-2.5 rounded-xl bg-slate-100 font-bold text-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 font-black text-slate-950 cursor-pointer">
                {saving ? 'Saving...' : (editingBeatId ? 'Save Beat' : 'Create Beat')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
