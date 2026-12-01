// src/pages/admin/AdminBeatAllocationPage.jsx
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  MapPin, Users, Calendar, Plus, Trash2, RefreshCw, CheckCircle2, X, Search
} from 'lucide-react';

export default function AdminBeatAllocationPage() {
  const [beats, setBeats] = useState([]);
  const [salespersons, setSalespersons] = useState([]);
  const [stores, setStores] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Allocation form state
  const [selectedSalespersonId, setSelectedSalespersonId] = useState('');
  const [selectedBeatId, setSelectedBeatId] = useState('');
  const [allocationDate, setAllocationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetVisitCount, setTargetVisitCount] = useState('');
  const [filterDate, setFilterDate] = useState('');

  // Add Beat Modal state
  const [showAddBeatModal, setShowAddBeatModal] = useState(false);
  const [newBeatName, setNewBeatName] = useState('');
  const [newBeatCode, setNewBeatCode] = useState('');
  const [newBeatTerritory, setNewBeatTerritory] = useState('');
  const [newBeatStoreIds, setNewBeatStoreIds] = useState([]);
  const [newBeatSalespersons, setNewBeatSalespersons] = useState([]);
  const [storeSearch, setStoreSearch] = useState('');
  const [creatingBeat, setCreatingBeat] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [beatsRes, teamRes, assignRes, shopsRes] = await Promise.all([
        axios.get('/field-sales/beats').catch(() => ({ data: { data: [] } })),
        axios.get('/field-sales/admin/team').catch(() => ({ data: { data: [] } })),
        axios.get(`/field-sales/beats/assignments${filterDate ? `?date=${filterDate}` : ''}`).catch(() => ({ data: { data: [] } })),
        axios.get('/field-sales/shops').catch(() => ({ data: { data: [] } }))
      ]);

      const beatList = beatsRes.data?.data || [];
      const teamList = teamRes.data?.data || [];
      setBeats(beatList);
      setSalespersons(teamList);
      setAssignments(assignRes.data?.data || []);
      setStores(shopsRes.data?.data || []);

      if (!selectedSalespersonId && teamList.length > 0) {
        setSelectedSalespersonId(teamList[0]._id || teamList[0].id);
      }
      if (!selectedBeatId && beatList.length > 0) {
        setSelectedBeatId(beatList[0]._id);
      }
    } catch (err) {
      console.error('Failed to load beat allocation data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [filterDate]);

  const handleAllocateBeat = async (e) => {
    e.preventDefault();
    if (!selectedBeatId || !selectedSalespersonId) {
      alert('Please select both a Salesperson and a Beat.');
      return;
    }
    setSubmitting(true);
    try {
      await axios.post('/field-sales/beats/assignments', {
        beatId: selectedBeatId,
        salespersonId: selectedSalespersonId,
        date: allocationDate,
        targetVisitCount: targetVisitCount ? Number(targetVisitCount) : null
      });
      setTargetVisitCount('');
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to allocate Beat');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveAssignment = async (id) => {
    if (!window.confirm('Remove this Beat allocation?')) return;
    try {
      await axios.delete(`/field-sales/beats/assignments/${id}`);
      setAssignments(prev => prev.filter(a => a._id !== id));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to remove allocation');
    }
  };

  const handleUnassignPermanent = async (beat, spId) => {
    try {
      const updated = (beat.assignedSalespersons || [])
        .map(s => (typeof s === 'object' ? s._id : s))
        .filter(id => String(id) !== String(spId));
      await axios.put(`/field-sales/beats/${beat._id}`, { assignedSalespersons: updated });
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to unassign salesperson');
    }
  };

  const handleCreateBeat = async (e) => {
    e.preventDefault();
    if (!newBeatName.trim()) {
      alert('Please enter a Beat Name.');
      return;
    }
    setCreatingBeat(true);
    try {
      const code = newBeatCode.trim() || `BT-${Date.now().toString().slice(-4)}`;
      const res = await axios.post('/field-sales/beats', {
        name: newBeatName.trim(),
        code: code.toUpperCase(),
        territory: newBeatTerritory.trim() || newBeatName.trim(),
        storeIds: newBeatStoreIds,
        assignedSalespersons: newBeatSalespersons
      });
      if (res.data?.success && res.data.data?._id) {
        setSelectedBeatId(res.data.data._id);
      }
      setShowAddBeatModal(false);
      setNewBeatName('');
      setNewBeatCode('');
      setNewBeatTerritory('');
      setNewBeatStoreIds([]);
      setNewBeatSalespersons([]);
      setStoreSearch('');
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create Beat');
    } finally {
      setCreatingBeat(false);
    }
  };

  const filteredStores = stores.filter(s => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.city || '').toLowerCase().includes(q) ||
      String(s.pincode || '').toLowerCase().includes(q)
    );
  });

  const beatsWithAssignedReps = beats.filter(b => (b.assignedSalespersons || []).length > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Beat Allocation
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Allocate daily Beats to sales executives and add new Beats
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddBeatModal(true)}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Beat</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Allocate Beat Form */}
      <form onSubmit={handleAllocateBeat} className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-600" />
            <span>Allocate Beat to Salesperson</span>
          </h2>
          <button
            type="button"
            onClick={() => setShowAddBeatModal(true)}
            className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ New Beat</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">Salesperson</label>
            <select
              value={selectedSalespersonId}
              onChange={(e) => setSelectedSalespersonId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-semibold focus:outline-none focus:border-amber-500"
            >
              {salespersons.length === 0 ? (
                <option value="">No salespersons found</option>
              ) : (
                salespersons.map(sp => {
                  const id = sp._id || sp.id;
                  return (
                    <option key={id} value={id}>
                      {sp.name} {sp.email ? `(${sp.email})` : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">Beat</label>
            <select
              value={selectedBeatId}
              onChange={(e) => setSelectedBeatId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-semibold focus:outline-none focus:border-amber-500"
            >
              {beats.length === 0 ? (
                <option value="">No Beats available</option>
              ) : (
                beats.map(b => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.stores?.length || 0} Stores)
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">Date</label>
            <input
              type="date"
              value={allocationDate}
              onChange={(e) => setAllocationDate(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-semibold focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">Shops to Visit Today</label>
            <input
              type="number"
              min="1"
              value={targetVisitCount}
              onChange={(e) => setTargetVisitCount(e.target.value)}
              placeholder="All stores in Beat"
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-semibold focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !selectedBeatId || !selectedSalespersonId}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-black text-xs flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-amber-400" />
            <span>{submitting ? 'Allocating...' : 'Allocate Beat'}</span>
          </button>
        </div>
      </form>

      {/* Daily Admin Allocations */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-600" />
            <span>Daily Beat Allocations ({assignments.length})</span>
          </h2>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-semibold">Filter Date:</span>
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
            />
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {assignments.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-500">
            No Admin-allocated daily Beats found. Salespersons can choose their own Beat unless allocated here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-black text-[10px] border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Salesperson</th>
                  <th className="px-3 py-2.5">Beat</th>
                  <th className="px-3 py-2.5">Stores</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map(a => (
                  <tr key={a._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-700">{a.date}</td>
                    <td className="px-3 py-2.5 font-bold text-slate-900">
                      {a.salespersonId?.name || 'Salesperson'}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-amber-700">
                      {a.beatId?.name || 'Deleted Beat'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {a.targetVisitCount
                        ? `${a.targetVisitCount} / ${a.beatId?.stores?.length || 0} Shops`
                        : `${a.beatId?.stores?.length || 0} Stores`}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        a.status === 'STARTED' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveAssignment(a._id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Permanent Beat Assignments */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" />
          <span>Assigned Salespersons on Beats ({beatsWithAssignedReps.length})</span>
        </h2>
        {beatsWithAssignedReps.length === 0 ? (
          <p className="text-xs text-slate-500">No Beats have permanently assigned salespersons.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {beatsWithAssignedReps.map(beat => (
              <div key={beat._id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-900">{beat.name}</span>
                  <span className="text-[10px] font-bold text-slate-500">{beat.stores?.length || 0} Stores</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(beat.assignedSalespersons || []).map(sp => {
                    const spId = typeof sp === 'object' ? sp._id : sp;
                    const spName = typeof sp === 'object' ? sp.name : (salespersons.find(s => String(s._id || s.id) === String(spId))?.name || 'Salesperson');
                    return (
                      <span key={spId} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-800">
                        <span>{spName}</span>
                        <button
                          type="button"
                          onClick={() => handleUnassignPermanent(beat, spId)}
                          className="text-rose-500 hover:text-rose-700 cursor-pointer"
                          title="Unassign"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Beat Modal */}
      {showAddBeatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-black text-slate-900">Add New Beat</h3>
              <button
                type="button"
                onClick={() => setShowAddBeatModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBeat} className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Beat Name *</label>
                  <input
                    type="text"
                    required
                    value={newBeatName}
                    onChange={(e) => setNewBeatName(e.target.value)}
                    placeholder="e.g. Tambaram Beat"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Beat Code</label>
                  <input
                    type="text"
                    value={newBeatCode}
                    onChange={(e) => setNewBeatCode(e.target.value)}
                    placeholder="Auto if blank"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 uppercase focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Territory / Area</label>
                <input
                  type="text"
                  value={newBeatTerritory}
                  onChange={(e) => setNewBeatTerritory(e.target.value)}
                  placeholder="e.g. South Chennai"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Assign Salespersons (Optional)</label>
                <div className="flex flex-wrap gap-2">
                  {salespersons.map(sp => {
                    const id = sp._id || sp.id;
                    const checked = newBeatSalespersons.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setNewBeatSalespersons(prev => checked ? prev.filter(x => x !== id) : [...prev, id])}
                        className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-all ${
                          checked ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {sp.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 uppercase">Select Stores ({newBeatStoreIds.length})</label>
                </div>
                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={storeSearch}
                    onChange={(e) => setStoreSearch(e.target.value)}
                    placeholder="Search stores by name, city, pincode..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 border border-slate-200 rounded-xl p-2 bg-slate-50/50">
                  {filteredStores.map(st => {
                    const checked = newBeatStoreIds.includes(st._id);
                    return (
                      <label key={st._id} className={`flex items-center justify-between gap-2 p-2 rounded-lg border cursor-pointer ${checked ? 'bg-amber-50 border-amber-400' : 'bg-white border-slate-200'}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setNewBeatStoreIds(prev => checked ? prev.filter(id => id !== st._id) : [...prev, st._id])}
                          />
                          <span className="font-bold text-slate-900 truncate">{st.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-500 shrink-0">{st.city || st.pincode || ''}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddBeatModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingBeat}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer disabled:opacity-50"
                >
                  {creatingBeat ? 'Creating...' : 'Create Beat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
