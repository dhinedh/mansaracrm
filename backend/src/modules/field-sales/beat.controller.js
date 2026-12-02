const mongoose = require('mongoose');
const prisma = require('../../config/database');

// ─── GEO & ROUTE HELPERS ─────────────────────────────────────────────────────

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  if (
    lat1 == null || lng1 == null || lat2 == null || lng2 == null ||
    Number.isNaN(Number(lat1)) || Number.isNaN(Number(lng1)) ||
    Number.isNaN(Number(lat2)) || Number.isNaN(Number(lng2))
  ) {
    return 0;
  }
  const R = 6371;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

function pointInPolygon(lat, lng, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = Number(polygon[i][0]);
    const yi = Number(polygon[i][1]);
    const xj = Number(polygon[j][0]);
    const yj = Number(polygon[j][1]);
    const intersect =
      yi > lng !== yj > lng &&
      lat < ((xj - xi) * (lng - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function computeRouteMetrics(orderedStores) {
  let totalDist = 0;
  let totalEtaMin = 0;
  const plannedRoute = orderedStores.map((st, idx) => {
    let dist = 0;
    if (idx > 0) {
      const prev = orderedStores[idx - 1];
      dist = haversineKm(prev.latitude, prev.longitude, st.latitude, st.longitude);
    }
    const travelMin = dist > 0 ? Math.max(3, Math.round(dist * 2.8)) : 0;
    const stopServiceMin = 15;
    totalDist += dist;
    totalEtaMin += travelMin + stopServiceMin;
    return {
      storeId: st._id,
      sequence: idx + 1,
      distanceFromPrevKm: dist,
      etaMin: travelMin
    };
  });

  return {
    plannedRoute,
    estimatedDistanceKm: Math.round(totalDist * 100) / 100,
    estimatedDurationMin: totalEtaMin
  };
}

const PIN_COORDS_FALLBACK = {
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

function getEffectiveCoords(store) {
  if (!store) return [13.0695, 80.1304];
  const lat = Number(store.latitude);
  const lng = Number(store.longitude);
  if (
    store.latitude != null && store.longitude != null &&
    !Number.isNaN(lat) && !Number.isNaN(lng) &&
    Math.abs(lat) > 1 && Math.abs(lng) > 1
  ) {
    return [lat, lng];
  }
  return PIN_COORDS_FALLBACK[String(store.pincode || '').trim()] || [13.0695, 80.1304];
}

function twoOptUncross(ordered) {
  if (!ordered || ordered.length <= 3) return ordered;
  const route = [...ordered];
  let improved = true;
  let guard = 0;
  while (improved && guard < 50) {
    improved = false;
    guard++;
    for (let i = 0; i < route.length - 2; i++) {
      for (let j = i + 2; j < route.length - 1; j++) {
        const [aLat, aLng] = getEffectiveCoords(route[i]);
        const [bLat, bLng] = getEffectiveCoords(route[i + 1]);
        const [cLat, cLng] = getEffectiveCoords(route[j]);
        const [dLat, dLng] = getEffectiveCoords(route[j + 1]);
        const cur = haversineKm(aLat, aLng, bLat, bLng) + haversineKm(cLat, cLng, dLat, dLng);
        const swapped = haversineKm(aLat, aLng, cLat, cLng) + haversineKm(bLat, bLng, dLat, dLng);
        if (swapped + 0.001 < cur) {
          const rev = route.slice(i + 1, j + 1).reverse();
          route.splice(i + 1, j - i, ...rev);
          improved = true;
        }
      }
    }
  }
  return route;
}

function nearestNeighborOptimize(stores, startLat, startLng) {
  if (!stores || stores.length <= 1) return stores || [];
  const remaining = [...stores];
  const ordered = [];

  let curLat;
  let curLng;

  if (startLat != null && startLng != null) {
    curLat = Number(startLat);
    curLng = Number(startLng);
  } else {
    const first = remaining.shift();
    ordered.push(first);
    [curLat, curLng] = getEffectiveCoords(first);
  }

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const [sLat, sLng] = getEffectiveCoords(remaining[i]);
      const d = haversineKm(curLat, curLng, sLat, sLng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const chosen = remaining.splice(bestIdx, 1)[0];
    ordered.push(chosen);
    [curLat, curLng] = getEffectiveCoords(chosen);
  }
  return twoOptUncross(ordered);
}

function todayStr() {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(Date.now() + istOffsetMs).toISOString().split('T')[0];
}

function todayWeekday() {
  return new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' }); // Mon, Tue...
}

function tomorrowStr() {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(Date.now() + istOffsetMs + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
}

function tomorrowWeekday() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' });
}

// ─── 1. BEAT MANAGEMENT (ADMIN) ──────────────────────────────────────────────

exports.createBeat = async (req, res, next) => {
  try {
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');
    const {
      name,
      code,
      territory,
      assignedSalespersons = [],
      workingDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      boundary = {},
      storeIds = [],
      status = 'ACTIVE'
    } = req.body;

    if (!name || !code) {
      return res.status(400).json({ success: false, message: 'Beat name and code are required' });
    }

    const existing = await BeatModel.findOne({ code: String(code).trim().toUpperCase() });
    if (existing) {
      return res.status(409).json({ success: false, message: `Beat code ${code} already exists` });
    }

    const stores = storeIds.length > 0
      ? await StoreModel.find({ _id: { $in: storeIds } }).select('name latitude longitude')
      : [];

    const metrics = computeRouteMetrics(stores);

    const beat = await BeatModel.create({
      name: name.trim(),
      code: String(code).trim().toUpperCase(),
      territory: territory || '',
      assignedSalespersons,
      workingDays,
      boundary: {
        centerLat: boundary.centerLat ?? null,
        centerLng: boundary.centerLng ?? null,
        radiusKm: boundary.radiusKm ?? 5,
        polygon: Array.isArray(boundary.polygon) ? boundary.polygon : []
      },
      stores: stores.map(s => s._id),
      plannedRoute: metrics.plannedRoute,
      estimatedDistanceKm: metrics.estimatedDistanceKm,
      estimatedDurationMin: metrics.estimatedDurationMin,
      status,
      createdBy: req.user?.id
    });

    if (stores.length > 0) {
      const sIds = stores.map(s => s._id);
      await BeatModel.updateMany({ _id: { $ne: beat._id } }, { $pull: { stores: { $in: sIds }, plannedRoute: { storeId: { $in: sIds } } } });
      await StoreModel.updateMany({ _id: { $in: sIds } }, { primaryBeatId: beat._id });
    }

    res.status(201).json({ success: true, message: 'Beat created successfully', data: beat });
  } catch (error) {
    next(error);
  }
};

exports.listBeats = async (req, res, next) => {
  try {
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');

    const [beats, unassignedStores, allStores] = await Promise.all([
      BeatModel.find({})
        .populate('assignedSalespersons', 'name email phone')
        .populate('stores', 'name address city phone latitude longitude visitFrequency storePriority locationStatus')
        .sort({ createdAt: -1 }),
      StoreModel.find({ $or: [{ primaryBeatId: null }, { primaryBeatId: { $exists: false } }], isActive: { $ne: false } })
        .select('name address city phone latitude longitude locationStatus'),
      StoreModel.find({ isActive: { $ne: false } })
        .select('name address city phone latitude longitude primaryBeatId visitFrequency storePriority locationStatus')
    ]);

    res.json({
      success: true,
      data: {
        beats,
        unassignedStores,
        allStores
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateBeat = async (req, res, next) => {
  try {
    const { id } = req.params;
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');
    const { name, code, territory, assignedSalespersons, workingDays, boundary, status, storeIds } = req.body;

    const updateData = {};
    if (name !== undefined) updateData.name = name.trim();
    if (code !== undefined) updateData.code = String(code).trim().toUpperCase();
    if (territory !== undefined) updateData.territory = territory;
    if (assignedSalespersons !== undefined) updateData.assignedSalespersons = assignedSalespersons;
    if (workingDays !== undefined) updateData.workingDays = workingDays;
    if (boundary !== undefined) updateData.boundary = boundary;
    if (status !== undefined) updateData.status = status;

    if (Array.isArray(storeIds)) {
      const stores = storeIds.length > 0
        ? await StoreModel.find({ _id: { $in: storeIds } }).select('name latitude longitude')
        : [];
      const existingBeat = await BeatModel.findById(id);
      const orderMap = new Map((existingBeat?.plannedRoute || []).map(r => [String(r.storeId), r.sequence]));
      stores.sort((a, b) => (orderMap.get(String(a._id)) || 9999) - (orderMap.get(String(b._id)) || 9999));

      const metrics = computeRouteMetrics(stores);
      updateData.stores = stores.map(s => s._id);
      updateData.plannedRoute = metrics.plannedRoute;
      updateData.estimatedDistanceKm = metrics.estimatedDistanceKm;
      updateData.estimatedDurationMin = metrics.estimatedDurationMin;

      await StoreModel.updateMany({ primaryBeatId: id, _id: { $nin: updateData.stores } }, { primaryBeatId: null });
      if (updateData.stores.length > 0) {
        await BeatModel.updateMany({ _id: { $ne: id } }, { $pull: { stores: { $in: updateData.stores }, plannedRoute: { storeId: { $in: updateData.stores } } } });
        await StoreModel.updateMany({ _id: { $in: updateData.stores } }, { primaryBeatId: id });
      }
    }

    const updated = await BeatModel.findByIdAndUpdate(id, updateData, { new: true })
      .populate('assignedSalespersons', 'name email phone')
      .populate('stores', 'name address city phone latitude longitude');

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Beat not found' });
    }
    res.json({ success: true, message: 'Beat updated successfully', data: updated });
  } catch (error) {
    next(error);
  }
};

exports.deleteBeat = async (req, res, next) => {
  try {
    const { id } = req.params;
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');

    const beat = await BeatModel.findByIdAndDelete(id);
    if (!beat) {
      return res.status(404).json({ success: false, message: 'Beat not found' });
    }
    await StoreModel.updateMany({ primaryBeatId: beat._id }, { primaryBeatId: null });
    res.json({ success: true, message: 'Beat deleted successfully' });
  } catch (error) {
    next(error);
  }
};

exports.addStoresToBeat = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { storeIds = [] } = req.body;
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');

    const beat = await BeatModel.findById(id);
    if (!beat) {
      return res.status(404).json({ success: false, message: 'Beat not found' });
    }

    // Enforce single primary Beat per store
    await BeatModel.updateMany(
      { _id: { $ne: beat._id } },
      { $pull: { stores: { $in: storeIds }, plannedRoute: { storeId: { $in: storeIds } } } }
    );
    await StoreModel.updateMany({ _id: { $in: storeIds } }, { primaryBeatId: beat._id });

    const existingIds = new Set(beat.stores.map(s => String(s)));
    for (const sid of storeIds) {
      if (!existingIds.has(String(sid))) {
        beat.stores.push(sid);
      }
    }

    const stores = await StoreModel.find({ _id: { $in: beat.stores } }).select('name latitude longitude');
    const orderMap = new Map(beat.plannedRoute.map(r => [String(r.storeId), r.sequence]));
    stores.sort((a, b) => (orderMap.get(String(a._id)) || 9999) - (orderMap.get(String(b._id)) || 9999));

    const metrics = computeRouteMetrics(stores);
    beat.plannedRoute = metrics.plannedRoute;
    beat.estimatedDistanceKm = metrics.estimatedDistanceKm;
    beat.estimatedDurationMin = metrics.estimatedDurationMin;
    await beat.save();

    res.json({ success: true, message: 'Stores assigned to beat', data: beat });
  } catch (error) {
    next(error);
  }
};

exports.removeStoreFromBeat = async (req, res, next) => {
  try {
    const { id, storeId } = req.params;
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');

    const beat = await BeatModel.findById(id);
    if (!beat) return res.status(404).json({ success: false, message: 'Beat not found' });

    beat.stores = beat.stores.filter(s => String(s) !== String(storeId));
    beat.plannedRoute = beat.plannedRoute.filter(r => String(r.storeId) !== String(storeId));

    const stores = await StoreModel.find({ _id: { $in: beat.stores } }).select('name latitude longitude');
    const orderMap = new Map(beat.plannedRoute.map(r => [String(r.storeId), r.sequence]));
    stores.sort((a, b) => (orderMap.get(String(a._id)) || 9999) - (orderMap.get(String(b._id)) || 9999));

    const metrics = computeRouteMetrics(stores);
    beat.plannedRoute = metrics.plannedRoute;
    beat.estimatedDistanceKm = metrics.estimatedDistanceKm;
    beat.estimatedDurationMin = metrics.estimatedDurationMin;
    await beat.save();

    await StoreModel.findByIdAndUpdate(storeId, { primaryBeatId: null });
    res.json({ success: true, message: 'Store removed from beat', data: beat });
  } catch (error) {
    next(error);
  }
};

async function assignBeatByLocationAndNearestShop(store, latOverride, lngOverride) {
  const BeatModel = mongoose.model('Beat');
  const StoreModel = mongoose.model('Store');

  let lat = latOverride != null ? Number(latOverride) : store?.latitude;
  let lng = lngOverride != null ? Number(lngOverride) : store?.longitude;
  const hasGps = lat != null && lng != null && !Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) > 1 && Math.abs(lng) > 1;

  if (!hasGps) {
    const pinKey = String(store?.pincode || '').trim();
    const fallback = PIN_COORDS_FALLBACK[pinKey];
    if (fallback) {
      [lat, lng] = fallback;
    } else {
      return { assigned: false, reason: 'NO_GPS', message: 'Location unavailable — placed in Unassigned queue' };
    }
  }

  const activeBeats = await BeatModel.find({ status: 'ACTIVE' })
    .populate('stores', 'name pincode latitude longitude');
  let matchedBeat = null;
  let matchedBy = null;

  // 1. Polygon Geofencing Match
  const polygonMatches = activeBeats.filter(b => pointInPolygon(lat, lng, b.boundary?.polygon));
  if (polygonMatches.length >= 1) {
    matchedBeat = polygonMatches[0];
    matchedBy = 'POLYGON';
  }

  // 2. Radius Fallback Match
  if (!matchedBeat) {
    let bestDist = Infinity;
    for (const b of activeBeats) {
      if (b.boundary?.centerLat != null && b.boundary?.centerLng != null) {
        const d = haversineKm(lat, lng, b.boundary.centerLat, b.boundary.centerLng);
        const rad = b.boundary.radiusKm || 5;
        if (d <= rad && d < bestDist) {
          bestDist = d;
          matchedBeat = b;
          matchedBy = 'RADIUS';
        }
      }
    }
  }

  // 3. Nearest Existing Shop Check (within 10 km or matching pincode)
  if (!matchedBeat) {
    let bestShopDist = Infinity;
    const storePin = String(store?.pincode || '').trim();
    for (const b of activeBeats) {
      for (const s of (b.stores || [])) {
        if (store && String(s._id) === String(store._id)) continue;
        const samePin = storePin && String(s.pincode || '').trim() === storePin;
        const [sLat, sLng] = getEffectiveCoords(s);
        const d = haversineKm(lat, lng, sLat, sLng);
        if ((d <= 10 || samePin) && d < bestShopDist) {
          bestShopDist = d;
          matchedBeat = b;
          matchedBy = samePin && d > 10 ? 'PINCODE' : 'NEAREST_SHOP';
        }
      }
    }
  }

  if (!matchedBeat) {
    return {
      assigned: false,
      reason: 'OUTSIDE_BEATS',
      message: 'Store is outside all Beat boundaries and nearby shops — placed in Unassigned queue'
    };
  }

  if (store) {
    await BeatModel.updateMany(
      { _id: { $ne: matchedBeat._id } },
      { $pull: { stores: store._id, plannedRoute: { storeId: store._id } } }
    );
    const existingStoreIds = (matchedBeat.stores || []).map(s => (typeof s === 'object' ? s._id : s));
    if (!existingStoreIds.some(id => String(id) === String(store._id))) {
      existingStoreIds.push(store._id);
    }
    matchedBeat.stores = existingStoreIds;
    store.primaryBeatId = matchedBeat._id;
    await store.save();

    const fullStores = await StoreModel.find({ _id: { $in: existingStoreIds } }).select('name pincode latitude longitude');
    const ordered = nearestNeighborOptimize(fullStores);
    const metrics = computeRouteMetrics(ordered);
    matchedBeat.plannedRoute = metrics.plannedRoute;
    matchedBeat.estimatedDistanceKm = metrics.estimatedDistanceKm;
    matchedBeat.estimatedDurationMin = metrics.estimatedDurationMin;
    await matchedBeat.save();
  }

  return {
    assigned: true,
    matchedBy,
    beat: {
      _id: matchedBeat._id,
      name: matchedBeat.name,
      code: matchedBeat.code,
      storeCount: matchedBeat.stores.length
    }
  };
}

exports.assignBeatByLocationAndNearestShop = assignBeatByLocationAndNearestShop;

exports.autoAssignBeatForStore = async (req, res, next) => {
  try {
    const { storeId, latitude, longitude } = req.body;
    const StoreModel = mongoose.model('Store');
    const store = storeId ? await StoreModel.findById(storeId) : null;
    const result = await assignBeatByLocationAndNearestShop(store, latitude, longitude);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

// ─── 2. ROUTE MANAGEMENT & OPTIMIZATION ──────────────────────────────────────

exports.getBeatRoute = async (req, res, next) => {
  try {
    const { id } = req.params;
    const BeatModel = mongoose.model('Beat');
    const beat = await BeatModel.findById(id)
      .populate('stores', 'name address city phone latitude longitude visitFrequency storePriority')
      .populate('assignedSalespersons', 'name phone');

    if (!beat) return res.status(404).json({ success: false, message: 'Beat not found' });

    const storeMap = new Map(beat.stores.map(s => [String(s._id), s]));
    const stops = (beat.plannedRoute || [])
      .map(r => ({
        sequence: r.sequence,
        distanceFromPrevKm: r.distanceFromPrevKm,
        etaMin: r.etaMin,
        store: storeMap.get(String(r.storeId)) || null
      }))
      .filter(s => s.store);

    // Append any stores in beat.stores not yet in plannedRoute
    const plannedIds = new Set(stops.map(s => String(s.store._id)));
    for (const st of beat.stores) {
      if (!plannedIds.has(String(st._id))) {
        stops.push({ sequence: stops.length + 1, distanceFromPrevKm: 0, etaMin: 0, store: st });
      }
    }

    res.json({
      success: true,
      data: {
        beat: {
          _id: beat._id,
          name: beat.name,
          code: beat.code,
          territory: beat.territory,
          estimatedDistanceKm: beat.estimatedDistanceKm,
          estimatedDurationMin: beat.estimatedDurationMin,
          boundary: beat.boundary
        },
        stops
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.saveBeatRoute = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { orderedStoreIds = [] } = req.body;
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');

    const beat = await BeatModel.findById(id);
    if (!beat) return res.status(404).json({ success: false, message: 'Beat not found' });

    const stores = await StoreModel.find({ _id: { $in: orderedStoreIds } }).select('name latitude longitude');
    const storeMap = new Map(stores.map(s => [String(s._id), s]));
    const orderedStores = orderedStoreIds.map(sid => storeMap.get(String(sid))).filter(Boolean);

    const metrics = computeRouteMetrics(orderedStores);
    beat.plannedRoute = metrics.plannedRoute;
    beat.estimatedDistanceKm = metrics.estimatedDistanceKm;
    beat.estimatedDurationMin = metrics.estimatedDurationMin;
    await beat.save();

    res.json({ success: true, message: 'Planned route saved', data: beat });
  } catch (error) {
    next(error);
  }
};

exports.optimizeBeatRoute = async (req, res, next) => {
  try {
    const { beatId, firstStoreId, startLat, startLng, save = true } = req.body;
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');

    const beat = await BeatModel.findById(beatId);
    if (!beat) return res.status(404).json({ success: false, message: 'Beat not found' });

    const stores = await StoreModel.find({ _id: { $in: beat.stores } }).select('name address city phone latitude longitude storePriority');
    let ordered;
    if (firstStoreId) {
      const firstStore = stores.find(s => String(s._id) === String(firstStoreId));
      if (firstStore) {
        const remaining = stores.filter(s => String(s._id) !== String(firstStoreId));
        const restOptimized = nearestNeighborOptimize(remaining, firstStore.latitude, firstStore.longitude);
        ordered = [firstStore, ...restOptimized];
      } else {
        ordered = nearestNeighborOptimize(stores, startLat, startLng);
      }
    } else {
      ordered = nearestNeighborOptimize(stores, startLat, startLng);
    }
    const metrics = computeRouteMetrics(ordered);

    if (save) {
      beat.plannedRoute = metrics.plannedRoute;
      beat.estimatedDistanceKm = metrics.estimatedDistanceKm;
      beat.estimatedDurationMin = metrics.estimatedDurationMin;
      await beat.save();
    }

    res.json({
      success: true,
      message: 'Route optimized',
      data: {
        orderedStoreIds: ordered.map(s => s._id),
        plannedRoute: metrics.plannedRoute,
        estimatedDistanceKm: metrics.estimatedDistanceKm,
        estimatedDurationMin: metrics.estimatedDurationMin
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.listBeatAssignments = async (req, res, next) => {
  try {
    const BeatAssignmentModel = mongoose.model('BeatAssignment');
    const date = req.query.date;
    const filter = { assignedByAdmin: true };
    if (date) filter.date = date;

    const assignments = await BeatAssignmentModel.find(filter)
      .populate('beatId', 'name code territory stores estimatedDistanceKm estimatedDurationMin')
      .populate('salespersonId', 'name email phone')
      .sort({ date: -1, createdAt: -1 });

    res.json({ success: true, data: assignments });
  } catch (error) {
    next(error);
  }
};

exports.deleteBeatAssignment = async (req, res, next) => {
  try {
    const BeatAssignmentModel = mongoose.model('BeatAssignment');
    const deleted = await BeatAssignmentModel.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Beat assignment not found' });
    }
    res.json({ success: true, message: 'Beat allocation removed' });
  } catch (error) {
    next(error);
  }
};

// ─── 3. DAILY BEAT ASSIGNMENT & ACTIVE SESSION ───────────────────────────────

exports.assignDailyBeat = async (req, res, next) => {
  try {
    const { beatId, salespersonId, date = todayStr(), overrideReason = '', targetVisitCount } = req.body;
    const BeatAssignmentModel = mongoose.model('BeatAssignment');
    const BeatModel = mongoose.model('Beat');

    const beat = await BeatModel.findById(beatId);
    if (!beat) return res.status(404).json({ success: false, message: 'Beat not found' });

    const parsedTarget = targetVisitCount && Number(targetVisitCount) > 0 ? Number(targetVisitCount) : null;

    const existing = await BeatAssignmentModel.findOne({ salespersonId, date });
    let assignment;
    if (existing) {
      existing.beatId = beatId;
      existing.assignedByAdmin = req.user?.role === 'ADMIN';
      existing.targetVisitCount = parsedTarget;
      existing.overrideReason = overrideReason;
      existing.status = 'ASSIGNED';
      assignment = await existing.save();
    } else {
      assignment = await BeatAssignmentModel.create({
        beatId,
        salespersonId,
        date,
        dayOfWeek: todayWeekday(),
        assignedByAdmin: req.user?.role === 'ADMIN',
        targetVisitCount: parsedTarget,
        overrideReason,
        status: 'ASSIGNED'
      });
    }

    res.json({ success: true, message: 'Daily Beat assigned', data: assignment });
  } catch (error) {
    next(error);
  }
};

const PINCODE_BEAT_GROUP = {
  // Thiruverkadu cluster
  '600077': 'Thiruverkadu',
  // West Chennai (Poonamallee / Maduravoyal / Mangadu / Porur / Mogappair)
  '600050': 'West Chennai (Poonamallee / Porur)',
  '600056': 'West Chennai (Poonamallee / Porur)',
  '600095': 'West Chennai (Poonamallee / Porur)',
  '600122': 'West Chennai (Poonamallee / Porur)',
  '600125': 'West Chennai (Poonamallee / Porur)',
  // North-West Chennai (Ambattur / Anna Nagar / Madhavaram)
  '600037': 'North-West Chennai (Ambattur / Anna Nagar)',
  '600040': 'North-West Chennai (Ambattur / Anna Nagar)',
  '600101': 'North-West Chennai (Ambattur / Anna Nagar)',
  '600110': 'North-West Chennai (Ambattur / Anna Nagar)',
  // Central & North Chennai
  '600001': 'Central & North Chennai',
  '600017': 'Central & North Chennai',
  '600078': 'Central & North Chennai',
  // South Chennai / GST Road
  '603210': 'South Chennai (GST Road)'
};

const OUTSTATION_PINCODES = new Set(['605652', '626123', '625001', '604000', '632506', '678552']);

function toTitleCase(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase());
}

function normalizeBeatKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+beat$/i, '')
    .replace(/\s+/g, ' ');
}

function buildSmartBeatAreas(allStores) {
  const rawMap = new Map();
  for (const st of allStores) {
    const nameLower = String(st.name || '').toLowerCase();
    if (nameLower.includes('test store') || nameLower === 'khkuhb') continue;

    const pin = String(st.pincode || '').trim();
    const cityLower = String(st.city || st.zone || '').trim().toLowerCase();
    if (OUTSTATION_PINCODES.has(pin) || cityLower.includes('villupuram') || cityLower.includes('sivakasi') || cityLower.includes('madurai') || cityLower.includes('kerala')) {
      continue;
    }

    let baseName = PINCODE_BEAT_GROUP[pin];
    if (!baseName) {
      if (cityLower.includes('chennai')) {
        baseName = 'Central & North Chennai';
      } else {
        baseName = toTitleCase(st.zone || st.city || 'General Area') || 'General Area';
      }
    }

    if (!rawMap.has(baseName)) rawMap.set(baseName, []);
    rawMap.get(baseName).push(st);
  }

  const MAX_PER_BEAT = 16;
  const result = [];
  for (const [baseName, list] of rawMap.entries()) {
    if (list.length <= 18) {
      result.push({
        area: baseName,
        storeCount: list.length,
        storeIds: list.map(s => s._id),
        stores: list.map(s => ({ _id: s._id, name: s.name, address: s.address, city: s.city, pincode: s.pincode }))
      });
    } else {
      const numChunks = Math.ceil(list.length / MAX_PER_BEAT);
      const evenSize = Math.ceil(list.length / numChunks);
      for (let i = 0; i < numChunks; i++) {
        const slice = list.slice(i * evenSize, (i + 1) * evenSize);
        if (slice.length === 0) continue;
        const suffix = String.fromCharCode(65 + i);
        result.push({
          area: `${baseName} – Part ${suffix}`,
          storeCount: slice.length,
          storeIds: slice.map(s => s._id),
          stores: slice.map(s => ({ _id: s._id, name: s.name, address: s.address, city: s.city, pincode: s.pincode }))
        });
      }
    }
  }

  return result.sort((a, b) => b.storeCount - a.storeCount);
}

exports.getDailyBeats = async (req, res, next) => {
  try {
    const BeatModel = mongoose.model('Beat');
    const BeatAssignmentModel = mongoose.model('BeatAssignment');
    const BeatSessionModel = mongoose.model('BeatSession');
    const StoreModel = mongoose.model('Store');

    const userId = req.user.id;
    const date = req.query.date || todayStr();
    const weekday = todayWeekday();
    const tmrDate = tomorrowStr();
    const tmrWeekday = tomorrowWeekday();

    const [assignment, tomorrowAssignment, activeSession, allActiveBeats, allStores] = await Promise.all([
      BeatAssignmentModel.findOne({ salespersonId: userId, date }).populate({
        path: 'beatId',
        populate: { path: 'stores', select: 'name address city phone pincode latitude longitude visitFrequency storePriority' }
      }),
      BeatAssignmentModel.findOne({ salespersonId: userId, date: tmrDate, assignedByAdmin: true }).populate({
        path: 'beatId',
        populate: { path: 'stores', select: 'name address city phone pincode latitude longitude visitFrequency storePriority' }
      }),
      BeatSessionModel.findOne({ salespersonId: userId, date, status: 'IN_PROGRESS' }).populate({
        path: 'beatId',
        populate: { path: 'stores', select: 'name address city phone pincode latitude longitude visitFrequency storePriority' }
      }),
      BeatModel.find({ status: 'ACTIVE' })
        .populate('stores', 'name address city phone pincode latitude longitude visitFrequency storePriority')
        .sort({ name: 1 }),
      StoreModel.find({ isActive: { $ne: false } })
        .select('name address city zone pincode phone latitude longitude primaryBeatId')
        .sort({ name: 1 })
    ]);

    // Admin-allocated beats for this salesperson:
    // 1) Today's BeatAssignment ONLY if assignedByAdmin === true, and/or 2) Active Beats with salesperson in assignedSalespersons
    const myBeats = allActiveBeats.filter(b =>
      b.assignedSalespersons.some(id => String(id) === String(userId))
    );
    const isAdminDailyAssigned = Boolean(
      assignment?.beatId &&
      assignment?.assignedByAdmin &&
      (assignment.beatId.stores?.length || 0) > 0
    );
    const allocatedIds = new Set(myBeats.map(b => String(b._id)));
    if (isAdminDailyAssigned) {
      allocatedIds.add(String(assignment.beatId._id));
    }
    const hasAdminAllocated = isAdminDailyAssigned || myBeats.length > 0;
    const allocatedBeats = hasAdminAllocated
      ? allActiveBeats.filter(b => allocatedIds.has(String(b._id)))
      : [];

    const scheduledToday = allocatedBeats.find(b => (b.workingDays || []).includes(weekday)) || allocatedBeats[0] || null;
    const defaultBeat = isAdminDailyAssigned ? assignment.beatId : scheduledToday;

    // Deduplicate beats by normalized name (ignoring trailing "Beat"), preferring defaultBeat & non-empty store counts
    const dedupeBeats = (list) => {
      const map = new Map();
      for (const b of list) {
        const key = normalizeBeatKey(b.name);
        if (!key) continue;
        const existing = map.get(key);
        const isCurrentDefault = defaultBeat && String(b._id) === String(defaultBeat._id);
        const isExistingDefault = existing && defaultBeat && String(existing._id) === String(defaultBeat._id);
        if (!existing) {
          map.set(key, b);
        } else if (isCurrentDefault && !isExistingDefault) {
          map.set(key, b);
        } else if (!isExistingDefault && (b.stores?.length || 0) > (existing.stores?.length || 0)) {
          map.set(key, b);
        }
      }
      return Array.from(map.values());
    };

    const uniqueAvailableBeats = dedupeBeats(hasAdminAllocated ? allocatedBeats : allActiveBeats);

    // Only suggest shop-data areas & all active beats when Admin has NOT allocated any beat
    const existingBeatKeys = new Set(allActiveBeats.map(b => normalizeBeatKey(b.name)));
    const areaMap = new Map();
    if (!hasAdminAllocated) {
      for (const a of buildSmartBeatAreas(allStores)) {
        const key = normalizeBeatKey(a.area);
        if (!key || existingBeatKeys.has(key)) continue;
        const prev = areaMap.get(key);
        if (!prev || (a.storeCount || 0) > (prev.storeCount || 0)) {
          areaMap.set(key, a);
        }
      }
    }
    const storeAreas = Array.from(areaMap.values());

    const isTomorrowAdminAssigned = Boolean(
      tomorrowAssignment?.beatId &&
      tomorrowAssignment?.assignedByAdmin &&
      (tomorrowAssignment.beatId.stores?.length || 0) > 0
    );
    const scheduledTomorrow = allocatedBeats.find(b => (b.workingDays || []).includes(tmrWeekday)) || null;
    const tomorrowBeat = isTomorrowAdminAssigned ? tomorrowAssignment.beatId : scheduledTomorrow;

    res.json({
      success: true,
      data: {
        date,
        weekday,
        defaultBeat,
        isAdminAssigned: hasAdminAllocated,
        tomorrowDate: tmrDate,
        tomorrowWeekday: tmrWeekday,
        tomorrowBeat,
        isTomorrowAdminAssigned,
        activeSession,
        availableBeats: uniqueAvailableBeats,
        storeAreas,
        allStores: hasAdminAllocated ? [] : allStores
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.startBeatSession = async (req, res, next) => {
  try {
    const { beatId, latitude, longitude, overrideReason = '' } = req.body;
    const BeatModel = mongoose.model('Beat');
    const BeatSessionModel = mongoose.model('BeatSession');
    const BeatAssignmentModel = mongoose.model('BeatAssignment');

    const userId = req.user.id;
    const date = todayStr();

    const existingActive = await BeatSessionModel.findOne({ salespersonId: userId, date, status: 'IN_PROGRESS' });
    if (existingActive) {
      if (String(existingActive.beatId) === String(beatId)) {
        return res.json({ success: true, message: 'Beat session already in progress', data: existingActive });
      }
      existingActive.status = 'COMPLETED';
      existingActive.endTime = new Date();
      await existingActive.save();
    }

    let beat = await BeatModel.findById(beatId).populate('stores', 'name address city phone pincode latitude longitude');
    if (!beat) return res.status(404).json({ success: false, message: 'Beat not found' });

    // If a 0-store duplicate Beat was selected, resolve to the populated Beat with the same normalized name
    if ((beat.stores || []).length === 0 && (beat.plannedRoute || []).length === 0) {
      const targetKey = normalizeBeatKey(beat.name);
      const candidates = await BeatModel.find({ status: 'ACTIVE' }).populate('stores', 'name address city phone pincode latitude longitude');
      const populated = candidates.find(c => normalizeBeatKey(c.name) === targetKey && (c.stores || []).length > 0);
      if (populated) beat = populated;
    }

    let plannedStops;
    if (beat.plannedRoute && beat.plannedRoute.length > 0) {
      // Re-optimize remaining stops after Stop #1 if Admin locked Stop #1, or full nearest-shop order
      const storeById = new Map((beat.stores || []).map(s => [String(s._id), s]));
      const routeStores = beat.plannedRoute.map(r => storeById.get(String(r.storeId))).filter(Boolean);
      const first = routeStores[0];
      const rest = routeStores.slice(1);
      const optimizedRest = first ? nearestNeighborOptimize(rest, ...getEffectiveCoords(first)) : [];
      const finalStores = first ? [first, ...optimizedRest] : nearestNeighborOptimize(beat.stores || [], latitude, longitude);
      plannedStops = finalStores.map((s, idx) => ({ storeId: s._id, sequence: idx + 1 }));
    } else {
      const optimized = nearestNeighborOptimize(beat.stores || [], latitude, longitude);
      plannedStops = optimized.map((s, idx) => ({ storeId: s._id, sequence: idx + 1 }));
    }

    // If Admin allocated a specific number of shops to visit today, slice plannedStops accordingly
    const dailyAssignment = await BeatAssignmentModel.findOne({ salespersonId: userId, date });
    if (dailyAssignment?.assignedByAdmin && dailyAssignment.targetVisitCount > 0 && plannedStops.length > dailyAssignment.targetVisitCount) {
      plannedStops = plannedStops.slice(0, dailyAssignment.targetVisitCount);
    }

    const session = await BeatSessionModel.create({
      beatId: beat._id,
      salespersonId: userId,
      date,
      startTime: new Date(),
      startLat: latitude ? Number(latitude) : null,
      startLng: longitude ? Number(longitude) : null,
      status: 'IN_PROGRESS',
      plannedStops,
      actualStops: []
    });

    await BeatAssignmentModel.findOneAndUpdate(
      { salespersonId: userId, date },
      {
        $set: { beatId: beat._id, status: 'STARTED', ...(overrideReason && { overrideReason }) },
        $setOnInsert: { assignedByAdmin: false }
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ success: true, message: 'Beat session started', data: session });
  } catch (error) {
    next(error);
  }
};

exports.getActiveBeatSession = async (req, res, next) => {
  try {
    const BeatSessionModel = mongoose.model('BeatSession');
    const userId = req.user.id;
    const date = req.query.date || todayStr();

    const session = await BeatSessionModel.findOne({ salespersonId: userId, date, status: 'IN_PROGRESS' })
      .populate({
        path: 'beatId',
        populate: { path: 'stores', select: 'name address city phone pincode latitude longitude visitFrequency storePriority' }
      });

    if (!session) {
      return res.json({ success: true, hasActiveSession: false, data: null });
    }

    let beat = session.beatId;

    // Auto-heal if active session points to an empty 0-store duplicate Beat
    if ((beat?.stores || []).length === 0 && (session.plannedStops || []).length === 0 && beat?.name) {
      const BeatModel = mongoose.model('Beat');
      const targetKey = normalizeBeatKey(beat.name);
      const candidates = await BeatModel.find({ status: 'ACTIVE' })
        .populate('stores', 'name address city phone latitude longitude visitFrequency storePriority');
      const populated = candidates.find(c => normalizeBeatKey(c.name) === targetKey && (c.stores || []).length > 0);
      if (populated) {
        beat = populated;
        const healedStops = (populated.plannedRoute && populated.plannedRoute.length > 0)
          ? populated.plannedRoute.map(r => ({ storeId: r.storeId, sequence: r.sequence }))
          : populated.stores.map((s, idx) => ({ storeId: s._id, sequence: idx + 1 }));
        session.beatId = populated._id;
        session.plannedStops = healedStops;
        await session.save();
      }
    }

    const storeMap = new Map((beat?.stores || []).map(s => [String(s._id), s]));
    const visitedIds = new Set(session.actualStops.filter(a => !a.skipped).map(a => String(a.storeId)));
    const skippedIds = new Set(session.actualStops.filter(a => a.skipped).map(a => String(a.storeId)));

    const plannedList = (session.plannedStops || [])
      .map(p => ({
        sequence: p.sequence,
        store: storeMap.get(String(p.storeId)) || null,
        status: visitedIds.has(String(p.storeId)) ? 'COMPLETED' : skippedIds.has(String(p.storeId)) ? 'SKIPPED' : 'PENDING'
      }))
      .filter(p => p.store);

    const totalStores = plannedList.length;
    const completedCount = plannedList.filter(p => p.status === 'COMPLETED').length;
    const pendingList = plannedList.filter(p => p.status === 'PENDING');
    const nextPlannedStop = pendingList[0] || null;
    const progressPct = totalStores > 0 ? Math.round((completedCount / totalStores) * 100) : 0;

    res.json({
      success: true,
      hasActiveSession: true,
      data: {
        session,
        beat,
        totalStores,
        completedCount,
        remainingCount: pendingList.length,
        progressPct,
        nextPlannedStop,
        plannedList
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.recordStopInSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const { storeId, visitId, skipped = false, skipReason = '', deviationReason = '', rescheduleDate = null } = req.body;
    const BeatSessionModel = mongoose.model('BeatSession');
    const StoreModel = mongoose.model('Store');

    const session = await BeatSessionModel.findById(sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Beat session not found' });

    const existingIdx = session.actualStops.findIndex(a => String(a.storeId) === String(storeId));
    const stopEntry = {
      storeId,
      sequence: existingIdx >= 0 ? session.actualStops[existingIdx].sequence : session.actualStops.length + 1,
      visitId: visitId || null,
      visitedAt: new Date(),
      skipped: Boolean(skipped),
      skipReason,
      deviationReason
    };

    if (existingIdx >= 0) {
      session.actualStops[existingIdx] = stopEntry;
    } else {
      session.actualStops.push(stopEntry);
    }

    await session.save();

    if (skipped && rescheduleDate && storeId) {
      try {
        await StoreModel.findByIdAndUpdate(storeId, { revisitDate: new Date(rescheduleDate) });
      } catch (e) {}
    }

    res.json({ success: true, message: 'Stop recorded in beat session', data: session });
  } catch (error) {
    next(error);
  }
};

exports.addStopToSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const { storeId } = req.body;
    const BeatSessionModel = mongoose.model('BeatSession');

    const session = await BeatSessionModel.findById(sessionId);
    if (!session) return res.status(404).json({ success: false, message: 'Beat session not found' });

    if (!session.plannedStops.some(p => String(p.storeId) === String(storeId))) {
      session.plannedStops.push({
        storeId,
        sequence: session.plannedStops.length + 1
      });
      await session.save();
    }
    res.json({ success: true, message: 'Store added to today\'s active route', data: session });
  } catch (error) {
    next(error);
  }
};

exports.switchBeatSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const { beatId, overrideReason = '' } = req.body;
    const BeatSessionModel = mongoose.model('BeatSession');
    const BeatModel = mongoose.model('Beat');
    const BeatAssignmentModel = mongoose.model('BeatAssignment');

    const [session, beat] = await Promise.all([
      BeatSessionModel.findById(sessionId),
      BeatModel.findById(beatId).populate('stores', 'name address city phone latitude longitude')
    ]);
    if (!session) return res.status(404).json({ success: false, message: 'Beat session not found' });
    if (!beat) return res.status(404).json({ success: false, message: 'Target Beat not found' });

    const plannedStops = (beat.plannedRoute && beat.plannedRoute.length > 0)
      ? beat.plannedRoute.map(r => ({ storeId: r.storeId, sequence: r.sequence }))
      : beat.stores.map((s, idx) => ({ storeId: s._id, sequence: idx + 1 }));

    session.beatId = beat._id;
    session.plannedStops = plannedStops;
    await session.save();

    await BeatAssignmentModel.findOneAndUpdate(
      { salespersonId: session.salespersonId, date: session.date },
      { beatId: beat._id, status: 'STARTED', ...(overrideReason && { overrideReason }) },
      { upsert: true, new: true }
    );

    res.json({ success: true, message: `Switched to ${beat.name}`, data: session });
  } catch (error) {
    next(error);
  }
};

exports.completeBeatSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const { latitude, longitude, incompleteReason = '' } = req.body;
    const BeatSessionModel = mongoose.model('BeatSession');
    const BeatAssignmentModel = mongoose.model('BeatAssignment');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');

    const session = await BeatSessionModel.findById(sessionId).populate('beatId');
    if (!session) return res.status(404).json({ success: false, message: 'Beat session not found' });

    session.status = 'COMPLETED';
    session.endTime = new Date();
    if (incompleteReason) session.incompleteReason = String(incompleteReason).trim();
    if (latitude) session.endLat = Number(latitude);
    if (longitude) session.endLng = Number(longitude);
    await session.save();

    await BeatAssignmentModel.findOneAndUpdate(
      { salespersonId: session.salespersonId, date: session.date },
      { status: 'COMPLETED' }
    );

    // Compute real End-of-Day summary from database records
    const dayStart = new Date(session.date + 'T00:00:00.000Z');
    const dayEnd = new Date(session.date + 'T23:59:59.999Z');

    const [{ data: visits }, ordersCount] = await Promise.all([
      prisma.visit.findMany({
        where: { salespersonId: String(session.salespersonId), date: { gte: dayStart, lte: dayEnd } }
      }),
      FieldOrderModel.countDocuments({
        salespersonId: session.salespersonId,
        createdAt: { $gte: dayStart, $lte: dayEnd }
      })
    ]);

    const visitedCount = session.actualStops.filter(a => !a.skipped).length;
    const totalAssigned = session.plannedStops.length;
    const notVisitedCount = Math.max(0, totalAssigned - visitedCount);
    const stockAuditsCount = (visits || []).filter(v => (v.purpose || '').includes('Stock Audit')).length;
    const paymentCollectionsCount = (visits || []).filter(v => (v.paymentsCollected || 0) > 0 || (v.purpose || '').includes('Payment')).length;
    const followUpsCount = (visits || []).filter(v => v.revisitDate != null).length;

    res.json({
      success: true,
      message: 'Beat completed',
      data: {
        session,
        summary: {
          beatName: session.beatId?.name || 'Active Beat',
          totalAssigned,
          visited: visitedCount,
          notVisited: notVisitedCount,
          actualDistanceKm: session.totalDistanceKm || session.beatId?.estimatedDistanceKm || 0,
          ordersTaken: ordersCount,
          stockAudits: stockAuditsCount,
          paymentCollections: paymentCollectionsCount,
          incompleteReason: session.incompleteReason || '',
          followUpsCreated: followUpsCount
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

// ─── 4. NEARBY STORES & POST-CHECKOUT RECOMMENDATIONS ────────────────────────

exports.getNearbyStores = async (req, res, next) => {
  try {
    const { lat, lng, beatId, excludeStoreId } = req.query;
    const BeatModel = mongoose.model('Beat');
    const BeatSessionModel = mongoose.model('BeatSession');
    const StoreModel = mongoose.model('Store');

    const userId = req.user.id;
    const date = todayStr();

    const activeSession = await BeatSessionModel.findOne({ salespersonId: userId, date, status: 'IN_PROGRESS' });
    const targetBeatId = beatId || activeSession?.beatId;

    let candidateStores = [];
    let plannedOrderMap = new Map();
    let visitedSet = new Set();

    if (activeSession) {
      activeSession.actualStops.filter(a => !a.skipped).forEach(a => visitedSet.add(String(a.storeId)));
      activeSession.plannedStops.forEach(p => plannedOrderMap.set(String(p.storeId), p.sequence));
    }

    if (targetBeatId) {
      const beat = await BeatModel.findById(targetBeatId).populate('stores', 'name address city phone latitude longitude storePriority');
      if (beat) {
        candidateStores = beat.stores || [];
        if (plannedOrderMap.size === 0) {
          (beat.plannedRoute || []).forEach(r => plannedOrderMap.set(String(r.storeId), r.sequence));
        }
      }
    } else {
      candidateStores = await StoreModel.find({ isActive: { $ne: false } })
        .select('name address city phone latitude longitude storePriority')
        .limit(50);
    }

    const curLat = lat != null ? Number(lat) : null;
    const curLng = lng != null ? Number(lng) : null;

    const pendingStores = candidateStores
      .filter(s => String(s._id) !== String(excludeStoreId) && !visitedSet.has(String(s._id)))
      .map(s => {
        const distKm = (curLat != null && curLng != null && s.latitude != null && s.longitude != null)
          ? haversineKm(curLat, curLng, s.latitude, s.longitude)
          : null;
        const etaMin = distKm != null ? Math.max(3, Math.round(distKm * 2.8)) : null;
        return {
          _id: s._id,
          name: s.name,
          address: s.address,
          city: s.city,
          phone: s.phone,
          latitude: s.latitude,
          longitude: s.longitude,
          plannedSequence: plannedOrderMap.get(String(s._id)) || null,
          distanceKm: distKm,
          etaMin,
          status: 'PENDING'
        };
      });

    // A. Next Planned Store (lowest plannedSequence among pending)
    const byPlan = [...pendingStores].sort((a, b) => (a.plannedSequence || 9999) - (b.plannedSequence || 9999));
    const nextPlannedStore = byPlan[0] || null;

    // B. Nearby Pending Stores (sorted by GPS distance)
    const nearbyPendingStores = [...pendingStores]
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))
      .slice(0, 6);

    res.json({
      success: true,
      data: {
        nextPlannedStore,
        nearbyPendingStores,
        totalPending: pendingStores.length
      }
    });
  } catch (error) {
    next(error);
  }
};

// ─── 5. ADMIN BEAT PERFORMANCE & LIVE MONITORING ─────────────────────────────

exports.getBeatReports = async (req, res, next) => {
  try {
    const BeatModel = mongoose.model('Beat');
    const BeatSessionModel = mongoose.model('BeatSession');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const date = req.query.date || todayStr();

    const dayStart = new Date(date + 'T00:00:00.000Z');
    const dayEnd = new Date(date + 'T23:59:59.999Z');

    const [beats, sessions, dayOrders, visitsRes] = await Promise.all([
      BeatModel.find({ status: 'ACTIVE' }).populate('assignedSalespersons', 'name phone'),
      BeatSessionModel.find({ date }).populate('beatId', 'name code estimatedDistanceKm').populate('salespersonId', 'name phone'),
      FieldOrderModel.find({ createdAt: { $gte: dayStart, $lte: dayEnd } }).select('salespersonId totalAmount').lean(),
      prisma.visit.findMany({ where: { date: { gte: dayStart, lte: dayEnd } } })
    ]);

    const dayVisits = visitsRes?.data || [];
    const totalActiveBeats = beats.length;
    const totalAssignedStores = beats.reduce((sum, b) => sum + (b.stores?.length || 0), 0);
    const totalVisitedToday = sessions.reduce((sum, s) => sum + s.actualStops.filter(a => !a.skipped).length, 0);
    const missedVisitsCount = sessions.reduce((sum, s) => sum + s.actualStops.filter(a => a.skipped).length, 0);
    const totalPlannedInSessions = sessions.reduce((sum, s) => sum + (s.plannedStops?.length || 0), 0);
    const pendingVisits = Math.max(0, totalPlannedInSessions - totalVisitedToday - missedVisitsCount);
    const totalOrderValue = dayOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const totalPaymentsCollected = dayVisits.reduce((sum, v) => sum + (Number(v.paymentsCollected) || 0), 0);

    res.json({
      success: true,
      data: {
        date,
        metrics: {
          totalActiveBeats,
          totalAssignedStores,
          totalVisitedToday,
          pendingVisits,
          missedVisitsCount,
          totalOrderValue: Math.round(totalOrderValue),
          totalPaymentsCollected: Math.round(totalPaymentsCollected)
        },
        sessions
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateStoreBeatConfig = async (req, res, next) => {
  try {
    const { storeId } = req.params;
    const { visitFrequency, storePriority } = req.body;
    const StoreModel = mongoose.model('Store');

    const update = {};
    if (visitFrequency) update.visitFrequency = visitFrequency;
    if (storePriority) update.storePriority = storePriority;

    const updated = await StoreModel.findByIdAndUpdate(storeId, update, { new: true })
      .select('name visitFrequency storePriority');
    if (!updated) return res.status(404).json({ success: false, message: 'Store not found' });

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

exports.autoGenerateBeatsFromStores = async (req, res, next) => {
  try {
    const BeatModel = mongoose.model('Beat');
    const StoreModel = mongoose.model('Store');
    const allStores = await StoreModel.find({ isActive: { $ne: false } })
      .select('name address city zone pincode latitude longitude')
      .sort({ name: 1 })
      .lean();

    const groups = buildSmartBeatAreas(allStores);
    const daySchedules = [
      ['Mon', 'Thu'],
      ['Tue', 'Fri'],
      ['Wed'],
      ['Thu'],
      ['Fri'],
      ['Sat']
    ];

    const createdOrUpdated = [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const code = `BT-${String(i + 1).padStart(3, '0')}`;
      const storeDocs = allStores.filter(s => g.storeIds.some(id => String(id) === String(s._id)));
      const metrics = computeRouteMetrics(storeDocs);

      let beat = await BeatModel.findOne({ $or: [{ code }, { name: g.area }] });
      if (beat) {
        beat.name = g.area;
        beat.territory = g.area;
        beat.stores = g.storeIds;
        beat.plannedRoute = metrics.plannedRoute;
        beat.estimatedDistanceKm = metrics.estimatedDistanceKm;
        beat.estimatedDurationMin = metrics.estimatedDurationMin;
        beat.workingDays = daySchedules[i % daySchedules.length];
        await beat.save();
      } else {
        beat = await BeatModel.create({
          name: g.area,
          code,
          territory: g.area,
          workingDays: daySchedules[i % daySchedules.length],
          stores: g.storeIds,
          plannedRoute: metrics.plannedRoute,
          estimatedDistanceKm: metrics.estimatedDistanceKm,
          estimatedDurationMin: metrics.estimatedDurationMin,
          status: 'ACTIVE',
          createdBy: req.user?.id
        });
      }

      await StoreModel.updateMany({ _id: { $in: g.storeIds } }, { primaryBeatId: beat._id });
      createdOrUpdated.push({ code: beat.code, name: beat.name, stores: g.storeCount });
    }

    res.json({
      success: true,
      message: `Generated ${createdOrUpdated.length} Beats from ${allStores.length} stores`,
      data: createdOrUpdated
    });
  } catch (error) {
    next(error);
  }
};
