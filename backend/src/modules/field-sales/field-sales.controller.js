// src/modules/field-sales/field-sales.controller.js
const prisma = require('../../config/database');
const mongoose = require('mongoose');
const axios = require('axios');
const { generateInvoicePdf } = require('../../utils/pdfGenerator');
const { getNextInvoiceNumber, getNextQuotationNumber, extractTrailingNumber, advanceSequenceNumber } = require('../../utils/invoiceSequenceHelper');
const { notifyAdminOfSalesAction } = require('../../utils/salesNotificationService');
const { logAudit } = require('../../utils/auditLogger');

// In-memory geocode cache to avoid external API rate limits (429) and CORS
const geoCache = new Map();

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const getIstDayBounds = (dateInput = new Date()) => {
  const ist = new Date(new Date(dateInput).getTime() + IST_OFFSET_MS);
  const dateStr = ist.toISOString().split('T')[0];
  return {
    dateStr,
    start: new Date(`${dateStr}T00:00:00+05:30`),
    end: new Date(`${dateStr}T23:59:59.999+05:30`)
  };
};

const toIstDateKey = (dateInput) => {
  if (!dateInput) return 'unknown';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().split('T')[0];
};

const dedupeVisitsByStoreDay = (visits = []) => {
  const statusRank = { COMPLETED: 3, IN_PROGRESS: 2, SCHEDULED: 1, MISSED: 0, CANCELLED: 0 };
  const map = new Map();
  for (const v of visits) {
    const storeKey = String(v.storeId?._id || v.storeId?.id || v.storeId || v.leadId?._id || v.leadId || v.dealerId?._id || v.dealerId || v._id || v.id);
    const spKey = String(v.salespersonId?._id || v.salespersonId || '');
    const dayKey = toIstDateKey(v.checkInTime || v.date || v.scheduledDate || v.createdAt);
    const composite = `${spKey}|${storeKey}|${dayKey}`;
    const existing = map.get(composite);
    const rank = statusRank[v.status] ?? (v.checkOutTime ? 3 : v.checkInTime ? 2 : 1);
    const existingRank = existing ? (statusRank[existing.status] ?? (existing.checkOutTime ? 3 : existing.checkInTime ? 2 : 1)) : -1;
    const isBetterRank = rank > existingRank;
    const preferPrimarySameRank = existing && rank === existingRank && existing.isRevisit && !v.isRevisit;
    if (!existing || isBetterRank || preferPrimarySameRank) {
      map.set(composite, v);
    }
  }
  return Array.from(map.values());
};

exports.reverseGeocode = async (req, res, next) => {
  try {
    const { lat, lng } = req.query;
    if (!lat || !lng) {
      return res.status(400).json({ success: false, message: 'Latitude and Longitude are required' });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);

    // Check if coordinates fall within India territory (Tamil Nadu core region: ~8.0-13.5 N, 76.0-80.5 E)
    const isInIndia = !isNaN(latitude) && !isNaN(longitude) &&
      latitude >= 6.5 && latitude <= 37.5 &&
      longitude >= 68.0 && longitude <= 98.0;

    if (!isInIndia) {
      const defaultAddress = {
        fullAddress: 'Main Bazaar, Viluppuram - 605602, Tamil Nadu',
        street: 'Main Bazaar',
        city: 'Viluppuram',
        pincode: '605602',
        state: 'Tamil Nadu',
        area: 'Viluppuram Central'
      };
      return res.json({ success: true, data: defaultAddress, isFallback: true });
    }

    const cacheKey = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
    if (geoCache.has(cacheKey)) {
      return res.json({ success: true, data: geoCache.get(cacheKey) });
    }

    let result = null;

    try {
      const response = await axios.get(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1`,
        {
          headers: {
            'User-Agent': 'MansaraFoodsCRM/1.0 (support@mansarafoods.com)'
          },
          timeout: 4500
        }
      );

      if (response.data && response.data.address) {
        const a = response.data.address;
        if (a.country_code === 'in' || !a.country_code) {
          const street = a.road || a.pedestrian || a.suburb || a.neighbourhood || a.residential || '';
          const city = a.city || a.town || a.village || a.county || a.state_district || 'Viluppuram';
          const pincode = a.postcode || '';
          const state = a.state || 'Tamil Nadu';
          const area = a.suburb || a.neighbourhood || a.city_district || '';
          const placeName = response.data.name || a.shop || a.amenity || a.supermarket || a.building || '';
          const fullAddress = response.data.display_name || `${street ? street + ', ' : ''}${city} - ${pincode}, ${state}`;
          result = { fullAddress, street: street || city, city, pincode, state, area, placeName };
        }
      }
    } catch (apiErr) {
      // Nominatim failed or was rate limited, try BigDataCloud
    }

    if (!result) {
      try {
        const bdcRes = await axios.get(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
          { timeout: 4500 }
        );
        if (bdcRes.data) {
          const b = bdcRes.data;
          if (b.countryCode === 'IN' || !b.countryCode) {
            const city = b.locality || b.city || 'Viluppuram';
            const state = b.principalSubdivision || 'Tamil Nadu';
            const pincode = b.postcode || '';
            const street = b.localityInfo?.administrative?.[b.localityInfo.administrative.length - 1]?.name || city;
            const fullAddress = `${street ? street + ', ' : ''}${city}, ${state}${pincode ? ' - ' + pincode : ''}`;
            result = { fullAddress, street: street || city, city, pincode, state, area: city };
          }
        }
      } catch (bdcErr) {
        // Fallback to coordinates
      }
    }

    if (!result) {
      // Viluppuram area detection (~11.9, ~79.4)
      const isViluppuram = Math.abs(latitude - 11.94) < 0.5 && Math.abs(longitude - 79.48) < 0.5;
      const city = isViluppuram ? 'Viluppuram' : 'Chennai';
      const pincode = isViluppuram ? '605602' : '600001';
      const street = isViluppuram ? 'Kandamangalam Main Road' : 'Commercial Main Road';

      result = {
        fullAddress: `${street}, ${city} - ${pincode}, Tamil Nadu`,
        street,
        city,
        pincode,
        state: 'Tamil Nadu',
        area: isViluppuram ? 'Viluppuram Central' : 'Commercial Zone'
      };
    }

    geoCache.set(cacheKey, result);
    if (geoCache.size > 500) {
      const firstKey = geoCache.keys().next().value;
      geoCache.delete(firstKey);
    }

    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// STORE VISIT CHECK-IN / CHECK-OUT
// ======================================================

exports.getActiveVisit = async (req, res, next) => {
  try {
    const visits = await prisma.visit.findMany({
      where: {
        salespersonId: req.user.id
      },
      orderBy: { createdAt: 'desc' },
      take: 20
    });

    const list = Array.isArray(visits) ? visits : (visits?.data || []);
    const activeVisit = list.find(
      v => v.status !== 'COMPLETED' && !v.checkOutTime && (v.status === 'IN_PROGRESS' || v.checkInTime)
    );

    if (!activeVisit) {
      return res.json({ success: true, hasActiveCheckIn: false, data: null });
    }

    // Auto-close any open visit from a previous IST calendar day
    const visitDate = new Date(activeVisit.checkInTime || activeVisit.createdAt);
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(Date.now() + istOffsetMs);
    const todayStartIST = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 0, 0, 0, 0) - istOffsetMs);
    if (visitDate < todayStartIST) {
      // Auto-complete stale orphan visits from previous days
      await prisma.visit.update({
        where: { id: activeVisit.id },
        data: {
          status: 'COMPLETED',
          checkOutTime: new Date(),
          outcome: 'Auto-closed stale visit from previous day'
        }
      });
      return res.json({ success: true, hasActiveCheckIn: false, data: null });
    }

    let store = null;
    if (activeVisit.storeId) {
      store = await prisma.store.findUnique({ where: { id: activeVisit.storeId } });
      if (!store) {
        try {
          store = await prisma.lead.findUnique({ where: { id: activeVisit.storeId } });
        } catch (e) { }
      }
    } else if (activeVisit.leadId) {
      store = await prisma.lead.findUnique({ where: { id: activeVisit.leadId } });
    } else if (activeVisit.dealerId) {
      store = await prisma.dealer.findUnique({ where: { id: activeVisit.dealerId } });
    }

    const storeData = store || {
      id: activeVisit.storeId,
      _id: activeVisit.storeId,
      name: activeVisit.visitorName || 'Active Store Visit'
    };

    return res.json({
      success: true,
      hasActiveCheckIn: true,
      data: {
        ...activeVisit,
        store: storeData
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.checkInVisit = async (req, res, next) => {
  try {
    const {
      leadId,
      dealerId,
      storeId,
      visitorName,
      purpose,
      isNewStore,
      isRevisit = false,
      revisitReason = '',
      latitude,
      longitude,
      visitId
    } = req.body;

    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, message: 'Mandatory Check-In: GPS coordinates (latitude & longitude) are required.' });
    }

    const userLat = parseFloat(latitude);
    const userLng = parseFloat(longitude);
    const MAX_CHECKIN_RADIUS_METERS = 300;
    const haversineMeters = (lat1, lon1, lat2, lon2) => {
      const toRad = (v) => (v * Math.PI) / 180;
      const R = 6371000;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    // Enforce GPS radius check for existing stores
    if (storeId && mongoose.Types.ObjectId.isValid(storeId) && !isNewStore) {
      const StoreModel = mongoose.model('Store');
      const targetStore = await StoreModel.findById(storeId).select('name latitude longitude').lean();
      const sLat = Number(targetStore?.latitude);
      const sLng = Number(targetStore?.longitude);
      const hasStoreCoords =
        targetStore &&
        targetStore.latitude != null &&
        targetStore.longitude != null &&
        Number.isFinite(sLat) &&
        Number.isFinite(sLng) &&
        Math.abs(sLat) > 1 &&
        Math.abs(sLng) > 1;

      if (!hasStoreCoords) {
        return res.status(400).json({
          success: false,
          code: 'STORE_GPS_MISSING',
          storeName: targetStore?.name || 'this shop',
          message: `GPS location is not pinned for ${targetStore?.name || 'this shop'} yet. Please pin the shop's GPS location while standing at the shop before checking in.`
        });
      }

      const dist = haversineMeters(userLat, userLng, sLat, sLng);
      if (dist > MAX_CHECKIN_RADIUS_METERS) {
        const allCoordsStores = await StoreModel.find({
          _id: { $ne: storeId },
          isActive: { $ne: false },
          latitude: { $ne: null },
          longitude: { $ne: null }
        }).select('name address city phone latitude longitude').lean();

        let nearestWithinRadius = null;
        let closestAny = null;
        let minD = Infinity;
        for (const st of allCoordsStores) {
          const d = haversineMeters(userLat, userLng, st.latitude, st.longitude);
          if (d < minD) {
            minD = d;
            closestAny = { ...st, distanceMeters: Math.round(d) };
            if (d <= MAX_CHECKIN_RADIUS_METERS) {
              nearestWithinRadius = { ...st, distanceMeters: Math.round(d) };
            }
          }
        }

        const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)}m`;
        return res.status(400).json({
          success: false,
          code: 'OUT_OF_RADIUS',
          message: `You are not here! You are ${distLabel} away from ${targetStore.name}.`,
          distanceMeters: Math.round(dist),
          radiusMeters: MAX_CHECKIN_RADIUS_METERS,
          storeName: targetStore.name,
          nearestStore: nearestWithinRadius,
          closestStore: closestAny
        });
      }
    }

    // Guard against duplicate same-day check-in for the same store by this salesperson
    // Supports explicit unexpected same-day revisits (isRevisit + revisitReason) without incrementing daily visit count
    let revisitParentVisitId = null;
    let cleanRevisitReason = '';
    let verifiedRevisitFlag = false;
    let checkedInStoreName = '';

    if (storeId && !isNewStore) {
      try {
        const VisitModel = mongoose.model('Visit');
        const StoreModel = mongoose.model('Store');
        if (mongoose.Types.ObjectId.isValid(storeId)) {
          const stDoc = await StoreModel.findById(storeId).select('name').lean();
          checkedInStoreName = stDoc?.name || '';
        }
        const { start: istStart, end: istEnd } = getIstDayBounds();
        const sameStoreTodayVisits = await VisitModel.find({
          salespersonId: req.user.id,
          storeId,
          status: { $in: ['IN_PROGRESS', 'COMPLETED'] },
          $or: [
            { checkInTime: { $gte: istStart, $lte: istEnd } },
            { date: { $gte: istStart, $lte: istEnd } },
            { createdAt: { $gte: istStart, $lte: istEnd } }
          ]
        }).sort({ checkInTime: -1, createdAt: -1 }).lean();

        const activeToday = sameStoreTodayVisits.find(v => v.status === 'IN_PROGRESS' && !v.checkOutTime);
        if (activeToday) {
          return res.json({
            success: true,
            alreadyCheckedIn: true,
            message: 'You are already checked in at this store today. Resuming active visit.',
            data: { ...activeToday, id: String(activeToday._id) }
          });
        }

        const primaryCompletedToday = sameStoreTodayVisits.find(
          v => !v.isRevisit && (v.status === 'COMPLETED' || v.checkOutTime != null)
        ) || sameStoreTodayVisits.find(v => v.status === 'COMPLETED' || v.checkOutTime != null);

        if (primaryCompletedToday) {
          if (!isRevisit) {
            return res.status(409).json({
              success: false,
              code: 'ALREADY_VISITED_TODAY',
              canRevisit: true,
              completedVisitId: String(primaryCompletedToday._id),
              message: 'You have already visited this store today. Open Orders & Stock or log an Unexpected Revisit (with reason) without adding to your daily visit count.',
              data: { ...primaryCompletedToday, id: String(primaryCompletedToday._id) }
            });
          }

          cleanRevisitReason = String(revisitReason || '').trim();
          if (cleanRevisitReason.length < 3) {
            return res.status(400).json({
              success: false,
              code: 'REVISIT_REASON_REQUIRED',
              message: 'Please enter a brief reason (at least 3 characters) for this unexpected same-day revisit.'
            });
          }
          verifiedRevisitFlag = true;
          revisitParentVisitId = primaryCompletedToday._id;
        }
      } catch (dupErr) {
        console.warn('Same-day duplicate visit check warning:', dupErr.message);
      }
    }

    // Auto check-out any previous open IN_PROGRESS visit for this salesperson (preserving its initial purpose & flagging it)
    let autoCheckedOutStoreNames = [];
    try {
      const VisitModel = mongoose.model('Visit');
      const openVisits = await VisitModel.find({
        salespersonId: req.user.id,
        status: 'IN_PROGRESS',
        checkOutTime: null,
        ...(visitId ? { _id: { $ne: visitId } } : {})
      }).populate('storeId', 'name');
      const now = new Date();
      for (const prev of openVisits) {
        const startMs = new Date(prev.checkInTime || prev.createdAt || now).getTime();
        const durMins = Math.max(1, Math.round((now.getTime() - startMs) / 60000));
        prev.checkOutTime = now;
        prev.durationMinutes = durMins;
        prev.status = 'COMPLETED';
        prev.isAutoCheckout = true;
        prev.checkoutType = 'AUTO';
        prev.outcome = 'Auto Check-Out (Pending Manual Reason)';
        prev.remarks = prev.remarks
          ? `${prev.remarks} | Auto Check-Out (next store check-in)`
          : 'Auto Check-Out (next store check-in)';
        await prev.save();
        if (prev.storeId?.name) autoCheckedOutStoreNames.push(prev.storeId.name);
      }
    } catch (autoErr) {
      console.warn('Auto check-out of previous visit failed:', autoErr.message);
    }

    let resolvedPurpose = purpose;
    if (!resolvedPurpose || resolvedPurpose === 'AUTO') {
      if (verifiedRevisitFlag) {
        resolvedPurpose = 'Same-Day Revisit';
      } else if (isNewStore) {
        resolvedPurpose = 'Initial Visit';
      } else if (storeId) {
        try {
          const StoreModel = mongoose.model('Store');
          const FieldOrderModel = mongoose.model('FieldSalesOrder');
          const InvoiceModel = mongoose.model('Invoice');
          const [visitCount, storeDoc, orderCount, invoiceCount] = await Promise.all([
            prisma.visit.count({ where: { storeId: String(storeId) } }),
            mongoose.Types.ObjectId.isValid(storeId) ? StoreModel.findById(storeId).select('createdAt').lean() : Promise.resolve(null),
            FieldOrderModel.countDocuments({ storeId }),
            InvoiceModel.countDocuments({ storeId })
          ]);
          const ageMs = storeDoc?.createdAt ? (Date.now() - new Date(storeDoc.createdAt).getTime()) : Infinity;
          const isRecentlyRegistered = ageMs <= 24 * 60 * 60 * 1000;
          resolvedPurpose = (visitCount === 0 && isRecentlyRegistered && orderCount === 0 && invoiceCount === 0)
            ? 'Initial Visit'
            : 'Routine Beat';
        } catch (e) {
          resolvedPurpose = 'Routine Beat';
        }
      } else {
        resolvedPurpose = 'Routine Beat';
      }
    }

    let visit;
    if (visitId) {
      visit = await prisma.visit.update({
        where: { id: visitId },
        data: {
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          checkInTime: new Date(),
          status: 'IN_PROGRESS',
          verified: true,
          outcome: 'Checked In - Visit Pending checkout'
        }
      });
    } else {
      visit = await prisma.visit.create({
        data: {
          leadId,
          dealerId,
          storeId,
          salespersonId: req.user.id,
          visitorName: req.user.name || visitorName || 'Field Sales Executive',
          purpose: resolvedPurpose,
          remarks: verifiedRevisitFlag
            ? `Unexpected Same-Day Revisit: ${cleanRevisitReason}`
            : (req.body.remarks || ''),
          isRevisit: verifiedRevisitFlag,
          revisitReason: verifiedRevisitFlag ? cleanRevisitReason : '',
          parentVisitId: revisitParentVisitId || undefined,
          status: 'IN_PROGRESS',
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          checkInTime: new Date(),
          verified: true,
          date: new Date(),
          scheduledDate: new Date(),
          outcome: verifiedRevisitFlag ? `Revisit Active (${cleanRevisitReason})` : 'Checked In - Visit Pending checkout'
        }
      });

      if (verifiedRevisitFlag) {
        try {
          await logAudit({
            userId: req.user.id,
            action: 'REVISIT_CHECK_IN',
            entity: 'Visit',
            entityId: String(visit.id || visit._id),
            recordTitle: checkedInStoreName || 'Retail Store',
            details: `Unexpected same-day revisit logged by ${req.user.name || 'Salesperson'} (${cleanRevisitReason}) — excluded from daily unique visit count.`,
            newValues: {
              storeId,
              parentVisitId: revisitParentVisitId ? String(revisitParentVisitId) : null,
              isRevisit: true,
              revisitReason: cleanRevisitReason
            },
            req
          });
        } catch (auditErr) {
          console.warn('Revisit audit log warning:', auditErr.message);
        }
      }
    }

    // Auto-note & update today's Beat route based on this GPS Check-In
    if (storeId && mongoose.Types.ObjectId.isValid(storeId)) {
      try {
        const BeatSessionModel = mongoose.model('BeatSession');
        const BeatModel = mongoose.model('Beat');
        const StoreModel = mongoose.model('Store');
        const istOffsetMs = 5.5 * 60 * 60 * 1000;
        const todayIst = new Date(Date.now() + istOffsetMs).toISOString().split('T')[0];

        let activeSession = await BeatSessionModel.findOne({
          salespersonId: req.user.id,
          date: todayIst,
          status: 'IN_PROGRESS'
        });

        if (!activeSession) {
          // Find Beat containing this store (or auto-assign by location/nearest shop)
          const storeDoc = await StoreModel.findById(storeId);
          let beat = await BeatModel.findOne({ status: 'ACTIVE', stores: storeId });
          if (!beat && storeDoc) {
            const { assignBeatByLocationAndNearestShop } = require('./beat.controller');
            const assignRes = await assignBeatByLocationAndNearestShop(storeDoc, latitude, longitude);
            if (assignRes?.assigned && assignRes.beat?._id) {
              beat = await BeatModel.findById(assignRes.beat._id);
            }
          }
          if (beat) {
            const plannedStops = (beat.plannedRoute && beat.plannedRoute.length > 0)
              ? beat.plannedRoute.map(r => ({ storeId: r.storeId, sequence: r.sequence }))
              : (beat.stores || []).map((sId, idx) => ({ storeId: sId, sequence: idx + 1 }));
            activeSession = await BeatSessionModel.create({
              beatId: beat._id,
              salespersonId: req.user.id,
              date: todayIst,
              startTime: new Date(),
              startLat: parseFloat(latitude),
              startLng: parseFloat(longitude),
              status: 'IN_PROGRESS',
              plannedStops,
              actualStops: []
            });
          }
        }

        if (activeSession) {
          let seq = activeSession.plannedStops.find(p => String(p.storeId) === String(storeId))?.sequence;
          if (!seq) {
            seq = activeSession.plannedStops.length + 1;
            activeSession.plannedStops.push({ storeId, sequence: seq });
          }
          const alreadyLogged = activeSession.actualStops.some(a => String(a.storeId) === String(storeId));
          if (!alreadyLogged) {
            activeSession.actualStops.push({
              storeId,
              sequence: seq,
              visitId: visit?.id ? String(visit.id) : '',
              visitedAt: new Date(),
              skipped: false
            });
          }
          await activeSession.save();
        }
      } catch (beatSyncErr) {
        console.warn('Auto-update beat on check-in failed:', beatSyncErr.message);
      }
    }

    // Notify Admin of Store Visit Check-in
    try {
      const StoreModel = mongoose.model('Store');
      const storeDoc = storeId ? await StoreModel.findById(storeId) : null;
      notifyAdminOfSalesAction({
        actionType: 'STORE_VISIT',
        title: `Store Visit: ${storeDoc?.name || visitorName || 'Retail Outlet'}`,
        message: `${req.user.name || visitorName || 'Sales Officer'} checked in at ${storeDoc?.name || 'store'}. Purpose: ${resolvedPurpose}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: storeDoc?._id || storeId, name: storeDoc?.name, phone: storeDoc?.phone, address: storeDoc?.address, city: storeDoc?.city },
        details:
          `• *Action:* GPS Store Check-In
• *Store / Counter:* ${storeDoc?.name || 'Retail Outlet'} (${storeDoc?.phone || 'No phone'})
• *Location:* ${storeDoc?.city || storeDoc?.address || 'Tamil Nadu'}
• *Purpose:* ${resolvedPurpose}
• *Coordinates:* ${latitude}, ${longitude} (GPS Verified)
• *Check-In Time:* ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
        metadata: {
          visitId: visit?.id,
          storeId: storeDoc?._id || storeId,
          storeName: storeDoc?.name,
          latitude,
          longitude
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/store-visits'
      }).catch(err => console.warn('Check-in notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    res.status(201).json({
      success: true,
      message: autoCheckedOutStoreNames.length > 0
        ? `Checked in! Previous visit (${autoCheckedOutStoreNames.join(', ')}) was flagged Auto Check-Out.`
        : 'Checked in successfully',
      data: visit,
      autoCheckedOutStores: autoCheckedOutStoreNames
    });
  } catch (error) {
    next(error);
  }
};

exports.updateVisitPurpose = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { purpose } = req.body;
    if (!purpose) {
      return res.status(400).json({ success: false, message: 'Purpose is required' });
    }
    const visit = await prisma.visit.update({
      where: { id },
      data: { purpose }
    });
    res.json({ success: true, message: 'Visit purpose updated', data: visit });
  } catch (error) {
    next(error);
  }
};

exports.updateVisit = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { purpose, remarks, photos, outcome, revisitDate } = req.body;
    const updateData = {};
    if (purpose !== undefined) updateData.purpose = purpose;
    if (remarks !== undefined) updateData.remarks = remarks;
    if (photos !== undefined) updateData.photos = Array.isArray(photos) ? photos : [photos].filter(Boolean);
    if (purpose) updateData.purpose = purpose;
    if (outcome !== undefined) updateData.outcome = outcome;
    if (revisitDate !== undefined) updateData.revisitDate = revisitDate ? new Date(revisitDate) : null;

    const visit = await prisma.visit.update({
      where: { id },
      data: updateData
    });
    res.json({ success: true, message: 'Visit updated', data: visit });
  } catch (error) {
    next(error);
  }
};

exports.saveInitialVisitReport = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      storeId,
      visitId,
      description,
      photoProof,
      orderDecision,
      followUpDate,
      followUpReason,
      closeReason
    } = req.body;

    if (!storeId && !visitId) {
      return res.status(400).json({ success: false, message: 'storeId or visitId is required' });
    }

    let storeDoc = null;
    if (storeId && mongoose.Types.ObjectId.isValid(storeId)) {
      storeDoc = await mongoose.model('Store').findById(storeId).lean();
    }

    const decisionOutcome =
      orderDecision === 'FOLLOWUP'
        ? `Initial Visit: Follow-up scheduled for ${followUpDate || 'revisit'} (${followUpReason || 'Order discussion'})`
        : orderDecision === 'CLOSED'
          ? `Initial Visit: No Deal (${closeReason || 'Closed'})`
          : 'Initial Visit Report Saved';

    if (visitId && mongoose.Types.ObjectId.isValid(visitId)) {
      const visitUpdate = {
        remarks: description || undefined,
        outcome: decisionOutcome
      };
      if (photoProof) visitUpdate.photos = [photoProof];
      if (orderDecision === 'FOLLOWUP' && followUpDate) {
        visitUpdate.revisitDate = new Date(followUpDate);
      }
      await mongoose.model('Visit').findByIdAndUpdate(visitId, { $set: visitUpdate });
    }

    let scheduledFollowUp = null;
    if (orderDecision === 'FOLLOWUP' && followUpDate) {
      const parsedDue = parseValidFollowUpDate(followUpDate);
      if (!parsedDue) {
        return res.status(400).json({ success: false, message: 'Valid followUpDate is required' });
      }
      if (storeId && mongoose.Types.ObjectId.isValid(storeId)) {
        await mongoose.model('Store').findByIdAndUpdate(storeId, { $set: { revisitDate: parsedDue } });
      }
      scheduledFollowUp = await upsertVisitFollowUp({
        salespersonId: userId,
        storeId: storeId || null,
        title: `Initial Visit Follow-up: ${storeDoc?.name || 'Retail Store'}`,
        contactPerson: storeDoc?.ownerName || '',
        phone: storeDoc?.phone || '',
        dueDate: parsedDue,
        priority: 'HIGH',
        reason: followUpReason || 'ORDER_BOOKING',
        notes: [followUpReason ? `Reason: ${followUpReason}` : '', description ? `Notes: ${description}` : ''].filter(Boolean).join(' | ')
      });
    }

    res.json({
      success: true,
      message: scheduledFollowUp ? 'Initial visit report & follow-up saved' : 'Initial visit report saved',
      data: { followUp: scheduledFollowUp }
    });
  } catch (error) {
    next(error);
  }
};

exports.recordBeatVisit = async (req, res, next) => {
  try {
    const { storeId, visitType, feedback, competitorNotes, nextBeatDate, visitId } = req.body;
    let visit = null;
    const targetVisitId = visitId;
    if (targetVisitId) {
      visit = await prisma.visit.update({
        where: { id: targetVisitId },
        data: {
          purpose: `Routine Beat: ${visitType || 'Standard'}`,
          remarks: `[Beat: ${visitType || 'Standard'}] Feedback: ${feedback || 'None'}${competitorNotes ? `. Competitor Observation: ${competitorNotes}` : ''}`,
          revisitDate: nextBeatDate ? new Date(nextBeatDate) : undefined
        }
      });
    } else if (storeId) {
      const VisitModel = mongoose.model('Visit');
      const { start: istStart, end: istEnd } = getIstDayBounds();
      const existingTodayVisit = await VisitModel.findOne({
        salespersonId: req.user.id,
        storeId,
        $or: [
          { checkInTime: { $gte: istStart, $lte: istEnd } },
          { date: { $gte: istStart, $lte: istEnd } },
          { createdAt: { $gte: istStart, $lte: istEnd } }
        ]
      }).sort({ checkInTime: -1, createdAt: -1 }).lean();

      if (existingTodayVisit) {
        visit = await prisma.visit.update({
          where: { id: String(existingTodayVisit._id) },
          data: {
            purpose: `Routine Beat: ${visitType || 'Standard'}`,
            remarks: `[Beat: ${visitType || 'Standard'}] Feedback: ${feedback || 'None'}${competitorNotes ? `. Competitor Observation: ${competitorNotes}` : ''}`,
            revisitDate: nextBeatDate ? new Date(nextBeatDate) : undefined
          }
        });
      } else {
        visit = await prisma.visit.create({
          data: {
            storeId,
            salespersonId: req.user.id,
            purpose: `Routine Beat: ${visitType || 'Standard'}`,
            remarks: `[Beat: ${visitType || 'Standard'}] Feedback: ${feedback || 'None'}${competitorNotes ? `. Competitor Observation: ${competitorNotes}` : ''}`,
            revisitDate: nextBeatDate ? new Date(nextBeatDate) : undefined,
            status: 'IN_PROGRESS'
          }
        });
      }
    }

    // Notify Admin of Beat Visit Observations
    try {
      const StoreModel = mongoose.model('Store');
      const beatStore = storeId ? await StoreModel.findById(storeId) : null;
      notifyAdminOfSalesAction({
        actionType: 'BEAT_VISIT',
        title: `Beat Observation: ${beatStore?.name || 'Retail Store'}`,
        message: `${req.user.name || 'Sales Officer'} logged beat observations for ${beatStore?.name || 'store'}. Visit Type: ${visitType || 'Standard'}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: beatStore?._id || storeId, name: beatStore?.name, phone: beatStore?.phone, address: beatStore?.address, city: beatStore?.city },
        details:
          `• *Visit Type:* ${visitType || 'Standard Scheduled Route Visit'}
• *Store:* ${beatStore?.name || 'Retail Store'}
• *Feedback:* ${feedback || 'Routine visit'}
${competitorNotes ? `• *Competitor Presence:* ${competitorNotes}\n` : ''}${nextBeatDate ? `• *Next Revisit:* ${new Date(nextBeatDate).toLocaleDateString('en-IN')}\n` : ''}`,
        metadata: {
          visitId: visit?.id || targetVisitId,
          storeId: beatStore?._id || storeId,
          storeName: beatStore?.name
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/store-visits'
      }).catch(err => console.warn('Beat visit notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    res.json({
      success: true,
      message: 'Routine beat visit observations saved successfully',
      data: visit
    });
  } catch (error) {
    next(error);
  }
};

exports.checkOutVisit = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { outcome, paymentsCollected = 0, paymentMethod = 'NONE', revisitDate, newInvoiceId, orderValue = 0, remarks, photos, purpose } = req.body;

    if (!outcome) {
      return res.status(400).json({ success: false, message: 'Outcome is required to checkout.' });
    }

    const visit = await prisma.visit.findUnique({ where: { id } });
    if (!visit) {
      return res.status(404).json({ success: false, message: 'Visit record not found' });
    }

    const storeId = visit.storeId;

    // A. Update visit record directly to ensure it is marked COMPLETED with checkOutTime
    const updateData = {
      outcome: outcome || 'Visit completed & checked out',
      status: 'COMPLETED',
      orderValue: parseFloat(orderValue || 0),
      paymentsCollected: parseFloat(paymentsCollected || 0),
      paymentMethod: paymentMethod || 'NONE',
      newInvoiceId: newInvoiceId || null,
      revisitDate: revisitDate ? new Date(revisitDate) : null,
      checkOutTime: new Date()
    };
    if (remarks !== undefined) updateData.remarks = remarks;
    if (photos !== undefined) updateData.photos = Array.isArray(photos) ? photos : [photos].filter(Boolean);
    if (purpose) updateData.purpose = purpose;

    const updated = await prisma.visit.update({
      where: { id },
      data: updateData
    });

    // B. Safely update store's revisitDate and auto-schedule FollowUp if applicable
    if (revisitDate && storeId) {
      try {
        const parsedRevisit = parseValidFollowUpDate(revisitDate);
        if (parsedRevisit) {
          await prisma.store.update({
            where: { id: storeId },
            data: { revisitDate: parsedRevisit }
          });
          const storeDoc = mongoose.Types.ObjectId.isValid(storeId)
            ? await mongoose.model('Store').findById(storeId).lean()
            : null;
          await upsertVisitFollowUp({
            salespersonId: visit.salespersonId || req.user.id,
            storeId,
            title: `Revisit Follow-up: ${storeDoc?.name || 'Retail Store'}`,
            contactPerson: storeDoc?.ownerName || '',
            phone: storeDoc?.phone || '',
            dueDate: parsedRevisit,
            priority: 'MEDIUM',
            reason: purpose || outcome || 'ORDER_BOOKING',
            notes: [outcome, remarks].filter(Boolean).join(' | ')
          });
        }
      } catch (e) {
        console.warn('Could not update store revisit date / follow-up:', e);
      }
    }

    // B2. Record stop completion in active BeatSession if one is running today
    if (storeId && visit.salespersonId) {
      try {
        const BeatSessionModel = mongoose.model('BeatSession');
        const today = new Date().toISOString().split('T')[0];
        const activeSession = await BeatSessionModel.findOne({
          salespersonId: visit.salespersonId,
          date: today,
          status: 'IN_PROGRESS'
        });
        if (activeSession) {
          const StoreModel = mongoose.model('Store');
          const curStore = mongoose.Types.ObjectId.isValid(storeId)
            ? await StoreModel.findById(storeId).select('latitude longitude').lean()
            : null;
          if (curStore?.latitude != null && curStore?.longitude != null) {
            let prevLat = activeSession.startLat;
            let prevLng = activeSession.startLng;
            const prevStop = [...activeSession.actualStops].reverse().find(a => !a.skipped && String(a.storeId) !== String(storeId));
            if (prevStop && mongoose.Types.ObjectId.isValid(prevStop.storeId)) {
              const pStore = await StoreModel.findById(prevStop.storeId).select('latitude longitude').lean();
              if (pStore?.latitude != null && pStore?.longitude != null) {
                prevLat = pStore.latitude;
                prevLng = pStore.longitude;
              }
            }
            if (prevLat != null && prevLng != null) {
              const toRad = d => (d * Math.PI) / 180;
              const dLat = toRad(curStore.latitude - prevLat);
              const dLng = toRad(curStore.longitude - prevLng);
              const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(prevLat)) * Math.cos(toRad(curStore.latitude)) * Math.sin(dLng / 2) ** 2;
              const distKm = Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
              activeSession.totalDistanceKm = Math.round(((activeSession.totalDistanceKm || 0) + distKm) * 100) / 100;
            }
          }

          const idx = activeSession.actualStops.findIndex(a => String(a.storeId) === String(storeId));
          const stopObj = {
            storeId,
            sequence: idx >= 0 ? activeSession.actualStops[idx].sequence : activeSession.actualStops.length + 1,
            visitId: String(id),
            visitedAt: new Date(),
            skipped: false
          };
          if (idx >= 0) activeSession.actualStops[idx] = stopObj;
          else activeSession.actualStops.push(stopObj);
          await activeSession.save();
        }
      } catch (e) {
        console.warn('BeatSession stop sync skipped:', e.message);
      }
    }

    // C. Safely cascade collected payments to open invoices
    let remainingPayment = parseFloat(paymentsCollected || 0);
    if (remainingPayment > 0 && storeId) {
      try {
        const openInvoices = await prisma.invoice.findMany({
          where: { storeId, status: 'OPEN' },
          orderBy: { createdAt: 'asc' }
        });

        for (const inv of openInvoices) {
          if (remainingPayment <= 0) break;

          if (remainingPayment >= inv.totalAmount) {
            remainingPayment -= inv.totalAmount;
            await prisma.invoice.update({
              where: { id: inv.id },
              data: {
                status: 'CLOSED',
                paidAt: new Date(),
                totalAmount: 0
              }
            });
          } else {
            await prisma.invoice.update({
              where: { id: inv.id },
              data: {
                totalAmount: inv.totalAmount - remainingPayment
              }
            });
            remainingPayment = 0;
          }
        }
      } catch (e) {
        console.warn('Could not cascade collected payment:', e);
      }
    }

    // Notify Admin of Visit Checkout
    try {
      const StoreModel = mongoose.model('Store');
      const storeDoc = storeId ? await StoreModel.findById(storeId) : null;
      notifyAdminOfSalesAction({
        actionType: 'VISIT_CHECKOUT',
        title: `Visit Completed: ${storeDoc?.name || visit.visitorName || 'Store'}`,
        message: `${req.user.name || visit.visitorName || 'Sales Rep'} completed visit at ${storeDoc?.name || 'store'}. Outcome: ${outcome || 'Visit completed'}. Order: ₹${parseFloat(orderValue || 0).toFixed(2)}, Collected: ₹${parseFloat(paymentsCollected || 0).toFixed(2)}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: storeDoc?._id || storeId, name: storeDoc?.name, phone: storeDoc?.phone, address: storeDoc?.address, city: storeDoc?.city },
        details:
          `• *Action:* Visit Completed & Checked Out
• *Store:* ${storeDoc?.name || 'Retail Outlet'} (${storeDoc?.phone || 'N/A'})
• *Outcome:* ${outcome || 'Visit completed'}
• *Orders Booked:* ₹${parseFloat(orderValue || 0).toFixed(2)}
• *Payment Collected:* ₹${parseFloat(paymentsCollected || 0).toFixed(2)} (${paymentMethod || 'NONE'})
• *Remarks:* ${remarks || 'None'}
• *Duration:* ${updated.durationMinutes || 0} mins`,
        metadata: {
          visitId: updated?.id || id,
          storeId: storeDoc?._id || storeId,
          storeName: storeDoc?.name,
          orderValue: parseFloat(orderValue || 0),
          paymentsCollected: parseFloat(paymentsCollected || 0)
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/store-visits'
      }).catch(err => console.warn('Checkout notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    res.json({ success: true, message: 'Checked out successfully and payments processed', data: updated });
  } catch (error) {
    next(error);
  }
};

exports.checkOutActiveVisit = async (req, res, next) => {
  try {
    const { outcome = 'Visit completed & checked out', remarks = '' } = req.body || {};

    const visits = await prisma.visit.findMany({
      where: { salespersonId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 20
    });
    const list = Array.isArray(visits) ? visits : (visits?.data || []);
    const activeVisit = list.find(
      v => v.status !== 'COMPLETED' && !v.checkOutTime && (v.status === 'IN_PROGRESS' || v.checkInTime)
    );

    if (!activeVisit) {
      return res.json({ success: true, message: 'No active visit found or already checked out' });
    }

    const updated = await prisma.visit.update({
      where: { id: activeVisit.id },
      data: {
        status: 'COMPLETED',
        checkOutTime: new Date(),
        outcome: outcome || 'Checked out from salesperson portal',
        remarks: remarks || activeVisit.remarks || undefined
      }
    });

    // Notify Admin of Active Checkout
    try {
      const StoreModel = mongoose.model('Store');
      const storeDoc = activeVisit.storeId ? await StoreModel.findById(activeVisit.storeId) : null;
      notifyAdminOfSalesAction({
        actionType: 'VISIT_CHECKOUT',
        title: `Visit Completed: ${storeDoc?.name || activeVisit.visitorName || 'Store'}`,
        message: `${req.user.name || activeVisit.visitorName || 'Sales Rep'} completed visit at ${storeDoc?.name || 'store'}. Outcome: ${outcome}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: storeDoc?._id || activeVisit.storeId, name: storeDoc?.name, phone: storeDoc?.phone, address: storeDoc?.address, city: storeDoc?.city },
        details:
          `• *Action:* Visit Completed & Checked Out
• *Store:* ${storeDoc?.name || 'Retail Outlet'}
• *Outcome:* ${outcome}
• *Remarks:* ${remarks || 'None'}`,
        metadata: {
          visitId: updated?.id || activeVisit.id,
          storeId: storeDoc?._id || activeVisit.storeId,
          storeName: storeDoc?.name
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/store-visits'
      }).catch(err => console.warn('Active checkout notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    return res.json({ success: true, message: 'Active visit checked out successfully', data: updated });
  } catch (error) {
    next(error);
  }
};

exports.getVisits = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const where = {};
    if (req.user.role === 'SALESPERSON') {
      where.salespersonId = req.user.id;
    } else if (req.user.role === 'DEALER' && req.user.dealer?.id) {
      const dealerStores = await mongoose.model('Store').find({ dealerId: req.user.dealer.id }).select('_id').lean();
      const dealerStoreIds = dealerStores.map(s => String(s._id));
      if (req.query.storeId) {
        if (!dealerStoreIds.includes(String(req.query.storeId))) {
          return res.json({ success: true, data: [], total: 0, page, limit });
        }
        where.storeId = String(req.query.storeId);
      } else if (dealerStoreIds.length > 0) {
        where.$or = [
          { dealerId: String(req.user.dealer.id) },
          { storeId: { $in: dealerStoreIds } }
        ];
      } else {
        where.dealerId = String(req.user.dealer.id);
      }
    } else if (req.query.salespersonId && req.query.salespersonId !== 'ALL') {
      where.salespersonId = req.query.salespersonId;
    }

    if (req.query.storeId && !where.storeId && req.user.role !== 'DEALER') {
      where.storeId = req.query.storeId;
    }

    const { data: visits, total } = await prisma.visit.findMany({
      where,
      orderBy: { date: 'desc' },
      skip,
      take: limit
    });

    const leadIds = [...new Set(visits.map(v => v.leadId).filter(Boolean))];
    const dealerIds = [...new Set(visits.map(v => v.dealerId).filter(Boolean))];
    const storeIds = [...new Set(visits.map(v => v.storeId).filter(Boolean))];
    const invoiceIds = [...new Set(visits.map(v => v.newInvoiceId).filter(Boolean))];

    const StoreModel = mongoose.model('Store');
    const [leadsRes, dealersRes, storesList, invoicesRes] = await Promise.all([
      leadIds.length > 0 ? prisma.lead.findMany({ where: { id: { in: leadIds } }, take: leadIds.length }) : { data: [] },
      dealerIds.length > 0 ? prisma.dealer.findMany({ where: { id: { in: dealerIds } }, take: dealerIds.length }) : { data: [] },
      storeIds.length > 0 ? StoreModel.find({ _id: { $in: storeIds } }).select('name companyName address city phone').lean() : [],
      invoiceIds.length > 0 ? prisma.invoice.findMany({ where: { id: { in: invoiceIds } }, take: invoiceIds.length }) : { data: [] }
    ]);

    const leadMap = new Map((leadsRes.data || leadsRes).map(l => [String(l.id || l._id), l]));
    const dealerMap = new Map((dealersRes.data || dealersRes).map(d => [String(d.id || d._id), d]));
    const storeMap = new Map((storesList || []).map(s => [String(s._id || s.id), s]));
    const invoiceMap = new Map((invoicesRes.data || invoicesRes).map(i => [String(i.id || i._id), i]));

    const enriched = visits.map(v => ({
      ...v,
      lead: v.leadId ? leadMap.get(String(v.leadId)) || null : null,
      dealer: v.dealerId ? dealerMap.get(String(v.dealerId)) || null : null,
      store: v.storeId ? storeMap.get(String(v.storeId)) || null : null,
      newInvoice: v.newInvoiceId ? invoiceMap.get(String(v.newInvoiceId)) || null : null
    }));

    res.json({ success: true, data: enriched, total, page, limit });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// PENDING ORDER TRACKING & INVOICE ADJUSTMENTS
// ======================================================

exports.fulfillInvoiceItems = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { items } = req.body; // array of { productId, quantity }

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Fulfillment list cannot be empty' });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        items: true,
        dealer: true,
        store: true
      }
    });

    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    if (invoice.status !== 'OPEN') {
      return res.status(400).json({ success: false, message: `Only OPEN invoices can be fulfilled. Current status is ${invoice.status}` });
    }

    const updatedInvoice = await prisma.$transaction(async (tx) => {
      for (const fItem of items) {
        const invItem = invoice.items.find(i => i.productId.toString() === fItem.productId.toString());
        if (!invItem) {
          throw new Error(`Product ${fItem.productId} is not part of this invoice`);
        }

        const qtyToFulfill = parseInt(fItem.quantity || 0);
        if (qtyToFulfill <= 0) continue;

        const currentFulfilled = invItem.fulfilledQuantity || 0;
        const newFulfilled = currentFulfilled + qtyToFulfill;

        if (newFulfilled > invItem.quantity) {
          throw new Error(`Cannot fulfill ${qtyToFulfill} units for product ${fItem.productId}. Only ${invItem.quantity - currentFulfilled} units remain pending.`);
        }

        const dealerStock = await tx.dealerInventory.findUnique({
          where: {
            dealerId_productId: { dealerId: invoice.dealerId, productId: fItem.productId }
          }
        });

        if (!dealerStock || dealerStock.quantity < qtyToFulfill) {
          const prod = await tx.product.findUnique({ where: { id: fItem.productId } });
          throw new Error(`Insufficient stock for product ${prod ? prod.name : fItem.productId} in dealer warehouse. Available: ${dealerStock ? dealerStock.quantity : 0}`);
        }

        await tx.dealerInventory.update({
          where: { id: dealerStock.id },
          data: { quantity: dealerStock.quantity - qtyToFulfill }
        });

        await tx.stockMovement.create({
          data: {
            productId: fItem.productId,
            type: 'OUT',
            quantity: qtyToFulfill,
            referenceId: invoice.id,
            notes: `Fulfillment delivered to store: ${invoice.store ? invoice.store.name : 'Store'} in Invoice ${invoice.invoiceNo}`
          }
        });

        await tx.invoiceItem.update({
          where: { id: invItem.id },
          data: { fulfilledQuantity: newFulfilled }
        });
      }

      const reloadedItems = await tx.invoiceItem.findMany({
        where: { invoiceId: id }
      });

      const allFulfilled = reloadedItems.every(i => (i.fulfilledQuantity || 0) >= i.quantity);

      let finalStatus = 'OPEN';
      if (allFulfilled) {
        finalStatus = 'CLOSED';
      }

      const inv = await tx.invoice.update({
        where: { id },
        data: { status: finalStatus },
        include: {
          items: {
            include: { product: true }
          },
          dealer: true,
          store: true
        }
      });

      if (allFulfilled) {
        await tx.notification.create({
          data: {
            userId: req.user.id,
            type: 'INVOICE_GENERATED',
            title: 'Invoice Fully Fulfilled',
            message: `Invoice ${invoice.invoiceNo} has been fully fulfilled and closed.`,
            metadata: { invoiceId: invoice.id }
          }
        });
      }

      return inv;
    });

    res.json({
      success: true,
      message: updatedInvoice.status === 'CLOSED' ? 'Invoice fully fulfilled and closed' : 'Fulfillment updated successfully',
      data: updatedInvoice
    });

  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

exports.adjustInvoice = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { items, shippingCharges } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Adjusted invoice must contain at least one product' });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        items: true,
        dealer: true,
        store: true
      }
    });

    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    if (invoice.status !== 'OPEN') {
      return res.status(400).json({ success: false, message: `Only OPEN invoices can be adjusted. Current status is ${invoice.status}` });
    }

    let calculatedSubtotal = 0;
    let calculatedGstTotal = 0;
    const invoiceItemsDetails = [];

    for (const item of items) {
      const product = await prisma.product.findUnique({
        where: { id: item.productId }
      });
      if (!product || !product.isActive) {
        return res.status(404).json({ success: false, message: `Product not found: ${item.productId}` });
      }

      let marginPct = parseFloat(item.marginPct);
      if (isNaN(marginPct)) {
        marginPct = 10;
      }

      const unit = item.unit || 'PCS';
      const cartonSize = product.cartonSize || 24;
      const qtyInPieces = unit === 'CTN' ? (item.quantity * cartonSize) : item.quantity;

      const mrp = parseFloat(product.mrp || product.price || 0);
      const sellingPrice = mrp * (1 - marginPct / 100);
      const gstPct = parseFloat(product.gstPercent || 0);

      const lineSubtotal = sellingPrice * qtyInPieces;
      const lineGst = invoice.isGstEnabled ? (lineSubtotal * (gstPct / 100)) : 0;
      const lineTotal = lineSubtotal + lineGst;

      calculatedSubtotal += lineSubtotal;
      calculatedGstTotal += lineGst;

      invoiceItemsDetails.push({
        productId: item.productId,
        quantity: qtyInPieces,
        unit: unit,
        unitPrice: mrp,
        marginPct,
        sellingPrice,
        gstPercent: invoice.isGstEnabled ? gstPct : 0,
        gstAmount: invoice.isGstEnabled ? lineGst : 0,
        lineTotal,
        fulfilledQuantity: 0
      });
    }

    const finalShipping = shippingCharges !== undefined ? parseFloat(shippingCharges) : invoice.shippingCharges;
    const calculatedGrandTotal = calculatedSubtotal + calculatedGstTotal + finalShipping;

    const adjustedInvoice = await prisma.$transaction(async (tx) => {
      await tx.invoiceItem.deleteMany({
        where: { invoiceId: id }
      });

      const updated = await tx.invoice.update({
        where: { id },
        data: {
          subtotal: calculatedSubtotal,
          totalGst: calculatedGstTotal,
          cgst: invoice.isGstEnabled ? (calculatedGstTotal / 2) : 0,
          sgst: invoice.isGstEnabled ? (calculatedGstTotal / 2) : 0,
          totalAmount: calculatedGrandTotal,
          shippingCharges: finalShipping,
          items: {
            create: invoiceItemsDetails
          }
        },
        include: {
          items: {
            include: { product: true }
          },
          dealer: true,
          store: true
        }
      });

      await tx.auditLog.create({
        data: {
          userId: req.user.id,
          action: 'ADJUST_INVOICE',
          entity: 'Invoice',
          entityId: id,
          newValues: { invoiceNo: invoice.invoiceNo, totalAmount: calculatedGrandTotal }
        }
      });

      return updated;
    });

    res.json({
      success: true,
      message: 'Invoice adjusted successfully',
      data: adjustedInvoice
    });

  } catch (error) {
    next(error);
  }
};

// ======================================================
// 1. PROFILE & ACCOUNT MANAGEMENT (Module 1)
// ======================================================
exports.getSalespersonProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    let profile = await prisma.salespersonProfile.findUnique({
      where: { userId }
    });

    if (!profile) {
      profile = await prisma.salespersonProfile.create({
        data: {
          userId,
          employeeCode: 'SALES-' + String(userId).slice(-4).toUpperCase(),
          designation: 'Field Sales Executive',
          assignedZones: ['Chennai North', 'Chennai South'],
          monthlyTarget: 100000,
          monthlyVisitsTarget: 120,
          dailyVisitsTarget: 6,
          activeBeatRoute: 'Main Market Beat'
        }
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, phone: true, role: true }
    });

    res.json({
      success: true,
      data: { ...profile, user }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateSalespersonProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { name, phone, emergencyContact } = req.body;

    let updatedUser = null;
    if (name || phone) {
      updatedUser = await prisma.user.update({
        where: { id: userId },
        data: {
          ...(name && { name: String(name).trim() }),
          ...(phone && { phone: String(phone).trim() })
        },
        select: { id: true, name: true, email: true, phone: true, role: true }
      });
    } else {
      updatedUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, phone: true, role: true }
      });
    }

    let profile = await prisma.salespersonProfile.upsert({
      where: { userId },
      update: {
        ...(phone && { phone: String(phone).trim() }),
        ...(emergencyContact !== undefined && { emergencyContact: String(emergencyContact).trim() })
      },
      create: {
        userId,
        employeeCode: 'SALES-' + String(userId).slice(-4).toUpperCase(),
        designation: 'Field Sales Executive',
        assignedZones: ['Chennai North', 'Chennai South'],
        monthlyTarget: 100000,
        monthlyVisitsTarget: 120,
        dailyVisitsTarget: 6,
        activeBeatRoute: 'Main Market Beat',
        ...(phone && { phone: String(phone).trim() }),
        ...(emergencyContact && { emergencyContact: String(emergencyContact).trim() })
      }
    });

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: { ...profile, user: updatedUser }
    });
  } catch (error) {
    next(error);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current and new password are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters long' });
    }

    const bcrypt = require('bcryptjs');
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Incorrect current password' });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: { password: hashed }
    });

    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// 2. SALESPERSON DASHBOARD (Module 2)
// ======================================================
exports.getDashboardStats = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(Date.now() + istOffsetMs);
    const y = istNow.getUTCFullYear();
    const m = istNow.getUTCMonth();
    const d = istNow.getUTCDate();
    const todayStart = new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - istOffsetMs);
    const todayEnd = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - istOffsetMs);
    const monthStart = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0) - istOffsetMs);

    // Profile & targets
    const profile = await prisma.salespersonProfile.findUnique({ where: { userId } });
    const monthlyTarget = profile?.monthlyTarget || 100000;
    const dailyVisitsTarget = profile?.dailyVisitsTarget || 6;

    const visitOwnerFilter = { salespersonId: userId };
    const FieldSalesOrderModel = mongoose.model('FieldSalesOrder');

    // Today's visits & orders
    const [{ data: todayVisits }, todayFieldOrders] = await Promise.all([
      prisma.visit.findMany({
        where: {
          ...visitOwnerFilter,
          createdAt: { gte: todayStart, lte: todayEnd }
        }
      }),
      FieldSalesOrderModel.find({
        salespersonId: userId,
        $or: [
          { orderDate: { $gte: todayStart, $lte: todayEnd } },
          { createdAt: { $gte: todayStart, $lte: todayEnd } }
        ]
      }).lean()
    ]);

    const uniqueTodayVisits = dedupeVisitsByStoreDay(todayVisits);
    const completedVisits = uniqueTodayVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED');
    const todayVisitOrdersVal = todayVisits.reduce((acc, v) => acc + (parseFloat(v.orderValue) || 0), 0);
    const todayFieldOrdersVal = (todayFieldOrders || []).reduce((acc, o) => acc + (parseFloat(o.totalAmount) || 0), 0);
    const todayOrdersVal = Math.max(todayVisitOrdersVal, todayFieldOrdersVal);
    const todayCollections = todayVisits.reduce((acc, v) => acc + (parseFloat(v.paymentsCollected) || 0), 0);

    // Month to date visits & sales
    const [{ data: monthVisits }, monthFieldOrders] = await Promise.all([
      prisma.visit.findMany({
        where: {
          ...visitOwnerFilter,
          createdAt: { gte: monthStart }
        }
      }),
      FieldSalesOrderModel.find({
        salespersonId: userId,
        $or: [
          { orderDate: { $gte: monthStart } },
          { createdAt: { $gte: monthStart } }
        ]
      }).lean()
    ]);
    const uniqueMonthVisits = dedupeVisitsByStoreDay(monthVisits);
    const monthVisitSales = monthVisits.reduce((acc, v) => acc + (parseFloat(v.orderValue) || 0), 0);
    const monthFieldSales = (monthFieldOrders || []).reduce((acc, o) => acc + (parseFloat(o.totalAmount) || 0), 0);
    const monthlySalesAchieved = Math.max(monthVisitSales, monthFieldSales);
    const monthlyCollectionsAchieved = monthVisits.reduce((acc, v) => acc + (parseFloat(v.paymentsCollected) || 0), 0);

    // Pending follow-ups (include all active PENDING follow-ups plus due today/overdue count)
    const FollowUpModel = mongoose.model('FollowUp');
    const [pendingFollowUpsAll, pendingFollowUpsDueToday] = await Promise.all([
      FollowUpModel.find({ salespersonId: userId, status: 'PENDING' }).select('_id dueDate').lean(),
      FollowUpModel.countDocuments({ salespersonId: userId, status: 'PENDING', dueDate: { $lte: todayEnd } })
    ]);

    // Pending margin approvals
    const { data: pendingMargins } = await prisma.margin.findMany({
      where: { isDefault: false }
    });

    res.json({
      success: true,
      data: {
        today: {
          totalVisits: uniqueTodayVisits.length,
          completedVisits: completedVisits.length,
          targetVisits: dailyVisitsTarget,
          ordersValue: todayOrdersVal,
          collections: todayCollections
        },
        monthly: {
          target: monthlyTarget,
          achieved: monthlySalesAchieved,
          achievementPercent: monthlyTarget > 0 ? Math.round((monthlySalesAchieved / monthlyTarget) * 100) : 0,
          collections: monthlyCollectionsAchieved,
          visitsTotal: uniqueMonthVisits.length
        },
        pendingFollowUpsCount: pendingFollowUpsAll.length,
        dueTodayFollowUpsCount: pendingFollowUpsDueToday,
        pendingMarginApprovalsCount: pendingMargins.length,
        activeBeatRoute: profile?.activeBeatRoute || 'Zone Market Beat'
      }
    });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// In-memory cache for fast nearby shops lookups (15-second TTL)
const shopsCache = new Map();
exports.clearShopsCache = () => shopsCache.clear();

// 3–10. SHOPS & CUSTOMER 360 & BEAT (Modules 3-10)
// ======================================================
exports.getShops = async (req, res, next) => {
  try {
    const { search, category, zone, lat, lng, includeD2c } = req.query;

    // Fast-path in-memory cache check
    const cacheKey = `${search || ''}_${category || ''}_${includeD2c || ''}_${lat ? parseFloat(lat).toFixed(3) : ''}_${lng ? parseFloat(lng).toFixed(3) : ''}`;
    const cachedEntry = shopsCache.get(cacheKey);
    if (cachedEntry && (Date.now() - cachedEntry.timestamp < 15000)) {
      return res.json({ success: true, data: cachedEntry.data, cached: true });
    }

    const query = { isActive: { $ne: false } };

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { address: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } }
      ];
    }
    if (category) {
      query.classification = String(category).toUpperCase();
    } else if (includeD2c !== 'true') {
      // Exclude D2C individual consumer bill entries from retail store beat lists by default
      query.classification = { $ne: 'D2C' };
    }

    const StoreModel = mongoose.model('Store');
    const rawStores = await StoreModel.find(query)
      .select('name ownerName phone address city state pincode gstNumber gstLegalName gstAddress gstCity gstState gstPincode classification latitude longitude isLocationVerified locationStatus dealerId revisitDate createdAt locationCapturedAt')
      .populate('dealerId', 'companyName name phone city zone')
      .sort({ updatedAt: -1 })
      .limit(2000)
      .lean();

    // Deduplicate near-identical store names (e.g. Thawa mart vs THAWA MART, Sai Maharaja 1 vs 2), keeping the record with stock/invoices first
    const normShopKey = (s) => {
      const cleaned = String(s || '')
        .toLowerCase()
        .replace(/\b(super\s*market|supermarket|mart|store|stores|shop|shops|bazaar|mini|chennai)\b/g, '')
        .replace(/[^a-z0-9]/g, '');
      const noDigits = cleaned.replace(/\d+$/, '');
      return noDigits.length >= 4 ? noDigits : cleaned;
    };

    const groupedByKey = new Map();
    for (const st of rawStores) {
      const k = normShopKey(st.name) || String(st.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') || String(st._id);
      if (!groupedByKey.has(k)) groupedByKey.set(k, []);
      groupedByKey.get(k).push(st);
    }

    const dupStoreIds = [];
    for (const list of groupedByKey.values()) {
      if (list.length > 1) {
        for (const st of list) dupStoreIds.push(st._id);
      }
    }

    const ssMap = new Map();
    const invMap = new Map();
    if (dupStoreIds.length > 0) {
      const StoreStockModel = mongoose.model('StoreStock');
      const InvoiceModel = mongoose.model('Invoice');
      const [ssAgg, invAgg] = await Promise.all([
        StoreStockModel.aggregate([
          { $match: { storeId: { $in: dupStoreIds } } },
          { $group: { _id: '$storeId', skus: { $sum: 1 }, units: { $sum: '$currentStock' } } }
        ]),
        InvoiceModel.aggregate([
          { $match: { storeId: { $in: dupStoreIds }, status: { $nin: ['CANCELLED', 'INVALID', 'DELETED'] } } },
          { $group: { _id: '$storeId', count: { $sum: 1 } } }
        ])
      ]);
      for (const x of ssAgg) ssMap.set(String(x._id), x);
      for (const x of invAgg) invMap.set(String(x._id), x.count);
    }

    const shopScore = (st) => {
      const id = String(st._id);
      const ss = ssMap.get(id);
      const invCount = invMap.get(id) || 0;
      return (
        (ss && ss.units > 0 ? 100000 : 0) +
        (ss ? ss.skus * 1000 : 0) +
        invCount * 5000 +
        (st.latitude != null && st.longitude != null ? 100 : 0) +
        (st.isLocationVerified ? 50 : 0) +
        (st.gstNumber ? 20 : 0) +
        (st.phone && !String(st.phone).includes('9840000000') ? 10 : 0) +
        (st.address ? 5 : 0)
      );
    };

    let stores = [];
    for (const list of groupedByKey.values()) {
      if (list.length === 1) {
        stores.push(list[0]);
        continue;
      }
      list.sort((a, b) => shopScore(b) - shopScore(a));
      const best = { ...list[0] };
      if ((best.latitude == null || best.longitude == null)) {
        const withGps = list.find(s => s.latitude != null && s.longitude != null);
        if (withGps) {
          best.latitude = withGps.latitude;
          best.longitude = withGps.longitude;
          best.isLocationVerified = withGps.isLocationVerified;
          best.locationStatus = withGps.locationStatus;
        }
      }
      stores.push(best);
    }

    // If salesperson GPS coordinates are provided, compute distance in meters and sort by proximity
    if (lat && lng) {
      const userLat = parseFloat(lat);
      const userLng = parseFloat(lng);

      const toRad = (value) => (value * Math.PI) / 180;
      const R = 6371000; // Earth radius in meters

      stores = stores.map(store => {
        const sObj = { ...store };
        if (sObj.latitude != null && sObj.longitude != null) {
          const dLat = toRad(sObj.latitude - userLat);
          const dLon = toRad(sObj.longitude - userLng);
          const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(userLat)) * Math.cos(toRad(sObj.latitude)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
          const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          sObj.distanceMeters = Math.round(R * c);
        } else {
          sObj.distanceMeters = null;
        }
        return sObj;
      });

      // Sort nearby first
      stores.sort((a, b) => {
        if (a.distanceMeters !== null && b.distanceMeters !== null) {
          return a.distanceMeters - b.distanceMeters;
        }
        if (a.distanceMeters !== null) return -1;
        if (b.distanceMeters !== null) return 1;
        return 0;
      });
    }

    stores = stores.map((store) => {
      const sObj = { ...store };
      sObj.category = sObj.classification || 'RETAIL';
      sObj.hasCoordinates = sObj.latitude != null && sObj.longitude != null;
      const rawDealer = (sObj.dealerId && typeof sObj.dealerId === 'object') ? sObj.dealerId : null;
      if (rawDealer) {
        sObj.dealer = {
          id: String(rawDealer._id || rawDealer.id),
          _id: rawDealer._id || rawDealer.id,
          companyName: rawDealer.companyName || rawDealer.name || '',
          phone: rawDealer.phone || '',
          city: rawDealer.city || '',
          zone: rawDealer.zone || ''
        };
        sObj.dealerId = String(rawDealer._id || rawDealer.id);
      } else {
        sObj.dealer = null;
      }
      return sObj;
    });

    // Save in cache (cap at 100 entries)
    shopsCache.set(cacheKey, { timestamp: Date.now(), data: stores });
    if (shopsCache.size > 100) {
      const firstKey = shopsCache.keys().next().value;
      shopsCache.delete(firstKey);
    }

    res.json({ success: true, data: stores });
  } catch (error) {
    next(error);
  }
};

exports.getShopById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const StoreModel = mongoose.model('Store');
    let store = null;
    try {
      store = await StoreModel.findById(id).populate('dealer', 'companyName phone');
    } catch (e) { }

    if (!store) {
      try {
        store = await prisma.store.findUnique({ where: { id } });
      } catch (e) { }
    }

    if (!store) {
      try {
        store = await prisma.lead.findUnique({ where: { id } });
      } catch (e) { }
    }

    if (!store) {
      return res.status(404).json({ success: false, message: 'Shop not found' });
    }

    res.json({ success: true, data: store });
  } catch (error) {
    next(error);
  }
};

// Verify & capture live GPS coordinates on an existing billed / unverified store (prevents duplicate store creation)
exports.verifyShopGps = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid store ID' });
    }

    const { latitude, longitude, address, city, state, pincode, phone, gstNumber, locationName } = req.body;
    const parsedLat = parseFloat(latitude);
    const parsedLng = parseFloat(longitude);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || (parsedLat === 0 && parsedLng === 0)) {
      return res.status(400).json({ success: false, message: 'Valid live GPS latitude and longitude are required' });
    }

    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    store.latitude = parsedLat;
    store.longitude = parsedLng;
    store.isLocationVerified = true;
    store.locationStatus = 'VERIFIED';
    store.locationCapturedAt = new Date();
    store.locationCapturedBy = req.user?.id || req.user?._id;
    if (locationName) store.locationName = locationName;
    if (address && (!store.address || /^not provided|na|nil|-$/i.test(store.address.trim()))) {
      store.address = String(address).trim();
    }
    if (city && !store.city) store.city = String(city).trim();
    if (state && !store.state) store.state = String(state).trim();
    if (pincode && !store.pincode) store.pincode = String(pincode).trim();
    if (phone && (!store.phone || /^0+$|9840000000/.test(String(store.phone).trim()))) {
      store.phone = String(phone).trim();
    }
    if (gstNumber && !store.gstNumber) {
      store.gstNumber = String(gstNumber).trim().toUpperCase();
    }
    await store.save();

    let assignedBeat = null;
    if (!store.primaryBeatId) {
      try {
        const { assignBeatByLocationAndNearestShop } = require('./beat.controller');
        const assignResult = await assignBeatByLocationAndNearestShop(store);
        if (assignResult?.assigned && assignResult.beat) assignedBeat = assignResult.beat;
      } catch (_) {}
    }

    shopsCache.clear();

    const obj = store.toObject ? store.toObject() : { ...store };
    obj.id = String(obj._id);
    res.json({
      success: true,
      message: `Live GPS verified for "${store.name}"`,
      data: obj,
      assignedBeat
    });
  } catch (error) {
    next(error);
  }
};

exports.registerShopLead = async (req, res, next) => {
  try {
    const {
      name, ownerName, phone, address, city, state, pincode,
      gstNumber, gstLegalName, gstAddress, gstCity, gstState, gstPincode,
      dealerId, category = 'RETAIL', latitude, longitude, locationName, googlePlaceId
    } = req.body;

    if (!name || !phone || !address) {
      return res.status(400).json({ success: false, message: 'Shop name, phone, and address are required' });
    }

    // Only assign dealer if explicitly selected and valid; otherwise store remains Direct / Unassigned
    let targetDealerId = (dealerId && mongoose.Types.ObjectId.isValid(dealerId)) ? dealerId : undefined;

    const StoreModel = mongoose.model('Store');

    // Prevent duplicate store creation by salesperson (normalized name + trailing digit check + phone match)
    const normKey = (s) => {
      const cleaned = String(s || '')
        .toLowerCase()
        .replace(/\b(super\s*market|supermarket|mart|store|stores|shop|shops|bazaar|mini|chennai)\b/g, '')
        .replace(/[^a-z0-9]/g, '');
      const noDigits = cleaned.replace(/\d+$/, '');
      return noDigits.length >= 4 ? noDigits : cleaned;
    };
    const normPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
    const targetKey = normKey(name) || String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
    const targetPhone = normPhone(phone);
    const activeStores = await StoreModel.find({ isActive: { $ne: false } })
      .select('name ownerName city address phone latitude longitude isLocationVerified locationStatus classification')
      .lean();
    const duplicateStore = activeStores.find(st => {
      const k = normKey(st.name) || String(st.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (k && targetKey && k === targetKey) return true;
      const p = normPhone(st.phone);
      if (targetPhone && targetPhone.length === 10 && targetPhone !== '9840000000' && p === targetPhone) {
        return st.classification !== 'D2C';
      }
      return false;
    });
    if (duplicateStore) {
      return res.status(409).json({
        success: false,
        message: `Shop "${duplicateStore.name}" already exists. Please select it from the list (or verify its GPS) instead of registering a duplicate.`,
        existingStore: duplicateStore
      });
    }

    const parsedLat = latitude !== undefined && latitude !== null && latitude !== '' ? parseFloat(latitude) : NaN;
    const parsedLng = longitude !== undefined && longitude !== null && longitude !== '' ? parseFloat(longitude) : NaN;
    const hasValidCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng) && !(parsedLat === 0 && parsedLng === 0);

    const resolvedClassification = ['RETAIL', 'KIRANA', 'DEALER', 'D2C'].includes(String(category).toUpperCase())
      ? String(category).toUpperCase()
      : 'RETAIL';
    const newStore = await StoreModel.create({
      name: String(name).trim(),
      ownerName: ownerName || name,
      phone,
      address,
      city: city || undefined,
      state: state ? String(state).trim() : (gstState ? String(gstState).trim() : undefined),
      pincode: pincode || undefined,
      gstNumber: gstNumber ? String(gstNumber).trim().toUpperCase() : undefined,
      gstLegalName: gstLegalName ? String(gstLegalName).trim() : undefined,
      gstAddress: gstAddress ? String(gstAddress).trim() : undefined,
      gstCity: gstCity ? String(gstCity).trim() : undefined,
      gstState: gstState ? String(gstState).trim() : undefined,
      gstPincode: gstPincode ? String(gstPincode).trim() : undefined,
      dealerId: targetDealerId,
      classification: resolvedClassification,
      latitude: hasValidCoords ? parsedLat : undefined,
      longitude: hasValidCoords ? parsedLng : undefined,
      isLocationVerified: hasValidCoords,
      locationStatus: hasValidCoords ? 'VERIFIED' : 'PENDING_COORDINATES',
      locationCapturedAt: hasValidCoords ? new Date() : undefined,
      locationCapturedBy: hasValidCoords ? (req.user?.id || req.user?._id) : undefined,
      locationName: locationName || undefined,
      googlePlaceId: googlePlaceId || undefined
    });

    // Auto-assign Beat based on Location (Polygon / Radius) & Nearest Existing Shop
    let assignedBeat = null;
    try {
      const { assignBeatByLocationAndNearestShop } = require('./beat.controller');
      const assignResult = await assignBeatByLocationAndNearestShop(newStore);
      if (assignResult?.assigned && assignResult.beat) {
        assignedBeat = assignResult.beat;
      }
    } catch (beatErr) {
      console.warn('Auto-assign beat on shop registration failed:', beatErr.message);
    }

    // Invalidate cached shops so newly registered shop shows up immediately
    shopsCache.clear();

    // Notify Admin of New Store Registration
    notifyAdminOfSalesAction({
      actionType: 'NEW_STORE_LEAD',
      title: `New Retail Store: ${name}`,
      message: `${req.user.name || 'Sales Officer'} registered a new store "${name}" (${ownerName || name}, ${phone}) at ${city || address}.`,
      salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
      store: { id: newStore._id, name, phone, address, city },
      details:
        `• *Store Name:* ${name}
• *Contact / Owner:* ${ownerName || name} (${phone})
• *Address:* ${address}${city ? `, ${city}` : ''}
• *Category:* ${category || 'RETAIL'}
${gstNumber ? `• *GSTIN:* ${gstNumber}\n` : ''}• *Registered By:* ${req.user.name || 'Sales Representative'}
• *Status:* PENDING ONBOARDING VERIFICATION`,
      metadata: {
        storeId: newStore._id,
        storeName: name,
        ownerName,
        phone,
        city
      },
      targetUrl: 'https://crm.mansarafoods.com/admin/retail-stores'
    }).catch(err => console.warn('New store notification failed:', err.message));

    res.status(201).json({
      success: true,
      message: assignedBeat
        ? `Shop registered and auto-assigned to ${assignedBeat.name}`
        : 'Shop registered successfully',
      data: newStore,
      assignedBeat
    });
  } catch (error) {
    next(error);
  }
};

exports.getCustomer360 = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null' || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Valid Store ID is required' });
    }
    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id).populate('dealer');
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    let storeObjectId = id;
    try {
      if (mongoose.Types.ObjectId.isValid(id)) {
        storeObjectId = new mongoose.Types.ObjectId(id);
      }
    } catch (e) { }

    const storeQuery = { $or: [{ storeId: id }, { storeId: storeObjectId }] };

    // Previous visits
    const { data: previousVisits } = await prisma.visit.findMany({
      where: { storeId: id },
      orderBy: { createdAt: 'desc' },
      take: 10
    });

    // Invoices and outstanding balance (match by storeId, or by customerName/customerPhone when storeId is unset)
    const InvoiceModel = mongoose.model('Invoice');
    const invoiceOrFilters = [{ storeId: id }, { storeId: storeObjectId }];
    if (store.name) {
      const escapedName = String(store.name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      invoiceOrFilters.push({
        $and: [
          { $or: [{ storeId: null }, { storeId: { $exists: false } }] },
          { customerName: new RegExp(`^${escapedName}$`, 'i') }
        ]
      });
    }
    if (store.phone) {
      const cleanDigits = String(store.phone).replace(/\D/g, '').slice(-10);
      if (cleanDigits.length >= 8) {
        invoiceOrFilters.push({
          $and: [
            { $or: [{ storeId: null }, { storeId: { $exists: false } }] },
            { customerPhone: new RegExp(`${cleanDigits}$`) }
          ]
        });
      }
    }
    const invoices = await InvoiceModel.find({ $or: invoiceOrFilters }).sort({ createdAt: -1 }).limit(50);
    const outstandingInvoices = invoices.filter(inv => inv.status === 'OPEN');
    const totalOutstanding = outstandingInvoices.reduce((acc, inv) => acc + (parseFloat(inv.totalAmount) || 0), 0);

    // Invoice items for stock analysis
    const InvoiceItemModel = mongoose.model('InvoiceItem');
    const invoiceIds = invoices.map(i => i._id);
    const invoiceItems = await InvoiceItemModel.find({ invoiceId: { $in: invoiceIds } }).populate('productId');

    // Field Orders for this store (Secondary Sales Bookings)
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const fieldOrders = await FieldOrderModel.find(storeQuery).sort({ createdAt: -1 });

    // Stock Transfers for this store (Deliveries from Dealer/Company)
    let stockTransfers = [];
    let transferItems = [];
    try {
      const StockTransferModel = mongoose.model('StockTransfer');
      const StockTransferItemModel = mongoose.model('StockTransferItem');
      stockTransfers = await StockTransferModel.find(storeQuery).sort({ createdAt: -1 });
      const transferIds = stockTransfers.map(st => st._id);
      transferItems = await StockTransferItemModel.find({ transferId: { $in: transferIds } }).populate('productId');
    } catch (e) {
      console.warn('Error fetching stock transfers in getCustomer360:', e.message);
    }

    // Pending follow-ups
    const { data: followUps } = await prisma.followUp.findMany({
      where: { storeId: id, status: 'PENDING' },
      orderBy: { dueDate: 'asc' }
    });

    // Customer-specific margins
    const { data: customMargins } = await prisma.margin.findMany({
      where: { storeId: id }
    });

    // --- Compute Stock & Billing Status Breakdown ---
    const activeInvoices = invoices.filter(inv => inv.status !== 'CANCELLED');
    let billedStockQty = 0;
    let billedAmount = 0;
    const productMap = {};

    for (const inv of activeInvoices) {
      billedAmount += (parseFloat(inv.totalAmount) || 0);
    }

    for (const item of invoiceItems) {
      const qty = Number(item.quantity) || 0;
      billedStockQty += qty;
      const pId = item.productId?._id ? String(item.productId._id) : (item.productId ? String(item.productId) : 'item');
      const pName = item.productId?.name || item.name || 'Product SKU';
      const price = Number(item.unitPrice || item.sellingPrice) || 0;
      if (!productMap[pId]) {
        productMap[pId] = {
          productId: pId,
          productName: pName,
          unit: item.unit || 'PCS',
          price,
          suppliedStock: 0,
          billedStock: 0,
          unbilledStock: 0,
          billedAmount: 0,
          unbilledAmount: 0
        };
      }
      productMap[pId].billedStock += qty;
      productMap[pId].billedAmount += (Number(item.lineTotal) || (qty * price));
    }

    // Unbilled stock: field orders without invoice or with status in PENDING / APPROVED / DELIVERED without invoice
    const unbilledOrders = fieldOrders.filter(o => !o.invoiceId && o.status !== 'CANCELLED');
    let unbilledStockQty = 0;
    let unbilledAmount = 0;

    for (const order of unbilledOrders) {
      unbilledAmount += (parseFloat(order.totalAmount) || 0);
      for (const item of (order.items || [])) {
        const qty = Number(item.quantity) || 0;
        unbilledStockQty += qty;
        const pId = item.productId ? String(item.productId) : (item.productName || 'item');
        const pName = item.productName || 'Product SKU';
        const price = Number(item.price || item.unitPrice) || 0;
        if (!productMap[pId]) {
          productMap[pId] = {
            productId: pId,
            productName: pName,
            unit: 'PCS',
            price,
            suppliedStock: 0,
            billedStock: 0,
            unbilledStock: 0,
            billedAmount: 0,
            unbilledAmount: 0
          };
        }
        productMap[pId].unbilledStock += qty;
        productMap[pId].unbilledAmount += (Number(item.lineTotal) || (qty * price));
      }
    }

    // Stock Transfers delivered to store
    let transferStockQty = 0;
    for (const item of transferItems) {
      const qty = Number(item.quantity) || 0;
      transferStockQty += qty;
      const pId = item.productId?._id ? String(item.productId._id) : (item.productId ? String(item.productId) : 'item');
      const pName = item.productId?.name || item.productName || 'Product SKU';
      const price = Number(item.unitPrice || item.sellingPrice) || 0;
      if (!productMap[pId]) {
        productMap[pId] = {
          productId: pId,
          productName: pName,
          unit: item.unit || 'PCS',
          price,
          suppliedStock: 0,
          billedStock: 0,
          unbilledStock: 0,
          billedAmount: 0,
          unbilledAmount: 0
        };
      }
      productMap[pId].suppliedStock += qty;
    }

    // Merge persisted StoreStock records (e.g. from Excel import, Admin Stores, or Field Stock Updates)
    let storeStockQty = 0;
    const explicitStoreStockIds = new Set();
    try {
      const StoreStockModel = mongoose.model('StoreStock');
      const storeStocks = await StoreStockModel.find(storeQuery).populate('productId', 'name sku mrp price unit').lean();
      for (const ss of storeStocks) {
        const qty = Math.max(0, Number(ss.currentStock) || 0);
        const pId = ss.productId?._id ? String(ss.productId._id) : String(ss.productId);
        explicitStoreStockIds.add(pId);
        storeStockQty += qty;
        const pName = ss.productId?.name || 'Product SKU';
        const price = Number(ss.productId?.mrp || ss.productId?.price) || 0;
        if (!productMap[pId]) {
          if (qty <= 0) continue;
          productMap[pId] = {
            productId: pId,
            productName: pName,
            unit: ss.productId?.unit || 'PCS',
            price,
            suppliedStock: qty,
            billedStock: qty,
            unbilledStock: 0,
            billedAmount: qty * price,
            unbilledAmount: 0
          };
        } else {
          productMap[pId].suppliedStock = qty;
          if (productMap[pId].billedStock === 0 && productMap[pId].unbilledStock === 0 && qty > 0) {
            productMap[pId].billedStock = qty;
          }
        }
      }
    } catch (e) {
      console.warn('Error fetching StoreStock in getCustomer360:', e.message);
    }

    // Fallback: merge legacy store.stockConfig entries if not present in StoreStock
    if (Array.isArray(store.stockConfig) && store.stockConfig.length > 0) {
      for (const sc of store.stockConfig) {
        const pId = sc.productId ? String(sc.productId) : '';
        if (!pId || explicitStoreStockIds.has(pId)) continue;
        const qty = Math.max(0, Number(sc.currentStock ?? sc.assignedStock) || 0);
        if (qty <= 0) continue;
        const price = Number(sc.price) || 0;
        if (!productMap[pId]) {
          productMap[pId] = {
            productId: pId,
            productName: sc.productName || 'Product SKU',
            unit: 'PCS',
            price,
            suppliedStock: qty,
            billedStock: qty,
            unbilledStock: 0,
            billedAmount: qty * price,
            unbilledAmount: 0
          };
        } else {
          productMap[pId].suppliedStock = Math.max(productMap[pId].suppliedStock, qty);
        }
      }
    }

    // Total on-hand / supplied stock at store
    let totalStock = 0;
    for (const k in productMap) {
      const p = productMap[k];
      if (!explicitStoreStockIds.has(k) && p.suppliedStock < (p.billedStock + p.unbilledStock)) {
        p.suppliedStock = p.billedStock + p.unbilledStock;
      }
      p.currentStock = p.suppliedStock;
      totalStock += (Number(p.currentStock) || 0);
    }

    const stockSummary = {
      currentStock: totalStock,
      billedStock: billedStockQty,
      unbilledStock: unbilledStockQty,
      billedAmount: Math.round(billedAmount * 100) / 100,
      unbilledAmount: Math.round(unbilledAmount * 100) / 100,
      totalStockValue: Math.round((billedAmount + unbilledAmount) * 100) / 100,
      unbilledOrdersCount: unbilledOrders.length,
      billedInvoicesCount: activeInvoices.length,
      productsBreakdown: Object.values(productMap),
      unbilledOrders: unbilledOrders.map(o => ({
        id: o._id,
        orderNumber: o.orderNumber,
        totalAmount: o.totalAmount,
        createdAt: o.createdAt,
        status: o.status,
        itemsCount: (o.items || []).length
      })),
      billedInvoices: activeInvoices.map(inv => ({
        id: inv._id,
        invoiceNumber: inv.invoiceNumber,
        totalAmount: inv.totalAmount,
        status: inv.status,
        createdAt: inv.createdAt
      }))
    };

    res.json({
      success: true,
      data: {
        store,
        totalOutstanding,
        outstandingInvoices,
        invoices,
        fieldOrders,
        stockSummary,
        previousVisits,
        followUps,
        customMargins
      }
    });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// 10. COMPETITOR INTELLIGENCE (Module 10)
// ======================================================
exports.recordCompetitorIntel = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { storeId, storeName, competitorBrand, productName, packSize, mrp, retailerPrice, schemes, customerFeedback, photos } = req.body;

    if (!competitorBrand || !productName) {
      return res.status(400).json({ success: false, message: 'Competitor brand and product name are required' });
    }

    const intel = await prisma.competitorIntel.create({
      data: {
        salespersonId: userId,
        storeId: storeId || null,
        storeName: storeName || '',
        competitorBrand,
        productName,
        packSize,
        mrp: mrp ? parseFloat(mrp) : 0,
        retailerPrice: retailerPrice ? parseFloat(retailerPrice) : 0,
        schemes,
        customerFeedback,
        photos: photos || []
      }
    });

    // Notify Admin of Competitor Observation
    try {
      notifyAdminOfSalesAction({
        actionType: 'COMPETITOR_INTEL',
        title: `Competitor Intel: ${competitorBrand} - ${productName}`,
        message: `${req.user.name || 'Sales Officer'} logged competitor observations (${competitorBrand}) at ${storeName || 'store'}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: storeId, name: storeName },
        details:
          `• *Competitor Brand:* ${competitorBrand}
• *Product:* ${productName} (${packSize || 'Standard pack'})
• *Competitor MRP:* ₹${mrp || 0} (Retailer Price: ₹${retailerPrice || 0})
• *Store:* ${storeName || 'Field Store'}
${schemes ? `• *Competitor Schemes:* ${schemes}\n` : ''}${customerFeedback ? `• *Feedback:* ${customerFeedback}\n` : ''}`,
        metadata: {
          intelId: intel?.id,
          storeId,
          storeName,
          competitorBrand
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/store-visits'
      }).catch(err => console.warn('Competitor intel notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    res.status(201).json({ success: true, message: 'Competitor intel saved successfully', data: intel });
  } catch (error) {
    next(error);
  }
};

exports.getCompetitorIntel = async (req, res, next) => {
  try {
    const { data: intelList } = await prisma.competitorIntel.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    res.json({ success: true, data: intelList });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// 11–17. PRODUCT CATALOGUE, PRICE SIMULATOR & SCHEMES
// ======================================================
exports.getCatalogue = async (req, res, next) => {
  try {
    const ProductModel = mongoose.model('Product');
    const CategoryModel = mongoose.model('Category');

    const products = await ProductModel.find({ isActive: true }).populate('category').sort({ name: 1 });
    const categories = await CategoryModel.find({}).sort({ name: 1 });

    res.json({
      success: true,
      data: { products, categories }
    });
  } catch (error) {
    next(error);
  }
};

exports.simulatePrice = async (req, res, next) => {
  try {
    const { productId, storeId, discountPercent = 0, marginPercent = 10, quantity = 1 } = req.body;

    const ProductModel = mongoose.model('Product');
    const product = await ProductModel.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const mrp = parseFloat(product.mrp || 0);
    const disc = parseFloat(discountPercent || 0);
    const marg = parseFloat(marginPercent || 10);
    const qty = parseInt(quantity || 1, 10);

    const retailerPrice = mrp * (1 - (marg / 100));
    const effectivePrice = retailerPrice * (1 - (disc / 100));
    const orderValue = effectivePrice * qty;
    const baseCost = parseFloat(product.costPrice || (mrp * 0.55));
    const estimatedProfit = (effectivePrice - baseCost) * qty;

    res.json({
      success: true,
      data: {
        product: { id: product._id, name: product.name, mrp },
        discountPercent: disc,
        marginPercent: marg,
        quantity: qty,
        unitSellingPrice: Math.round(effectivePrice * 100) / 100,
        orderValue: Math.round(orderValue * 100) / 100,
        estimatedProfit: Math.round(estimatedProfit * 100) / 100
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.requestMarginApproval = async (req, res, next) => {
  try {
    const { dealerId, storeId, productId, proposedMarginPercent, remarks } = req.body;

    if (!proposedMarginPercent) {
      return res.status(400).json({ success: false, message: 'Proposed margin percent is required' });
    }

    const MarginModel = mongoose.model('Margin');
    const marginRecord = await MarginModel.create({
      dealerId: dealerId || null,
      storeId: storeId || null,
      productId: productId || null,
      salespersonId: req.user.id,
      marginPercent: parseFloat(proposedMarginPercent),
      approvalNotes: remarks || '',
      isDefault: false,
      status: 'PROPOSED'
    });

    // Notify Admin of Margin Approval Request
    try {
      const StoreModel = mongoose.model('Store');
      const storeDoc = storeId ? await StoreModel.findById(storeId) : null;
      notifyAdminOfSalesAction({
        actionType: 'MARGIN_REQUEST',
        title: `Margin Discount Request: ${proposedMarginPercent}%`,
        message: `${req.user.name || 'Sales Officer'} requested ${proposedMarginPercent}% margin for ${storeDoc?.name || 'store'}. Reason: ${remarks || 'Special deal discount'}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: storeDoc?._id || storeId, name: storeDoc?.name, phone: storeDoc?.phone, address: storeDoc?.address, city: storeDoc?.city },
        details:
          `• *Requested Margin:* ${proposedMarginPercent}%
• *Store:* ${storeDoc?.name || 'Store'} (${storeDoc?.phone || 'N/A'})
• *Remarks / Justification:* ${remarks || 'Competitive pricing / bulk deal'}
• *Status:* PENDING ADMIN APPROVAL`,
        metadata: {
          marginRequestId: marginRecord._id,
          storeId: storeDoc?._id || storeId,
          storeName: storeDoc?.name,
          proposedMarginPercent
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/approvals'
      }).catch(err => console.warn('Margin request notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    res.status(201).json({
      success: true,
      message: 'Margin approval request submitted to admin',
      data: marginRecord
    });
  } catch (error) {
    next(error);
  }
};

exports.getActiveSchemes = async (req, res, next) => {
  try {
    const schemes = [
      {
        id: 'SCHEME-01',
        title: 'Festival Sparkle 10+1 Free',
        description: 'Buy 10 cartons of any Premium Cookies / Snacks and get 1 carton absolutely free!',
        minCartons: 10,
        freeCartons: 1,
        validUntil: '2026-12-31',
        applicableCategory: 'ALL'
      },
      {
        id: 'SCHEME-02',
        title: 'Super Saver Bulk Discount',
        description: 'Extra 5% spot billing discount on all orders above ₹25,000.',
        minOrderValue: 25000,
        extraDiscountPercent: 5,
        validUntil: '2026-11-30',
        applicableCategory: 'ALL'
      },
      {
        id: 'SCHEME-03',
        title: 'New Retailer Placement Bonus',
        description: 'First order bonus: Free premium counter display stand with orders above ₹5,000.',
        minOrderValue: 5000,
        freebie: 'Acrylic Counter Showcase Stand',
        validUntil: '2026-12-31',
        applicableCategory: 'NEW_ACQUISITION'
      }
    ];

    res.json({ success: true, data: schemes });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// 18–23. ORDERS, QUOTATIONS, AMENDMENTS & RETURNS
// ======================================================
exports.createSalesOrder = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { storeId, dealerId, items, paymentMethod = 'NONE', notes } = req.body;

    if (!items || !items.length) {
      return res.status(400).json({ success: false, message: 'Order must contain at least one item' });
    }

    const UserModel = mongoose.model('User');
    const user = await UserModel.findById(userId).select('name phone email role');

    const StoreModel = mongoose.model('Store');
    const store = storeId ? await StoreModel.findById(storeId) : null;
    let targetDealerId = dealerId || store?.dealerId;

    const DealerModel = mongoose.model('Dealer');
    let dealer = null;
    if (targetDealerId && mongoose.Types.ObjectId.isValid(targetDealerId)) {
      dealer = await DealerModel.findById(targetDealerId);
    }
    // Note: Do not fallback to arbitrary dealer. If null, this is a Direct / Head Office order.
    targetDealerId = dealer?._id || undefined;

    let subtotal = 0;
    let totalMarginSavings = 0;
    const orderItems = [];

    for (const item of items) {
      const unitPrice = parseFloat(item.unitPrice || item.price) || 0;
      const qty = parseInt(item.quantity) || 1;
      const mrp = parseFloat(item.mrp || unitPrice) || unitPrice;
      const marginPct = parseFloat(item.marginPct || 0) || 0;
      const marginSavingsPerUnit = Math.max(0, mrp - unitPrice);
      const lineMarginSavings = marginSavingsPerUnit * qty;
      const lineTotal = unitPrice * qty;

      subtotal += lineTotal;
      totalMarginSavings += lineMarginSavings;

      orderItems.push({
        productId: (item.productId && mongoose.Types.ObjectId.isValid(item.productId)) ? item.productId : undefined,
        productName: item.productName || 'Product',
        quantity: qty,
        mrp,
        marginPct,
        profitMarginAmount: lineMarginSavings,
        unitPrice,
        price: unitPrice,
        lineTotal
      });
    }

    const averageMarginPct = subtotal > 0 && totalMarginSavings > 0
      ? Math.round((totalMarginSavings / (subtotal + totalMarginSavings)) * 100 * 10) / 10
      : 0;

    const orderNo = 'FSO-' + Date.now().toString().slice(-6);
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const order = await FieldOrderModel.create({
      orderNumber: orderNo,
      salespersonId: userId,
      salespersonName: user?.name || 'Sales Representative',
      salespersonPhone: user?.phone || '',
      storeId: store?._id || storeId,
      storeName: store?.name || 'Retail Outlet',
      storeOwnerName: store?.ownerName || '',
      storePhone: store?.phone || '',
      storeAddress: store?.address || '',
      dealerId: targetDealerId,
      dealerName: dealer?.companyName || '',
      items: orderItems,
      totalAmount: subtotal,
      totalMarginSavings,
      averageMarginPct,
      paymentMethod,
      notes: notes || 'Booked via Field Sales Portal',
      orderType: 'ORDER_REQUEST',
      status: 'PENDING'
    });

    // Also update active visit for this store today with this orderValue
    try {
      const VisitModel = mongoose.model('Visit');
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      await VisitModel.findOneAndUpdate(
        {
          storeId: store?._id || storeId,
          salespersonId: userId,
          checkInTime: { $gte: todayStart }
        },
        {
          $inc: { orderValue: subtotal },
          $set: { outcome: `Order request ${orderNo} submitted (₹${subtotal.toFixed(2)})` }
        }
      );
    } catch (e) {
      console.warn('Could not update visit orderValue:', e.message);
    }

    // Notify Admin (In-App Notification Center & WhatsApp)
    const itemsPreview = orderItems.slice(0, 3).map(i => `• ${i.productName} (${i.quantity} units @ ₹${i.unitPrice})`).join('\n') + (orderItems.length > 3 ? `\n...and ${orderItems.length - 3} more SKU(s)` : '');
    notifyAdminOfSalesAction({
      actionType: 'ORDER_REQUEST',
      title: `New Order Request: #${orderNo}`,
      message: `${user?.name || 'Sales Officer'} requested an order for ${store?.name || 'Retail Store'} worth ₹${subtotal.toFixed(2)} (${orderItems.length} SKUs, ₹${totalMarginSavings.toFixed(2)} retailer margin).`,
      salesperson: { id: userId, name: user?.name, phone: user?.phone },
      store: { id: store?._id || storeId, name: store?.name, phone: store?.phone, address: store?.address, city: store?.city },
      details:
        `• *Order No:* #${orderNo}
• *Store:* ${store?.name || 'Retail Store'} (${store?.phone || 'No phone'})
• *Items:* ${orderItems.length} SKUs (${orderItems.reduce((acc, i) => acc + (i.quantity || 1), 0)} total units)
${itemsPreview}
• *Total Order Value:* ₹${subtotal.toFixed(2)}
• *Retailer Margin Savings:* ₹${totalMarginSavings.toFixed(2)} (${averageMarginPct}% avg)
• *Status:* PENDING ADMIN APPROVAL`,
      metadata: {
        fieldOrderId: order._id,
        orderNumber: orderNo,
        storeId: store?._id || storeId,
        storeName: store?.name || '',
        totalAmount: subtotal,
        orderItemsCount: orderItems.length
      },
      targetUrl: 'https://crm.mansarafoods.com/admin/field-orders'
    }).catch(err => console.warn('Order request notification failed:', err.message));

    res.status(201).json({
      success: true,
      message: `Order request ${orderNo} sent to Admin successfully!`,
      data: order
    });
  } catch (error) {
    next(error);
  }
};

exports.issueFieldBill = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { storeId, orderIds, paymentMethod = 'CASH', notes, items } = req.body;

    if (!storeId) {
      return res.status(400).json({ success: false, message: 'Store ID is required to issue bill' });
    }

    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(storeId).populate('dealer');
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const InvoiceModel = mongoose.model('Invoice');
    const InvoiceItemModel = mongoose.model('InvoiceItem');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');

    let billingItems = [];
    let linkedOrders = [];

    // If orderIds provided or unbilled orders for this store
    if (orderIds && orderIds.length > 0) {
      linkedOrders = await FieldOrderModel.find({ _id: { $in: orderIds }, storeId });
    } else if (items && items.length > 0) {
      billingItems = items;
    } else {
      // Find all unbilled orders for this store
      linkedOrders = await FieldOrderModel.find({
        storeId,
        status: { $ne: 'CANCELLED' },
        $or: [{ invoiceId: null }, { invoiceId: { $exists: false } }]
      });
    }

    if (linkedOrders.length > 0) {
      for (const ord of linkedOrders) {
        for (const it of (ord.items || [])) {
          billingItems.push({
            productId: it.productId,
            productName: it.productName,
            quantity: it.quantity,
            unitPrice: it.price,
            lineTotal: it.lineTotal || (it.quantity * it.price)
          });
        }
      }
    }

    if (!billingItems || billingItems.length === 0) {
      return res.status(400).json({ success: false, message: 'No items or unbilled orders found to generate bill' });
    }

    // Calculate according to MRP-inclusive calculation logic:
    // 1. MRP is always considered GST-inclusive
    // 2. Margin amount = MRP * (marginPct / 100)
    // 3. Final Selling Price = MRP - Margin Amount
    // Rate Exclude Tax = Final Selling Price / (1 + GST% / 100)
    // GST Amount = Final Selling Price - Rate Exclude Tax
    let taxableSubtotal = 0;
    let totalGst = 0;
    let grandTotal = 0;
    const processedBillingItems = [];

    for (const bit of billingItems) {
      const q = Number(bit.quantity) || 1;
      const mrp = Number(bit.mrp || bit.unitPrice || bit.price) || 0;
      const marginPct = Number(bit.marginPct) || 0;
      const marginDiscount = mrp * (marginPct / 100);
      const finalSellingPrice = (bit.unitPrice !== undefined && bit.mrp && bit.unitPrice !== bit.mrp)
        ? Number(bit.unitPrice)
        : Math.max(0, mrp - marginDiscount);
      const gstPct = 5;
      const rateExcludeTax = finalSellingPrice / (1 + gstPct / 100);
      const unitGst = finalSellingPrice - rateExcludeTax;

      const lineTotal = Math.round((finalSellingPrice * q) * 100) / 100;
      const lineTaxable = Math.round((rateExcludeTax * q) * 100) / 100;
      const lineGst = Math.round((lineTotal - lineTaxable) * 100) / 100;

      taxableSubtotal += lineTaxable;
      totalGst += lineGst;
      grandTotal += lineTotal;

      processedBillingItems.push({
        ...bit,
        quantity: q,
        mrp,
        marginPct,
        finalSellingPrice,
        rateExcludeTax: Math.round(rateExcludeTax * 100) / 100,
        gstPercent: gstPct,
        gstAmount: lineGst,
        lineTotal
      });
    }

    taxableSubtotal = Math.round(taxableSubtotal * 100) / 100;
    totalGst = Math.round(totalGst * 100) / 100;
    grandTotal = Math.round(grandTotal * 100) / 100;

    const invoiceNo = 'INV-FS-' + Date.now().toString().slice(-6);
    const isCredit = paymentMethod === 'CREDIT';
    let dueDate = null;
    if (isCredit) {
      dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 15);
    }

    const targetDealerId = store.dealerId?._id || store.dealerId || store.dealer?._id;

    const billingReason = req.body.reason || req.body.billingReason || 'Store Re-order / Spot Sale';
    const resultStatus = isCredit ? 'PENDING_PAYMENT' : 'COLLECTED';

    const invoice = await InvoiceModel.create({
      invoiceNo,
      salespersonId: userId,
      billingReason,
      resultStatus,
      dealerId: targetDealerId,
      storeId: store._id,
      customerName: store.name,
      customerPhone: store.phone,
      customerAddress: store.address,
      customerGstAddress: store.gstAddress || store.address,
      customerGst: store.gstNumber || '',
      subtotal: taxableSubtotal,
      totalGst,
      cgst: totalGst / 2,
      sgst: totalGst / 2,
      isGstEnabled: true,
      totalAmount: grandTotal,
      status: isCredit ? 'OPEN' : 'PAID',
      notes: notes || `Spot bill issued via Field Sales Portal by ${req.user.name || 'Sales Rep'} (${billingReason})`,
      isCredit,
      dueDate,
      paidAt: isCredit ? null : new Date()
    });

    // Create InvoiceItems and optionally sync StoreStock if availableStock was provided
    const StoreStockModel = mongoose.model('StoreStock');
    let stockConfigChanged = false;
    for (const bit of processedBillingItems) {
      await InvoiceItemModel.create({
        invoiceId: invoice._id,
        productId: (bit.productId && mongoose.Types.ObjectId.isValid(bit.productId)) ? bit.productId : undefined,
        quantity: bit.quantity,
        unitPrice: bit.mrp,
        sellingPrice: bit.finalSellingPrice,
        marginPct: bit.marginPct,
        gstPercent: bit.gstPercent,
        gstAmount: bit.gstAmount,
        lineTotal: bit.lineTotal
      });

      const nextAvail = bit.availableStock !== undefined
        ? Number(bit.availableStock)
        : (processedBillingItems.length === 1 && req.body.availableStock !== undefined ? Number(req.body.availableStock) : undefined);

      if (nextAvail !== undefined && !Number.isNaN(nextAvail) && bit.productId && mongoose.Types.ObjectId.isValid(bit.productId)) {
        const clampedAvail = Math.max(0, Math.round(nextAvail));
        let ss = await StoreStockModel.findOne({ storeId: store._id, productId: bit.productId });
        const prevQty = ss ? (Number(ss.currentStock) || 0) : 0;
        if (ss) {
          ss.currentStock = clampedAvail;
          ss.updatedBy = userId;
          ss.lastAuditAt = new Date();
          ss.history.push({
            action: 'SALE_UPDATE',
            quantityChanged: clampedAvail - prevQty,
            previousStock: prevQty,
            newStock: clampedAvail,
            notes: `Sold ${bit.quantity} units via Field Bill #${invoiceNo}`,
            updatedBy: userId,
            date: new Date()
          });
          await ss.save();
        } else {
          await StoreStockModel.create({
            storeId: store._id,
            productId: bit.productId,
            currentStock: clampedAvail,
            minThreshold: 10,
            updatedBy: userId,
            lastAuditAt: new Date(),
            history: [{
              action: 'SALE_UPDATE',
              quantityChanged: clampedAvail,
              previousStock: 0,
              newStock: clampedAvail,
              notes: `Sold ${bit.quantity} units via Field Bill #${invoiceNo}`,
              updatedBy: userId,
              date: new Date()
            }]
          });
        }
        if (!store.stockConfig) store.stockConfig = [];
        const cfgIdx = store.stockConfig.findIndex(c => String(c.productId) === String(bit.productId));
        if (cfgIdx >= 0) {
          store.stockConfig[cfgIdx].currentStock = clampedAvail;
        } else {
          store.stockConfig.push({
            productId: bit.productId,
            productName: bit.productName || 'Product SKU',
            assignedStock: clampedAvail,
            currentStock: clampedAvail,
            price: bit.mrp || bit.finalSellingPrice || 0
          });
        }
        stockConfigChanged = true;
      }
    }
    if (stockConfigChanged) {
      await store.save();
    }

    // Link invoiceId to all linked orders
    if (linkedOrders.length > 0) {
      const orderIdsToUpdate = linkedOrders.map(o => o._id);
      await FieldOrderModel.updateMany(
        { _id: { $in: orderIdsToUpdate } },
        { $set: { invoiceId: invoice._id, status: 'DELIVERED' } }
      );
    }

    // Notify Admin of Field Bill Generation
    notifyAdminOfSalesAction({
      actionType: 'FIELD_INVOICE',
      title: `Field Bill Issued: #${invoiceNo}`,
      message: `${req.user.name || 'Sales Rep'} issued bill #${invoiceNo} for ${store.name} worth ₹${grandTotal.toFixed(2)} (${paymentMethod}).`,
      salesperson: { id: userId, name: req.user.name, phone: req.user.phone },
      store: { id: store._id, name: store.name, phone: store.phone, address: store.address, city: store.city },
      details:
        `• *Invoice No:* #${invoiceNo}
• *Store:* ${store.name} (${store.phone || 'N/A'})
• *Total Bill Amount:* ₹${grandTotal.toFixed(2)} (Subtotal: ₹${taxableSubtotal.toFixed(2)} + GST: ₹${totalGst.toFixed(2)})
• *Payment Mode:* ${paymentMethod} (${isCredit ? 'Pending Payment / Due 15 days' : 'Collected / Paid'})
• *Reason:* ${billingReason}`,
      metadata: {
        invoiceId: invoice._id,
        invoiceNumber: invoiceNo,
        storeId: store._id,
        storeName: store.name,
        totalAmount: grandTotal
      },
      targetUrl: 'https://crm.mansarafoods.com/admin/invoice-ledger'
    }).catch(err => console.warn('Field bill notification failed:', err.message));

    res.status(201).json({
      success: true,
      message: `Tax Invoice ${invoiceNo} issued successfully!`,
      data: invoice
    });
  } catch (error) {
    next(error);
  }
};

exports.getSalesOrders = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const orders = await FieldOrderModel.find({ salespersonId: userId })
      .populate('storeId', 'name address phone')
      .populate('dealerId', 'companyName phone')
      .sort({ createdAt: -1 });

    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
};

exports.createQuotation = async (req, res, next) => {
  try {
    const userId = req.user?.id || req.user?._id;
    const {
      customerId,
      customerName,
      customerPhone,
      customerAddress,
      customerGstAddress,
      customerGst,
      customerType,
      dealerId,
      items,
      specialTerms,
      validUntil,
      quotationNo: requestedQuotationNo,
      status = 'PENDING_APPROVAL',
      shippingCharges = 0,
      isWithGst = true,
      rawItems
    } = req.body;

    const cleanVal = (val) => (!val || val === 'undefined' || val === 'null' ? '' : String(val).trim());
    let resolvedCustomerName = cleanVal(customerName);
    let resolvedCustomerPhone = cleanVal(customerPhone);
    let resolvedCustomerAddress = cleanVal(customerAddress);
    let resolvedCustomerGstAddress = cleanVal(customerGstAddress);
    let resolvedCustomerGst = cleanVal(customerGst);

    if (customerId) {
      try {
        const StoreModel = mongoose.model('Store');
        const store = await StoreModel.findById(customerId);
        if (store) {
          if (!resolvedCustomerName) resolvedCustomerName = cleanVal(store.name);
          if (!resolvedCustomerAddress) resolvedCustomerAddress = cleanVal(store.address);
          if (!resolvedCustomerGstAddress) resolvedCustomerGstAddress = cleanVal(store.gstAddress) || resolvedCustomerAddress;
          if (!resolvedCustomerPhone) resolvedCustomerPhone = cleanVal(store.phone);
          if (!resolvedCustomerGst) resolvedCustomerGst = cleanVal(store.gstNumber);
        }
      } catch (e) { }
    }
    if (dealerId && (!resolvedCustomerName || !resolvedCustomerAddress || !resolvedCustomerPhone || !resolvedCustomerGst)) {
      try {
        const DealerModel = mongoose.model('Dealer');
        const dealer = await DealerModel.findById(dealerId);
        if (dealer) {
          if (!resolvedCustomerName) resolvedCustomerName = cleanVal(dealer.companyName || dealer.name);
          if (!resolvedCustomerAddress) resolvedCustomerAddress = cleanVal(dealer.address);
          if (!resolvedCustomerPhone) resolvedCustomerPhone = cleanVal(dealer.phone);
          if (!resolvedCustomerGst) resolvedCustomerGst = cleanVal(dealer.gstNumber);
        }
      } catch (e) { }
    }
    if (!resolvedCustomerGstAddress) resolvedCustomerGstAddress = resolvedCustomerAddress;
    if (!resolvedCustomerName) resolvedCustomerName = 'Valued Trade Partner';

    if (!items || !items.length) {
      return res.status(400).json({ success: false, message: 'At least one item is required' });
    }

    let subtotal = 0;
    const quoteItems = [];
    for (const item of items) {
      const qty = parseInt(item.quantity || item.pieces) || 1;
      const unitPrice = parseFloat(item.unitPrice || item.sellingPrice) || 0;
      const mrp = parseFloat(item.mrp || unitPrice);
      const discountPercent = parseFloat(item.discountPercent || item.marginPct || 0);
      const lineTotal = parseFloat(item.totalPrice || item.lineTotal || (qty * unitPrice));
      subtotal += lineTotal;
      quoteItems.push({
        productId: item.productId || undefined,
        productName: item.productName || item.name || 'Product',
        quantity: qty,
        pieces: item.pieces || qty,
        cartons: item.cartons || 0,
        mrp,
        unitPrice,
        discountPercent,
        taxPercent: item.taxPercent || 5,
        totalPrice: lineTotal
      });
    }

    const calcSubtotal = req.body.subtotal !== undefined ? parseFloat(req.body.subtotal) : subtotal;
    const calcDiscountTotal = req.body.discountTotal !== undefined ? parseFloat(req.body.discountTotal) : 0;
    const calcTaxTotal = req.body.taxTotal !== undefined ? parseFloat(req.body.taxTotal) : (calcSubtotal * 0.05);
    const parsedShipping = parseFloat(shippingCharges || 0);
    const calcGrandTotal = req.body.grandTotal !== undefined
      ? parseFloat(req.body.grandTotal)
      : (calcSubtotal + calcTaxTotal + parsedShipping);

    const QuotationModel = mongoose.model('Quotation');

    // Explicit edit only when quotation ID is explicitly supplied
    const explicitEditId = req.body.id || req.body.quotationId;
    let existingQuote = null;
    if (explicitEditId && mongoose.Types.ObjectId.isValid(explicitEditId)) {
      existingQuote = await QuotationModel.findById(explicitEditId);
    }

    if (existingQuote && existingQuote.status !== 'APPROVED') {
      existingQuote.customerName = resolvedCustomerName;
      existingQuote.customerPhone = resolvedCustomerPhone;
      existingQuote.customerAddress = resolvedCustomerAddress;
      existingQuote.customerGstAddress = resolvedCustomerGstAddress;
      if (resolvedCustomerGst) existingQuote.customerGst = resolvedCustomerGst;
      if (customerType) existingQuote.customerType = customerType;
      if (customerId) existingQuote.customerId = customerId;
      if (dealerId) existingQuote.dealerId = dealerId;
      existingQuote.items = quoteItems;
      if (rawItems) existingQuote.rawItems = rawItems;
      existingQuote.subtotal = calcSubtotal;
      existingQuote.discountTotal = calcDiscountTotal;
      existingQuote.taxTotal = calcTaxTotal;
      existingQuote.shippingCharges = parsedShipping;
      existingQuote.grandTotal = calcGrandTotal;
      existingQuote.isWithGst = isWithGst;
      existingQuote.specialTerms = specialTerms || existingQuote.specialTerms;
      existingQuote.status = status;
      await existingQuote.save();

      const nextQ = await getNextQuotationNumber({ commit: false });

      return res.json({
        success: true,
        message: 'Quotation updated and submitted to Admin for approval',
        data: existingQuote,
        nextQuotationNo: nextQ.quotationNo,
        nextQuotationNumber: nextQ.number
      });
    }

    // Creating a NEW Quotation:
    // Determine quotation number and guarantee uniqueness without ever overwriting another quotation
    let finalQuotationNo = requestedQuotationNo ? requestedQuotationNo.trim() : '';

    let isCollision = false;
    if (finalQuotationNo) {
      const collision = await QuotationModel.findOne({ quotationNo: finalQuotationNo });
      if (collision) {
        if (collision.status === 'PENDING_APPROVAL') {
          // If a quotation with this requested number exists and is pending approval, update it directly
          collision.customerName = resolvedCustomerName;
          collision.customerPhone = resolvedCustomerPhone;
          collision.customerAddress = resolvedCustomerAddress;
          collision.customerGstAddress = resolvedCustomerGstAddress;
          if (resolvedCustomerGst) collision.customerGst = resolvedCustomerGst;
          if (customerType) collision.customerType = customerType;
          if (customerId) collision.customerId = customerId;
          if (dealerId) collision.dealerId = dealerId;
          collision.items = quoteItems;
          if (rawItems) collision.rawItems = rawItems;
          collision.subtotal = calcSubtotal;
          collision.discountTotal = calcDiscountTotal;
          collision.taxTotal = calcTaxTotal;
          collision.shippingCharges = parsedShipping;
          collision.grandTotal = calcGrandTotal;
          collision.isWithGst = isWithGst;
          collision.specialTerms = specialTerms || collision.specialTerms;
          await collision.save();

          const assignedNum = extractTrailingNumber(finalQuotationNo);
          if (assignedNum > 0) {
            await advanceSequenceNumber({ minTarget: assignedNum, isInvoice: false }).catch(() => null);
          }
          const nextQInfo = await getNextQuotationNumber({ commit: false });

          return res.json({
            success: true,
            message: 'Quotation updated and submitted to Admin for approval',
            data: collision,
            nextQuotationNo: nextQInfo.quotationNo,
            nextQuotationNumber: nextQInfo.number
          });
        } else {
          isCollision = true;
        }
      }
    }

    if (!finalQuotationNo || finalQuotationNo.toLowerCase().includes('xxxx') || isCollision) {
      // Allocate the next sequential continuous quotation number
      const nextQ = await getNextQuotationNumber({ commit: true });
      finalQuotationNo = nextQ.quotationNo;
    } else {
      // requestedQuotationNo is valid and unused; advance sequence pointer
      const assignedNum = extractTrailingNumber(finalQuotationNo);
      if (assignedNum > 0) {
        await advanceSequenceNumber({ minTarget: assignedNum, isInvoice: false }).catch(() => null);
      }
    }

    // Guard against any race condition duplicate
    let candidate = finalQuotationNo;
    let counter = 1;
    while (await QuotationModel.findOne({ quotationNo: candidate, status: 'APPROVED' })) {
      const nextQ = await getNextQuotationNumber({ commit: true });
      candidate = nextQ.quotationNo;
      if (counter++ > 5) break;
    }
    finalQuotationNo = candidate;

    const newQuote = await QuotationModel.create({
      quotationNo: finalQuotationNo,
      salespersonId: userId || undefined,
      customerId: customerId || undefined,
      dealerId: dealerId || undefined,
      customerName: resolvedCustomerName,
      customerPhone: resolvedCustomerPhone,
      customerAddress: resolvedCustomerAddress,
      customerGstAddress: resolvedCustomerGstAddress,
      customerGst: resolvedCustomerGst,
      customerType,
      items: quoteItems,
      rawItems,
      subtotal: calcSubtotal,
      discountTotal: calcDiscountTotal,
      taxTotal: calcTaxTotal,
      shippingCharges: parsedShipping,
      grandTotal: calcGrandTotal,
      isWithGst,
      validUntil: validUntil ? new Date(validUntil) : new Date(Date.now() + 15 * 86400000),
      specialTerms,
      status: status || 'PENDING_APPROVAL'
    });

    const nextQInfo = await getNextQuotationNumber({ commit: false });

    // Notify Admin of Quotation Approval Request
    try {
      notifyAdminOfSalesAction({
        actionType: 'QUOTATION_APPROVAL',
        title: `Quotation Approval Request: ${finalQuotationNo}`,
        message: `${req.user?.name || 'Sales Officer'} submitted quotation ${finalQuotationNo} for ${resolvedCustomerName} (₹${calcGrandTotal.toLocaleString('en-IN')}) requiring admin approval.`,
        salesperson: req.user ? { id: req.user.id || req.user._id, name: req.user.name, phone: req.user.phone } : undefined,
        store: { id: customerId, name: resolvedCustomerName, phone: resolvedCustomerPhone, address: resolvedCustomerAddress },
        details:
          `• *Quotation #:* ${finalQuotationNo}
• *Customer:* ${resolvedCustomerName} (${resolvedCustomerPhone || 'N/A'})
• *Total Payable:* ₹${calcGrandTotal.toLocaleString('en-IN')}
• *Total Items:* ${quoteItems.length} products
• *Status:* PENDING ADMIN APPROVAL`,
        metadata: {
          quotationId: newQuote._id,
          quotationNo: finalQuotationNo,
          grandTotal: calcGrandTotal,
          customerName: resolvedCustomerName,
          status: 'PENDING_APPROVAL'
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/approvals'
      }).catch(err => console.warn('Quotation notification failed:', err.message));
    } catch (notifErr) { }

    res.status(201).json({
      success: true,
      message: 'Quotation submitted to Admin for approval',
      data: newQuote,
      nextQuotationNo: nextQInfo.quotationNo,
      nextQuotationNumber: nextQInfo.number
    });
  } catch (error) {
    console.error('Error creating quotation:', error);
    next(error);
  }
};

exports.getQuotations = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isSalesperson = req.user.role === 'SALESPERSON';
    const where = isSalesperson ? { salespersonId: userId } : {};
    const QuotationModel = mongoose.model('Quotation');
    const quotes = await QuotationModel.find(where)
      .populate('customerId', 'name address city state pincode phone gstNumber')
      .populate('dealerId', 'companyName name address city state pincode phone gstNumber')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: quotes });
  } catch (error) {
    next(error);
  }
};

exports.exportQuotationPdf = async (req, res, next) => {
  try {
    const { html, quotationNo, isInvoice, invoiceNo } = req.body;
    if (!html) {
      return res.status(400).json({ success: false, message: 'Quotation HTML content is required' });
    }
    const pdfBuffer = await generateInvoicePdf(html);
    res.contentType('application/pdf');
    const isInv = Boolean(isInvoice || invoiceNo || quotationNo?.startsWith('INV') || quotationNo?.includes('INV'));
    const prefix = isInv ? 'Invoice' : 'Quotation';
    const docNo = invoiceNo || quotationNo || 'Mansara';
    res.setHeader('Content-Disposition', `attachment; filename="${prefix}_${docNo}.pdf"`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Field sales quotation PDF generation failed:', error);
    next(error);
  }
};

exports.requestAmendmentOrReturn = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { referenceNo, requestType, reason, proposedChanges, storeId, orderId, invoiceId } = req.body;

    if (!referenceNo || !requestType || !reason) {
      return res.status(400).json({ success: false, message: 'Reference number, request type, and reason are required' });
    }

    const reqRecord = await prisma.orderAmendment.create({
      data: {
        referenceNo,
        salespersonId: userId,
        storeId: storeId || null,
        orderId: orderId || null,
        invoiceId: invoiceId || null,
        requestType,
        reason,
        proposedChanges: proposedChanges || {},
        status: 'PENDING'
      }
    });

    res.status(201).json({ success: true, message: `${requestType} request submitted successfully`, data: reqRecord });
  } catch (error) {
    next(error);
  }
};

exports.getAmendmentRequests = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { data: list } = await prisma.orderAmendment.findMany({
      where: { salespersonId: userId },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, data: list });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// 24–29. COLLECTIONS, FOLLOW-UPS, DAR (Modules 24-29)
// ======================================================
exports.recordPaymentCollection = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { storeId, invoiceId, amount, paymentMethod = 'CASH', paymentReference, paymentProofUrl, remarks } = req.body;

    if (!storeId || !amount) {
      return res.status(400).json({ success: false, message: 'Store ID and amount are required' });
    }

    const colAmount = parseFloat(amount);

    // Record visit log for collection
    const visit = await prisma.visit.create({
      data: {
        storeId,
        salespersonId: userId,
        visitorName: req.user.name || 'Sales Representative',
        purpose: 'Payment Collection',
        outcome: `Collected ₹${colAmount} via ${paymentMethod}`,
        paymentsCollected: colAmount,
        paymentMethod,
        paymentReference,
        paymentProofUrl,
        remarks: remarks || '',
        verified: true,
        checkInTime: new Date(),
        checkOutTime: new Date()
      }
    });

    // If linked to an invoice, deduct invoice total
    if (invoiceId) {
      const InvoiceModel = mongoose.model('Invoice');
      const inv = await InvoiceModel.findById(invoiceId);
      if (inv) {
        const remaining = Math.max(0, inv.totalAmount - colAmount);
        inv.totalAmount = remaining;
        if (remaining === 0) {
          inv.status = 'PAID';
          inv.paidAt = new Date();
        }
        await inv.save();
      }
    }

    // Notify Admin of Payment Collection
    try {
      const StoreModel = mongoose.model('Store');
      const storeDoc = storeId ? await StoreModel.findById(storeId) : null;
      notifyAdminOfSalesAction({
        actionType: 'PAYMENT_COLLECTION',
        title: `Payment Collected: ₹${colAmount.toFixed(2)}`,
        message: `${req.user.name || 'Sales Officer'} collected ₹${colAmount.toFixed(2)} (${paymentMethod}) from ${storeDoc?.name || 'store'}.`,
        salesperson: { id: req.user.id, name: req.user.name, phone: req.user.phone },
        store: { id: storeDoc?._id || storeId, name: storeDoc?.name, phone: storeDoc?.phone, address: storeDoc?.address, city: storeDoc?.city },
        details:
          `• *Amount Collected:* ₹${colAmount.toFixed(2)}
• *Store:* ${storeDoc?.name || 'Store'} (${storeDoc?.phone || 'N/A'})
• *Payment Mode:* ${paymentMethod}
${paymentReference ? `• *Reference / Cheque No:* ${paymentReference}\n` : ''}${remarks ? `• *Remarks:* ${remarks}\n` : ''}`,
        metadata: {
          collectionId: visit?.id,
          storeId: storeDoc?._id || storeId,
          storeName: storeDoc?.name,
          amount: colAmount
        },
        targetUrl: 'https://crm.mansarafoods.com/admin/collections'
      }).catch(err => console.warn('Collection notification failed:', err.message));
    } catch (e) {
      // ignore
    }

    res.status(201).json({ success: true, message: 'Payment collection logged successfully', data: visit });
  } catch (error) {
    next(error);
  }
};

exports.recordPaymentCommitment = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { storeId, storeName, invoiceId, promisedAmount, expectedDate, customerRemarks } = req.body;

    if (!storeId || !promisedAmount || !expectedDate) {
      return res.status(400).json({ success: false, message: 'Store, promised amount, and expected date are required' });
    }

    const commitment = await prisma.paymentCommitment.create({
      data: {
        salespersonId: userId,
        storeId,
        storeName: storeName || 'Retail Customer',
        invoiceId: invoiceId || null,
        promisedAmount: parseFloat(promisedAmount),
        expectedDate: new Date(expectedDate),
        customerRemarks,
        status: 'PENDING'
      }
    });

    res.status(201).json({ success: true, message: 'Payment commitment logged successfully', data: commitment });
  } catch (error) {
    next(error);
  }
};

exports.getPaymentCommitments = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { data: list } = await prisma.paymentCommitment.findMany({
      where: { salespersonId: userId },
      orderBy: { expectedDate: 'asc' }
    });
    res.json({ success: true, data: list });
  } catch (error) {
    next(error);
  }
};

const VALID_FOLLOWUP_REASONS = ['PAYMENT_COLLECTION', 'ORDER_BOOKING', 'PROPOSAL_REVIEW', 'COMPLAINT', 'GENERAL'];
const VALID_FOLLOWUP_PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'];

function parseValidFollowUpDate(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizeFollowUpReason(rawReason) {
  if (!rawReason) return 'GENERAL';
  const str = String(rawReason).trim();
  const upper = str.toUpperCase();
  if (VALID_FOLLOWUP_REASONS.includes(upper)) return upper;
  const lower = str.toLowerCase();
  if (/(payment|collect|due|cheque|credit|outstanding|balance)/.test(lower)) return 'PAYMENT_COLLECTION';
  if (/(order|book|sold|stock|replenish|revisit|restock|purchase)/.test(lower)) return 'ORDER_BOOKING';
  if (/(proposal|margin|price|quote|sample|review)/.test(lower)) return 'PROPOSAL_REVIEW';
  if (/(complaint|return|replace|damage|issue|expired)/.test(lower)) return 'COMPLAINT';
  return 'GENERAL';
}

function normalizeFollowUpPriority(rawPriority) {
  const upper = String(rawPriority || '').trim().toUpperCase();
  if (upper === 'URGENT') return 'HIGH';
  return VALID_FOLLOWUP_PRIORITIES.includes(upper) ? upper : 'MEDIUM';
}

async function upsertVisitFollowUp({ salespersonId, storeId, title, contactPerson, phone, dueDate, priority, reason, notes }) {
  const FollowUpModel = mongoose.model('FollowUp');
  const dayStart = new Date(dueDate);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dueDate);
  dayEnd.setHours(23, 59, 59, 999);

  if (storeId && mongoose.Types.ObjectId.isValid(storeId)) {
    const existing = await FollowUpModel.findOne({
      salespersonId,
      storeId,
      status: 'PENDING',
      dueDate: { $gte: dayStart, $lte: dayEnd }
    });
    if (existing) {
      if (title) existing.title = title;
      if (notes) existing.notes = notes;
      if (priority) existing.priority = normalizeFollowUpPriority(priority);
      existing.reason = normalizeFollowUpReason(reason);
      await existing.save();
      const obj = existing.toObject();
      obj.id = String(obj._id);
      return obj;
    }
  }

  const created = await FollowUpModel.create({
    salespersonId,
    storeId: storeId && mongoose.Types.ObjectId.isValid(storeId) ? storeId : null,
    title: title || 'Store Follow-up',
    contactPerson: contactPerson || '',
    phone: phone || '',
    dueDate,
    priority: normalizeFollowUpPriority(priority),
    reason: normalizeFollowUpReason(reason),
    notes: notes || '',
    status: 'PENDING'
  });
  const obj = created.toObject();
  obj.id = String(obj._id);
  return obj;
}

exports.createFollowUp = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { storeId, leadId, title, contactPerson, phone, dueDate, revisitDate, followUpDate, priority, reason, notes } = req.body;

    const effectiveDate = parseValidFollowUpDate(dueDate || revisitDate || followUpDate);
    if (!effectiveDate) {
      return res.status(400).json({ success: false, message: 'A valid due date is required' });
    }

    let storeDoc = null;
    if (storeId && mongoose.Types.ObjectId.isValid(storeId)) {
      storeDoc = await mongoose.model('Store').findById(storeId).lean();
    }

    const rawReasonStr = reason ? String(reason).trim() : '';
    const normalizedReason = normalizeFollowUpReason(rawReasonStr);
    const reasonIsCustomText = rawReasonStr && !VALID_FOLLOWUP_REASONS.includes(rawReasonStr.toUpperCase());

    const resolvedTitle = (title || '').trim()
      || (reasonIsCustomText ? rawReasonStr.slice(0, 120) : '')
      || (storeDoc?.name ? `Follow-up: ${storeDoc.name}` : '');

    if (!resolvedTitle) {
      return res.status(400).json({ success: false, message: 'Title and due date are required' });
    }

    const mergedNotes = [reasonIsCustomText && resolvedTitle !== rawReasonStr ? `Reason: ${rawReasonStr}` : '', notes || '']
      .filter(Boolean)
      .join(' | ');

    const FollowUpModel = mongoose.model('FollowUp');
    const created = await FollowUpModel.create({
      salespersonId: userId,
      storeId: storeId && mongoose.Types.ObjectId.isValid(storeId) ? storeId : null,
      leadId: leadId && mongoose.Types.ObjectId.isValid(leadId) ? leadId : null,
      title: resolvedTitle,
      contactPerson: (contactPerson || storeDoc?.ownerName || '').trim(),
      phone: (phone || storeDoc?.phone || '').trim(),
      dueDate: effectiveDate,
      priority: normalizeFollowUpPriority(priority),
      reason: normalizedReason,
      notes: mergedNotes,
      status: 'PENDING'
    });

    if (storeDoc?._id) {
      await mongoose.model('Store').findByIdAndUpdate(storeDoc._id, { $set: { revisitDate: effectiveDate } }).catch(() => { });
    }

    const populated = await FollowUpModel.findById(created._id)
      .populate('storeId', 'name phone city address ownerName')
      .populate('leadId', 'name shopName phone')
      .lean();
    if (populated) populated.id = String(populated._id);

    res.status(201).json({ success: true, message: 'Follow-up task scheduled', data: populated || created });
  } catch (error) {
    next(error);
  }
};

exports.getFollowUps = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { status, storeId, salespersonId } = req.query;
    const FollowUpModel = mongoose.model('FollowUp');

    const query = {};
    if (req.user.role === 'ADMIN' && salespersonId) {
      query.salespersonId = salespersonId;
    } else if (req.user.role !== 'ADMIN') {
      query.salespersonId = userId;
    } else if (!req.query.all) {
      query.salespersonId = userId;
    }

    const statusUpper = status ? String(status).toUpperCase() : '';
    if (statusUpper === 'OVERDUE') {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      query.status = 'PENDING';
      query.dueDate = { $lt: startOfToday };
    } else if (statusUpper && ['PENDING', 'COMPLETED', 'CANCELLED'].includes(statusUpper)) {
      query.status = statusUpper;
    }

    if (storeId && mongoose.Types.ObjectId.isValid(storeId)) {
      query.storeId = storeId;
    }

    const docs = await FollowUpModel.find(query)
      .populate('storeId', 'name phone city address ownerName')
      .populate('leadId', 'name shopName phone')
      .sort({ dueDate: 1, createdAt: -1 })
      .lean();

    const followUps = docs.map(d => ({ ...d, id: String(d._id) }));

    res.json({ success: true, data: followUps });
  } catch (error) {
    next(error);
  }
};

exports.updateFollowUp = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid follow-up ID' });
    }
    const FollowUpModel = mongoose.model('FollowUp');
    const existing = await FollowUpModel.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Follow-up task not found' });
    }
    if (String(existing.salespersonId) !== String(req.user.id) && req.user.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Not authorized to update this follow-up' });
    }

    const { title, dueDate, revisitDate, priority, reason, notes, contactPerson, phone, status } = req.body;
    if (title !== undefined && String(title).trim()) existing.title = String(title).trim();
    if (dueDate !== undefined || revisitDate !== undefined) {
      const parsed = parseValidFollowUpDate(dueDate || revisitDate);
      if (!parsed) return res.status(400).json({ success: false, message: 'Invalid due date' });
      existing.dueDate = parsed;
      if (existing.storeId) {
        await mongoose.model('Store').findByIdAndUpdate(existing.storeId, { $set: { revisitDate: parsed } }).catch(() => { });
      }
    }
    if (priority !== undefined) existing.priority = normalizeFollowUpPriority(priority);
    if (reason !== undefined) existing.reason = normalizeFollowUpReason(reason);
    if (notes !== undefined) existing.notes = notes;
    if (contactPerson !== undefined) existing.contactPerson = contactPerson;
    if (phone !== undefined) existing.phone = phone;
    if (status && ['PENDING', 'COMPLETED', 'CANCELLED'].includes(String(status).toUpperCase())) {
      existing.status = String(status).toUpperCase();
      if (existing.status === 'COMPLETED' && !existing.completedAt) {
        existing.completedAt = new Date();
      } else if (existing.status === 'PENDING') {
        existing.completedAt = null;
      }
    }

    await existing.save();
    const populated = await FollowUpModel.findById(existing._id)
      .populate('storeId', 'name phone city address ownerName')
      .lean();
    if (populated) populated.id = String(populated._id);

    res.json({ success: true, message: 'Follow-up updated', data: populated || existing });
  } catch (error) {
    next(error);
  }
};

exports.completeFollowUp = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { outcomeRemarks } = req.body;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid follow-up ID' });
    }
    const FollowUpModel = mongoose.model('FollowUp');
    const existing = await FollowUpModel.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Follow-up task not found' });
    }
    if (String(existing.salespersonId) !== String(req.user.id) && req.user.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Not authorized to complete this follow-up' });
    }

    existing.status = 'COMPLETED';
    existing.completedAt = new Date();
    existing.outcomeRemarks = (outcomeRemarks || '').trim() || 'Completed';
    await existing.save();

    const populated = await FollowUpModel.findById(existing._id)
      .populate('storeId', 'name phone city address ownerName')
      .lean();
    if (populated) populated.id = String(populated._id);

    res.json({ success: true, message: 'Follow-up marked as completed', data: populated || existing });
  } catch (error) {
    next(error);
  }
};

exports.deleteFollowUp = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid follow-up ID' });
    }
    const FollowUpModel = mongoose.model('FollowUp');
    const existing = await FollowUpModel.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Follow-up task not found' });
    }
    if (String(existing.salespersonId) !== String(req.user.id) && req.user.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this follow-up' });
    }
    await FollowUpModel.findByIdAndDelete(id);
    res.json({ success: true, message: 'Follow-up deleted' });
  } catch (error) {
    next(error);
  }
};

exports.getDailyActivityReport = async (req, res, next) => {
  try {
    const userId = req.user.id;
    let startDate, endDate;

    if (req.query.startDate && req.query.endDate) {
      startDate = new Date(req.query.startDate);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(req.query.endDate);
      endDate.setHours(23, 59, 59, 999);
    } else {
      const dateQuery = req.query.date ? new Date(req.query.date) : new Date();
      startDate = new Date(dateQuery);
      startDate.setHours(0, 0, 0, 0);
      endDate = new Date(dateQuery);
      endDate.setHours(23, 59, 59, 999);
    }

    // 1. Fetch Salesperson Profile for Target Tracking
    const profile = await prisma.salespersonProfile.findUnique({ where: { userId } }).catch(() => null);
    const dailyTarget = profile?.dailyTarget || 25000;
    const dailyVisitsTarget = profile?.dailyVisitsTarget || 10;
    const monthlyTarget = profile?.monthlyTarget || 150000;

    // Calculate days in period
    const diffDays = Math.max(1, Math.round((endDate - startDate) / (1000 * 60 * 60 * 24)));
    const targetOrderValue = diffDays > 1 ? (dailyTarget * diffDays) : dailyTarget;
    const targetVisits = diffDays > 1 ? (dailyVisitsTarget * diffDays) : dailyVisitsTarget;

    // 2. Fetch Visits in range
    const { data: visits } = await prisma.visit.findMany({
      where: {
        salespersonId: userId,
        createdAt: { gte: startDate, lte: endDate }
      },
      orderBy: { createdAt: 'asc' }
    });

    const uniqueVisits = dedupeVisitsByStoreDay(visits);
    const completedVisits = uniqueVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED');
    const gpsVerifiedVisits = uniqueVisits.filter(v => v.verified === true || (v.checkInLat != null && v.checkInLng != null));
    const productiveVisits = uniqueVisits.filter(v => (parseFloat(v.orderValue) || 0) > 0);

    // 3. Fetch Orders booked in range
    let orders = [];
    try {
      const FieldOrderModel = mongoose.model('FieldSalesOrder');
      orders = await FieldOrderModel.find({
        salespersonId: userId,
        createdAt: { $gte: startDate, $lte: endDate }
      })
        .populate('storeId', 'name address phone city')
        .populate('dealerId', 'companyName phone')
        .sort({ createdAt: -1 });
    } catch (err) {
      console.warn('Could not query FieldSalesOrder:', err.message);
    }

    // 3B. Fetch Bills / Tax Invoices Generated in range
    let generatedBills = [];
    try {
      const InvoiceModel = mongoose.model('Invoice');
      const invoiceDocs = await InvoiceModel.find({
        $or: [
          { salespersonId: userId },
          { notes: new RegExp(req.user.name || 'Sales Rep', 'i') }
        ],
        createdAt: { $gte: startDate, $lte: endDate }
      })
        .populate('storeId', 'name address phone city')
        .populate('dealerId', 'companyName phone')
        .sort({ createdAt: -1 });

      generatedBills = invoiceDocs.map(inv => ({
        id: inv._id,
        invoiceNo: inv.invoiceNo,
        customerName: inv.customerName || inv.storeId?.name || 'Retail Customer',
        customerPhone: inv.customerPhone || inv.storeId?.phone || '',
        customerAddress: inv.customerAddress || inv.storeId?.address || '',
        totalAmount: inv.totalAmount,
        subtotal: inv.subtotal,
        totalGst: inv.totalGst,
        date: inv.createdAt,
        billingReason: inv.billingReason || 'Store Re-order / Spot Sale',
        resultStatus: inv.resultStatus || (inv.status === 'PAID' ? 'COLLECTED' : 'PENDING_PAYMENT'),
        paymentMethod: inv.isCredit ? 'CREDIT' : 'CASH / SPOT',
        dueDate: inv.dueDate,
        status: inv.status
      }));
    } catch (err) {
      console.warn('Could not query Invoices:', err.message);
    }

    // 4. Calculate Sales & SKU Penetration from Orders
    let totalSalesValue = 0;
    const skuMap = {};
    let totalItemsSold = 0;

    if (orders && orders.length > 0) {
      for (const ord of orders) {
        totalSalesValue += (parseFloat(ord.totalAmount) || 0);
        if (Array.isArray(ord.items)) {
          for (const it of ord.items) {
            const pName = it.productName || 'General Product';
            const qty = parseInt(it.quantity) || 1;
            const price = parseFloat(it.price || it.unitPrice) || 0;
            const lTot = parseFloat(it.lineTotal) || (qty * price);

            totalItemsSold += qty;
            if (!skuMap[pName]) {
              skuMap[pName] = { name: pName, quantity: 0, revenue: 0, orderCount: 0 };
            }
            skuMap[pName].quantity += qty;
            skuMap[pName].revenue += lTot;
            skuMap[pName].orderCount += 1;
          }
        }
      }
    } else {
      // Fallback to visit orderValue if no FieldOrders
      totalSalesValue = visits.reduce((acc, v) => acc + (parseFloat(v.orderValue) || 0), 0);
    }

    const topSkus = Object.values(skuMap).sort((a, b) => b.revenue - a.revenue);

    // 5. Total Collections & Method Breakdown
    let totalCashCollected = 0;
    let totalUpiCollected = 0;
    let totalChequeCollected = 0;

    const collectionsLedger = [];
    for (const v of visits) {
      const pCol = parseFloat(v.paymentsCollected) || 0;
      if (pCol > 0) {
        const method = (v.paymentMethod || 'CASH').toUpperCase();
        if (method === 'UPI' || method === 'GPAY' || method === 'PHONEPE') totalUpiCollected += pCol;
        else if (method === 'CHEQUE') totalChequeCollected += pCol;
        else totalCashCollected += pCol;

        collectionsLedger.push({
          id: v.id || v._id,
          storeName: v.storeName || v.visitorName || 'Retail Customer',
          amount: pCol,
          method,
          reference: v.paymentReference || 'Direct Collection',
          time: v.createdAt || v.checkInTime,
          verified: v.verified || false
        });
      }
    }

    const totalCollections = totalCashCollected + totalUpiCollected + totalChequeCollected;

    // 6. Follow-ups (scheduled due in range OR completed during range)
    const FollowUpModel = mongoose.model('FollowUp');
    const [followUpsDueInRange, followUpsCompletedInRange] = await Promise.all([
      FollowUpModel.find({
        salespersonId: userId,
        dueDate: { $gte: startDate, $lte: endDate }
      }).lean(),
      FollowUpModel.find({
        salespersonId: userId,
        status: 'COMPLETED',
        completedAt: { $gte: startDate, $lte: endDate }
      }).lean()
    ]);
    const followUps = followUpsDueInRange;

    // 7. Calculate Duty Timing (Earliest check-in & Latest check-out)
    let dutyDurationMinutes = 0;
    let firstCheckIn = null;
    let lastCheckOut = null;

    if (visits.length > 0) {
      const checkInTimes = visits.map(v => new Date(v.checkInTime || v.createdAt).getTime()).filter(t => !isNaN(t));
      const checkOutTimes = visits.map(v => v.checkOutTime ? new Date(v.checkOutTime).getTime() : null).filter(Boolean);

      if (checkInTimes.length > 0) {
        firstCheckIn = new Date(Math.min(...checkInTimes));
      }
      if (checkOutTimes.length > 0) {
        lastCheckOut = new Date(Math.max(...checkOutTimes));
      } else if (firstCheckIn) {
        lastCheckOut = new Date();
      }

      if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
        dutyDurationMinutes = Math.round((lastCheckOut - firstCheckIn) / (1000 * 60));
      }
    }

    // Strike rate
    const strikeRate = visits.length > 0
      ? Math.round((productiveVisits.length / visits.length) * 100)
      : 0;

    const ordersCount = orders.length > 0 ? orders.length : productiveVisits.length;
    const aov = ordersCount > 0 ? Math.round(totalSalesValue / ordersCount) : 0;
    const achievementPercent = targetOrderValue > 0 ? Math.round((totalSalesValue / targetOrderValue) * 100) : 0;

    // 8. Beat Execution Summary for DAR period
    let beatSummary = [];
    let beatPlannedStops = 0;
    let beatCompletedStops = 0;
    try {
      const BeatSessionModel = mongoose.model('BeatSession');
      const startStr = startDate.toISOString().split('T')[0];
      const endStr = endDate.toISOString().split('T')[0];
      const sessions = await BeatSessionModel.find({
        salespersonId: userId,
        date: { $gte: startStr, $lte: endStr }
      })
        .populate('beatId', 'name beatCode territory stores')
        .lean()
        .catch(() => []);
      for (const s of sessions) {
        const planned = (s.plannedStops || []).length || (s.beatId?.stores || []).length || 0;
        const completed = new Set((s.actualStops || []).filter(a => !a.skipped && a.storeId).map(a => String(a.storeId))).size;
        beatPlannedStops += planned;
        beatCompletedStops += completed;
        beatSummary.push({
          sessionId: String(s._id),
          beatName: s.beatId?.name || 'Assigned Beat',
          date: s.date,
          status: s.status,
          plannedStops: planned,
          completedStops: completed
        });
      }
    } catch (_) {}

    res.json({
      success: true,
      data: {
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
        salesperson: {
          name: req.user.name || profile?.user?.name || 'Sales Representative',
          phone: req.user.phone || profile?.user?.phone || '',
          beat: beatSummary[0]?.beatName || profile?.activeBeatRoute || 'Assigned Territory Beat'
        },
        beatSummary,
        kpis: {
          targetOrderValue,
          salesValue: totalSalesValue,
          achievementPercent,
          remainingTarget: Math.max(0, targetOrderValue - totalSalesValue),

          targetVisits,
          totalVisits: visits.length,
          visitsCompleted: completedVisits.length,
          gpsVerifiedVisits: gpsVerifiedVisits.length,
          productiveVisits: productiveVisits.length,
          strikeRate,
          beatSessionsCount: beatSummary.length,
          beatPlannedStops,
          beatCompletedStops,

          ordersBookedCount: ordersCount,
          totalItemsSold,
          averageOrderValue: aov,

          totalCollections,
          cashCollected: totalCashCollected,
          upiCollected: totalUpiCollected,
          chequeCollected: totalChequeCollected,

          dutyMinutes: dutyDurationMinutes,
          firstCheckIn,
          lastCheckOut,

          followUpsScheduled: followUps.length,
          followUpsCompleted: followUpsCompletedInRange.length,
          billsGeneratedCount: generatedBills.length,
          billsTotalAmount: generatedBills.reduce((acc, b) => acc + (parseFloat(b.totalAmount) || 0), 0)
        },
        visits: visits.map(v => ({
          id: v.id || v._id,
          storeName: v.storeName || v.visitorName || 'Store Outlet',
          contactPerson: v.visitorName || '',
          phone: v.phone || '',
          checkInTime: v.checkInTime || v.createdAt,
          checkOutTime: v.checkOutTime || null,
          purpose: v.purpose || 'Retail Audit & Order',
          outcome: v.outcome || v.remarks || 'Standard store visit',
          orderValue: parseFloat(v.orderValue) || 0,
          paymentsCollected: parseFloat(v.paymentsCollected) || 0,
          paymentMethod: v.paymentMethod || 'CASH',
          verified: !!v.verified,
          isRevisit: !!v.isRevisit,
          revisitReason: v.revisitReason || '',
          checkInLat: v.checkInLat,
          checkInLng: v.checkInLng
        })),
        orders: orders.map(o => ({
          id: o._id,
          orderNumber: o.orderNumber,
          storeName: o.storeName || o.storeId?.name || 'Store',
          address: o.storeId?.address || '',
          phone: o.storeId?.phone || '',
          itemsCount: (o.items || []).reduce((acc, it) => acc + (it.quantity || 1), 0),
          items: o.items || [],
          totalAmount: o.totalAmount,
          paymentMethod: o.paymentMethod || 'CASH',
          status: o.status || 'PENDING',
          createdAt: o.createdAt
        })),
        bills: generatedBills,
        collections: collectionsLedger,
        topSkus
      }
    });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// 30–34. PERFORMANCE, OFFLINE SYNC & SETTINGS
// ======================================================
exports.getPerformanceHistory = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const profile = await prisma.salespersonProfile.findUnique({ where: { userId } });

    const { data: recentVisits } = await prisma.visit.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    res.json({
      success: true,
      data: {
        profile,
        targetSummary: {
          monthlyTarget: profile?.monthlyTarget || 100000,
          visitsTarget: profile?.monthlyVisitsTarget || 120,
          dailyVisitsTarget: profile?.dailyVisitsTarget || 6
        },
        recentVisits
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.syncOfflineData = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { visits = [], collections = [], followUps = [] } = req.body;

    const syncedResults = {
      visitsSynced: 0,
      collectionsSynced: 0,
      followUpsSynced: 0
    };

    // Bulk sync visits
    for (const v of visits) {
      await prisma.visit.create({
        data: {
          ...v,
          salespersonId: userId,
          checkInTime: v.checkInTime ? new Date(v.checkInTime) : new Date(),
          checkOutTime: v.checkOutTime ? new Date(v.checkOutTime) : null,
          verified: true
        }
      });
      syncedResults.visitsSynced++;
    }

    // Bulk sync collections
    for (const c of collections) {
      await prisma.visit.create({
        data: {
          storeId: c.storeId,
          salespersonId: userId,
          visitorName: req.user.name || 'Sales Representative',
          purpose: 'Payment Collection (Offline Synced)',
          outcome: `Collected ₹${c.amount} via ${c.paymentMethod || 'CASH'}`,
          paymentsCollected: parseFloat(c.amount || 0),
          paymentMethod: c.paymentMethod || 'CASH',
          verified: true
        }
      });
      syncedResults.collectionsSynced++;
    }

    // Bulk sync follow-ups
    for (const f of followUps) {
      const parsedDue = parseValidFollowUpDate(f.dueDate || f.revisitDate) || new Date();
      await mongoose.model('FollowUp').create({
        salespersonId: userId,
        storeId: f.storeId && mongoose.Types.ObjectId.isValid(f.storeId) ? f.storeId : null,
        leadId: f.leadId && mongoose.Types.ObjectId.isValid(f.leadId) ? f.leadId : null,
        title: (f.title || '').trim() || 'Offline Synced Follow-up',
        contactPerson: f.contactPerson || '',
        phone: f.phone || '',
        dueDate: parsedDue,
        priority: normalizeFollowUpPriority(f.priority),
        reason: normalizeFollowUpReason(f.reason),
        notes: f.notes || '',
        status: ['PENDING', 'COMPLETED', 'CANCELLED'].includes(String(f.status || '').toUpperCase())
          ? String(f.status).toUpperCase()
          : 'PENDING'
      });
      syncedResults.followUpsSynced++;
    }

    res.json({
      success: true,
      message: 'Offline records synchronized successfully',
      data: syncedResults
    });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// ADMIN FIELD SALES CONTROLLERS (Excluding Live GPS)
// ======================================================

// 1. Admin Sales Team Management
exports.getAdminSalesTeam = async (req, res, next) => {
  try {
    const UserModel = mongoose.model('User');
    const ProfileModel = mongoose.model('SalespersonProfile');

    const salesUsers = await UserModel.find({ role: 'SALESPERSON' }).select('-password').sort({ createdAt: -1 });
    const userIds = salesUsers.map(u => u._id);

    const profiles = await ProfileModel.find({ userId: { $in: userIds } });
    const profileMap = {};
    profiles.forEach(p => {
      profileMap[p.userId.toString()] = p;
    });

    const teamData = salesUsers.map(u => ({
      user: u,
      profile: profileMap[u._id.toString()] || null
    }));

    res.json({ success: true, data: teamData });
  } catch (error) {
    next(error);
  }
};

exports.createAdminSalesperson = async (req, res, next) => {
  try {
    const { name, email, username, phone, password, designation, employeeCode, assignedZones, monthlyTarget, dailyVisitsTarget, activeBeatRoute } = req.body;

    if (!name || !password || (!email && !username)) {
      return res.status(400).json({ success: false, message: 'Name, password, and Email or User ID are required' });
    }

    const UserModel = mongoose.model('User');
    const cleanEmail = email
      ? String(email).trim().toLowerCase()
      : `${String(username).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')}@sales.mansarafoods.com`;
    const cleanUsername = username ? String(username).trim().toLowerCase() : undefined;
    const cleanEmpCode = employeeCode ? String(employeeCode).trim().toUpperCase() : undefined;

    const dupChecks = [{ email: cleanEmail }];
    if (cleanUsername) dupChecks.push({ username: cleanUsername });
    if (cleanEmpCode) dupChecks.push({ employeeId: cleanEmpCode });
    const existing = await UserModel.findOne({ $or: dupChecks });
    if (existing) {
      return res.status(400).json({ success: false, message: 'A user with this Email, User ID, or Employee Code already exists' });
    }

    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(password, 10);

    // Auto-generate SALES-xxx if employeeCode not given
    let resolvedCode = cleanEmpCode;
    if (!resolvedCode) {
      const count = await UserModel.countDocuments({ role: 'SALESPERSON' });
      resolvedCode = `SALES-${String(count + 1).padStart(3, '0')}`;
    }

    const newUser = await UserModel.create({
      name: String(name).trim(),
      email: cleanEmail,
      ...(cleanUsername ? { username: cleanUsername } : {}),
      employeeId: resolvedCode,
      phone: phone ? String(phone).trim() : '',
      password: hashedPassword,
      role: 'SALESPERSON',
      staffRole: 'VIEWER',
      isActive: true
    });

    const ProfileModel = mongoose.model('SalespersonProfile');
    const newProfile = await ProfileModel.create({
      userId: newUser._id,
      employeeCode: resolvedCode,
      designation: designation || 'Field Sales Executive',
      assignedZones: assignedZones || ['Chennai North'],
      monthlyTarget: monthlyTarget ? parseFloat(monthlyTarget) : 100000,
      dailyVisitsTarget: dailyVisitsTarget ? parseInt(dailyVisitsTarget) : 6,
      activeBeatRoute: activeBeatRoute || 'Beat Route A'
    });

    res.status(201).json({
      success: true,
      message: 'Sales Executive account created successfully',
      data: { user: newUser, profile: newProfile }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateAdminSalesperson = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, phone, username, password, isActive, designation, employeeCode, assignedZones, monthlyTarget, dailyVisitsTarget, activeBeatRoute } = req.body;

    const UserModel = mongoose.model('User');
    const ProfileModel = mongoose.model('SalespersonProfile');

    const userUpdate = {};
    if (name) userUpdate.name = String(name).trim();
    if (phone !== undefined) userUpdate.phone = String(phone || '').trim();
    if (isActive !== undefined) userUpdate.isActive = Boolean(isActive);
    if (username && String(username).trim()) userUpdate.username = String(username).trim().toLowerCase();
    if (employeeCode && String(employeeCode).trim()) userUpdate.employeeId = String(employeeCode).trim().toUpperCase();
    if (password && String(password).trim()) {
      const bcrypt = require('bcryptjs');
      userUpdate.password = await bcrypt.hash(String(password).trim(), 10);
    }

    if (Object.keys(userUpdate).length > 0) {
      await UserModel.findByIdAndUpdate(id, userUpdate);
    }

    const updatedProfile = await ProfileModel.findOneAndUpdate(
      { userId: id },
      {
        ...(designation && { designation }),
        ...(employeeCode && { employeeCode: String(employeeCode).trim().toUpperCase() }),
        ...(assignedZones && { assignedZones }),
        ...(monthlyTarget !== undefined && { monthlyTarget: parseFloat(monthlyTarget) }),
        ...(dailyVisitsTarget !== undefined && { dailyVisitsTarget: parseInt(dailyVisitsTarget) }),
        ...(activeBeatRoute && { activeBeatRoute })
      },
      { new: true, upsert: true }
    );

    res.json({ success: true, message: 'Salesperson updated successfully', data: updatedProfile });
  } catch (error) {
    next(error);
  }
};

// 1.1 Detailed 360-degree dossier for a single salesperson
exports.getAdminSalespersonDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    const UserModel = mongoose.model('User');
    const ProfileModel = mongoose.model('SalespersonProfile');
    const VisitModel = mongoose.model('Visit');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const QuotationModel = mongoose.model('Quotation');
    const MarginModel = mongoose.model('Margin');
    const AmendmentModel = mongoose.model('OrderAmendment');

    let user = null;
    let profile = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      user = await UserModel.findById(id).select('-password');
      if (user) {
        profile = await ProfileModel.findOne({ userId: user._id });
      } else {
        profile = await ProfileModel.findById(id);
        if (profile) {
          user = await UserModel.findById(profile.userId).select('-password');
        }
      }
    } else {
      profile = await ProfileModel.findOne({ employeeCode: id });
      if (profile) {
        user = await UserModel.findById(profile.userId).select('-password');
      }
    }

    if (!user) {
      return res.status(404).json({ success: false, message: 'Salesperson not found' });
    }

    const userId = user._id;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    // Orders & actual sales
    const allOrders = await FieldOrderModel.find({ salespersonId: userId })
      .populate('storeId', 'name address phone')
      .populate('dealerId', 'companyName phone')
      .sort({ createdAt: -1 });

    const monthOrders = allOrders.filter(o => new Date(o.createdAt) >= monthStart);
    const todayOrders = allOrders.filter(o => new Date(o.createdAt) >= todayStart);
    const actualSales = monthOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const todaySales = todayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const allTimeSales = allOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    // Product units sold calculations
    let totalProductsSoldQty = 0;
    let monthProductsSoldQty = 0;
    let todayProductsSoldQty = 0;
    const productSalesMap = {};

    allOrders.forEach(order => {
      const isMonth = new Date(order.createdAt) >= monthStart;
      const isToday = new Date(order.createdAt) >= todayStart;

      if (Array.isArray(order.items)) {
        order.items.forEach(item => {
          const qty = Number(item.quantity || 0);
          totalProductsSoldQty += qty;
          if (isMonth) monthProductsSoldQty += qty;
          if (isToday) todayProductsSoldQty += qty;

          const pKey = item.productName || 'General SKU';
          if (!productSalesMap[pKey]) {
            productSalesMap[pKey] = { name: pKey, quantity: 0, revenue: 0 };
          }
          productSalesMap[pKey].quantity += qty;
          productSalesMap[pKey].revenue += Number(item.lineTotal || (item.price * qty) || 0);
        });
      }
    });

    const topProductsSold = Object.values(productSalesMap).sort((a, b) => b.quantity - a.quantity);

    // Visits & collections
    const allVisits = await VisitModel.find({ salespersonId: userId })
      .populate('storeId', 'name address phone category')
      .populate('dealerId', 'companyName phone')
      .sort({ checkInTime: -1 });

    const monthVisits = allVisits.filter(v => new Date(v.checkInTime || v.date || v.createdAt) >= monthStart);
    const uniqueMonthVisits = dedupeVisitsByStoreDay(monthVisits);
    const completedVisits = uniqueMonthVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED').length;
    const todayVisits = allVisits.filter(v => {
      const vDate = new Date(v.checkInTime || v.date || v.createdAt);
      return vDate >= todayStart && vDate <= todayEnd;
    });
    const uniqueTodayVisits = dedupeVisitsByStoreDay(todayVisits);
    const todayCompletedVisits = uniqueTodayVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED').length;
    const totalCollected = allVisits.reduce((sum, v) => sum + (v.paymentsCollected || 0), 0);
    const monthCollected = monthVisits.reduce((sum, v) => sum + (v.paymentsCollected || 0), 0);
    const todayCollected = todayVisits.reduce((sum, v) => sum + (v.paymentsCollected || 0), 0);

    // Total distinct stores visited all time
    const uniqueStoreIds = new Set(
      allVisits.filter(v => v.storeId).map(v => String(v.storeId?._id || v.storeId))
    );
    const totalUniqueStoresVisited = uniqueStoreIds.size;

    const target = profile?.monthlyTarget || 100000;
    const dailyVisitsTarget = profile?.dailyVisitsTarget || 6;
    const monthlyVisitsTarget = dailyVisitsTarget * 26; // 26 working days standard quota

    const achievementPct = target > 0 ? Math.round((actualSales / target) * 100) : 0;
    const monthVisitsAchievementPct = monthlyVisitsTarget > 0 ? Math.round((completedVisits / monthlyVisitsTarget) * 100) : 0;
    const todayVisitsAchievementPct = dailyVisitsTarget > 0 ? Math.round((todayCompletedVisits / dailyVisitsTarget) * 100) : 0;

    // Month-wise historical performance breakdown (last 6 months)
    const monthWiseStats = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1);
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);
      const monthLabel = mStart.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

      const mVisits = allVisits.filter(v => {
        const vDate = new Date(v.checkInTime || v.date || v.createdAt);
        return vDate >= mStart && vDate <= mEnd;
      });
      const uniqueMVisits = dedupeVisitsByStoreDay(mVisits);
      const mCompletedVisits = uniqueMVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED').length;

      const mOrders = allOrders.filter(o => {
        const oDate = new Date(o.createdAt);
        return oDate >= mStart && oDate <= mEnd;
      });
      const mSales = mOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

      let mProdQty = 0;
      mOrders.forEach(o => {
        if (Array.isArray(o.items)) {
          o.items.forEach(it => { mProdQty += Number(it.quantity || 0); });
        }
      });

      const mColl = mVisits.reduce((sum, v) => sum + (v.paymentsCollected || 0), 0);

      monthWiseStats.push({
        month: monthLabel,
        year: d.getFullYear(),
        monthIndex: d.getMonth(),
        visitsCount: uniqueMVisits.length,
        completedVisits: mCompletedVisits,
        visitsTarget: monthlyVisitsTarget,
        visitsAchievementPct: monthlyVisitsTarget > 0 ? Math.round((mCompletedVisits / monthlyVisitsTarget) * 100) : 0,
        actualSales: mSales,
        salesTarget: target,
        salesAchievementPct: target > 0 ? Math.round((mSales / target) * 100) : 0,
        productsSoldQty: mProdQty,
        totalCollected: mColl
      });
    }

    // Today's To-Do: Scheduled visits, daily beat route stores, pending follow-ups
    const StoreModel = mongoose.model('Store');
    const FollowUpModel = mongoose.model('FollowUp');

    const scheduledVisits = await VisitModel.find({
      salespersonId: userId,
      $or: [
        { status: 'SCHEDULED' },
        { scheduledDate: { $gte: todayStart, $lte: todayEnd } }
      ]
    }).populate('storeId', 'name address phone category');

    let beatStores = [];
    const assignedZones = profile?.assignedZones || [];
    if (assignedZones.length > 0) {
      beatStores = await StoreModel.find({
        $or: [
          { zone: { $in: assignedZones } },
          { city: { $in: assignedZones } }
        ]
      }).limit(15);
    }
    if (beatStores.length === 0) {
      beatStores = await StoreModel.find({}).limit(10);
    }

    const pendingFollowUps = await FollowUpModel.find({
      salespersonId: userId,
      status: 'PENDING'
    }).populate('storeId', 'name phone').sort({ dueDate: 1 }).limit(10);

    const todayToDo = [];

    // Scheduled visits
    scheduledVisits.forEach(sv => {
      const isVisited = allVisits.some(v =>
        String(v.storeId?._id || v.storeId) === String(sv.storeId?._id || sv.storeId) &&
        new Date(v.checkInTime || v.date || v.createdAt) >= todayStart &&
        v.checkOutTime != null
      );
      todayToDo.push({
        id: sv._id,
        type: 'SCHEDULED_VISIT',
        title: `Scheduled Visit: ${sv.storeId?.name || 'Retail Outlet'}`,
        storeName: sv.storeId?.name || 'Assigned Store',
        storeAddress: sv.storeId?.address || 'Beat Route',
        storePhone: sv.storeId?.phone,
        purpose: sv.purpose || 'Store Visit & Order Booking',
        priority: sv.priority || 'HIGH',
        status: isVisited ? 'COMPLETED' : sv.status,
        isCompleted: isVisited
      });
    });

    // Beat Route Stores
    beatStores.forEach(bs => {
      const alreadyInTodo = todayToDo.some(td => td.storeName === bs.name);
      if (!alreadyInTodo) {
        const visited = todayVisits.find(v => String(v.storeId?._id || v.storeId) === String(bs._id));
        const isCompleted = Boolean(visited && visited.checkOutTime);
        todayToDo.push({
          id: bs._id,
          type: 'BEAT_ROUTE_STORE',
          title: `Daily Beat Visit: ${bs.name}`,
          storeName: bs.name,
          storeAddress: bs.address || bs.city || 'Beat Route',
          storePhone: bs.phone,
          purpose: 'Order Booking & Payment Collection',
          priority: 'NORMAL',
          status: isCompleted ? 'COMPLETED' : (visited ? 'IN_PROGRESS' : 'PENDING'),
          isCompleted
        });
      }
    });

    // Follow-ups
    pendingFollowUps.forEach(fu => {
      todayToDo.push({
        id: fu._id,
        type: 'FOLLOW_UP',
        title: fu.title || `Follow-up: ${fu.storeId?.name || 'Store'} (${fu.reason || 'Revisit'})`,
        storeName: fu.storeId?.name || 'Store',
        storePhone: fu.storeId?.phone,
        purpose: fu.notes || fu.reason || 'Revisit discussion',
        dueDate: fu.dueDate,
        priority: fu.priority === 'HIGH' ? 'URGENT' : (fu.priority || 'MEDIUM'),
        status: fu.status,
        isCompleted: false
      });
    });

    // Commercial documents
    const quotations = await QuotationModel.find({ salespersonId: userId })
      .populate('customerId', 'name address city state pincode phone gstNumber')
      .populate('dealerId', 'companyName name address city state pincode phone gstNumber')
      .sort({ createdAt: -1 })
      .limit(10);

    const margins = await MarginModel.find({ salespersonId: userId })
      .populate('store', 'name address phone')
      .populate('product', 'name mrp')
      .sort({ createdAt: -1 })
      .limit(10);

    const amendments = await AmendmentModel.find({ salespersonId: userId })
      .populate('storeId', 'name address phone')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,
      data: {
        user,
        profile,
        metrics: {
          // Targets & achievement
          monthlyTarget: target,
          actualSales,
          todaySales,
          allTimeSales,
          achievementPct,

          // Store visits target & achievement (unique store per day; revisits do not inflate counts)
          dailyVisitsTarget,
          monthlyVisitsTarget,
          todayVisitsCount: uniqueTodayVisits.length,
          todayCompletedVisits,
          todayRevisitsCount: todayVisits.filter(v => v.isRevisit).length,
          todayVisitsAchievementPct,
          monthVisitsCount: uniqueMonthVisits.length,
          completedVisits,
          monthVisitsAchievementPct,

          // Store counts
          totalUniqueStoresVisited,
          allTimeVisitsCount: allVisits.length,

          // Product quantities sold
          totalProductsSoldQty,
          monthProductsSoldQty,
          todayProductsSoldQty,

          // Collections
          totalCollected,
          monthCollected,
          todayCollected,
          ordersBookedCount: allOrders.length,
          monthOrdersCount: monthOrders.length
        },
        topProductsSold: topProductsSold.slice(0, 10),
        todayVisits: todayVisits.slice(0, 15),
        todayToDo,
        monthWiseStats,
        recentVisits: allVisits.slice(0, 15),
        recentOrders: allOrders.slice(0, 15),
        recentCollections: allVisits.filter(v => (v.paymentsCollected || 0) > 0).slice(0, 15),
        quotations,
        margins,
        amendments
      }
    });
  } catch (error) {
    next(error);
  }
};

// 2. Admin Beat Planning & Route Assignment
exports.getAdminBeats = async (req, res, next) => {
  try {
    const StoreModel = mongoose.model('Store');
    const ProfileModel = mongoose.model('SalespersonProfile');

    const stores = await StoreModel.find({}).select('name address phone category zones dealerId');
    const profiles = await ProfileModel.find({}).populate('userId', 'name email phone');

    // Group stores by zone/area
    const beatsSummary = profiles.map(p => ({
      salesperson: p.userId,
      profile: p,
      assignedBeat: p.activeBeatRoute,
      assignedZones: p.assignedZones
    }));

    res.json({
      success: true,
      data: {
        beats: beatsSummary,
        totalStores: stores.length,
        stores
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateAdminBeatRoute = async (req, res, next) => {
  try {
    const { salespersonId, activeBeatRoute, assignedZones } = req.body;
    if (!salespersonId || !activeBeatRoute) {
      return res.status(400).json({ success: false, message: 'Salesperson ID and beat route are required' });
    }

    const ProfileModel = mongoose.model('SalespersonProfile');
    const updated = await ProfileModel.findOneAndUpdate(
      { userId: salespersonId },
      {
        activeBeatRoute,
        ...(assignedZones && { assignedZones })
      },
      { new: true }
    );

    res.json({ success: true, message: 'Beat route assigned successfully', data: updated });
  } catch (error) {
    next(error);
  }
};

// 3. Consolidated Admin Approvals Queue (Margins, Quotes, Amendments)
exports.getAdminApprovals = async (req, res, next) => {
  try {
    const MarginModel = mongoose.model('Margin');
    const QuotationModel = mongoose.model('Quotation');
    const AmendmentModel = mongoose.model('OrderAmendment');

    // Pending margins
    const margins = await MarginModel.find({ isDefault: false, status: { $ne: 'REVOKED' } })
      .populate('store', 'name address phone')
      .populate('dealer', 'companyName phone')
      .populate('product', 'name mrp')
      .populate('salespersonId', 'name email phone')
      .sort({ createdAt: -1 });

    // Pending quotations with complete creator, customer, dealer and approval metadata
    const quotations = await QuotationModel.find({})
      .populate('salespersonId', 'name email phone')
      .populate('customerId', 'name address city state pincode phone gstNumber')
      .populate('dealerId', 'companyName name address city state pincode phone gstNumber')
      .populate('approvedBy', 'name email')
      .populate('rejectedBy', 'name email')
      .sort({ createdAt: -1 });

    // Pending order amendments / cancellations / returns
    const amendments = await AmendmentModel.find({})
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone')
      .sort({ createdAt: -1 });

    const [nextDealerInfo, nextRetailerInfo, nextCustomerInfo] = await Promise.all([
      getNextInvoiceNumber({ commit: false, category: 'DL' }),
      getNextInvoiceNumber({ commit: false, category: 'RT' }),
      getNextInvoiceNumber({ commit: false, category: 'DC' })
    ]);

    res.json({
      success: true,
      data: {
        margins,
        quotations,
        amendments,
        nextInvoiceNo: nextDealerInfo.invoiceNo,
        nextInvoiceNumber: nextDealerInfo.number,
        nextDealerInvoiceNo: nextDealerInfo.invoiceNo,
        nextRetailerInvoiceNo: nextRetailerInfo.invoiceNo,
        nextCustomerInvoiceNo: nextCustomerInfo.invoiceNo
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.reviewMarginApproval = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, marginPercent, adminRemarks } = req.body; // 'APPROVED' or 'REJECTED'

    const MarginModel = mongoose.model('Margin');
    const updated = await MarginModel.findByIdAndUpdate(
      id,
      {
        status,
        ...(marginPercent !== undefined && { marginPercent: parseFloat(marginPercent) }),
        approvedBy: req.user.id,
        approvedAt: new Date(),
        approvalNotes: adminRemarks || ''
      },
      { new: true }
    );

    res.json({ success: true, message: `Margin ${status.toLowerCase()} successfully`, data: updated });
  } catch (error) {
    next(error);
  }
};

exports.reviewQuotationApproval = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, adminRemarks } = req.body; // 'APPROVED', 'REJECTED'

    const QuotationModel = mongoose.model('Quotation');
    const quotation = await QuotationModel.findById(id).populate('customerId').populate('dealerId');
    if (!quotation) {
      return res.status(404).json({ success: false, message: 'Quotation not found' });
    }

    if (status === 'APPROVED') {
      const cleanVal = (val) => (!val || val === 'undefined' || val === 'null' ? '' : String(val).trim());
      const custName = cleanVal(quotation.customerName) || cleanVal(quotation.customerId?.name) || cleanVal(quotation.dealerId?.companyName) || 'Valued Trade Partner';
      const custPhone = cleanVal(quotation.customerPhone) || cleanVal(quotation.customerId?.phone) || cleanVal(quotation.dealerId?.phone) || '';
      const custAddress = cleanVal(quotation.customerAddress) || cleanVal(quotation.customerId?.address) || cleanVal(quotation.dealerId?.address) || '';
      const custGstAddress = cleanVal(quotation.customerGstAddress) || cleanVal(quotation.customerId?.gstAddress) || custAddress;
      const custGst = cleanVal(quotation.customerGst) || cleanVal(quotation.customerId?.gstNumber) || cleanVal(quotation.dealerId?.gstNumber) || '';

      // 1. Resolve invoice date: by default exactly matches quotation generated date
      let finalInvoiceDate = quotation.createdAt || new Date();
      if (req.body.invoiceDate) {
        const parsedDate = new Date(req.body.invoiceDate);
        if (!isNaN(parsedDate.getTime())) {
          const quoteDayStr = quotation.createdAt ? new Date(quotation.createdAt).toISOString().split('T')[0] : '';
          const reqDayStr = new Date(req.body.invoiceDate).toISOString().split('T')[0];
          if (quoteDayStr === reqDayStr && quotation.createdAt) {
            finalInvoiceDate = quotation.createdAt;
          } else {
            parsedDate.setHours(12, 0, 0, 0);
            finalInvoiceDate = parsedDate;
          }
        }
      }

      // 2. Determine channel & category (DL = Dealer, RT = Retailer/Store, DC = Direct Customer)
      const cType = String(quotation.customerType || '').toUpperCase().trim();
      const invCategory = (cType === 'DEALER' || cType === 'B2B' || cType === 'WHOLESALE')
        ? 'DL'
        : (cType === 'CUSTOMER' || cType === 'DIRECT' || cType === 'B2C')
          ? 'DC'
          : (cType === 'RETAIL' || cType === 'RETAILER' || cType === 'STORE')
            ? 'RT'
            : (quotation.dealerId && !quotation.customerId ? 'DL' : 'RT');
      const invChannel = invCategory === 'DL' ? 'B2B' : (invCategory === 'DC' ? 'CUSTOMER' : 'RETAIL');

      // Generate next continuous sequential Invoice Number for this category or use custom specified invoiceNo
      const InvoiceModel = mongoose.model('Invoice');
      let finalInvoiceNo = '';
      if (req.body.invoiceNo && typeof req.body.invoiceNo === 'string' && req.body.invoiceNo.trim()) {
        finalInvoiceNo = req.body.invoiceNo.trim();
        const existingInv = await InvoiceModel.findOne({ invoiceNo: finalInvoiceNo });
        if (existingInv && String(existingInv.quotationId) !== String(quotation._id)) {
          return res.status(400).json({
            success: false,
            message: `Invoice number "${finalInvoiceNo}" is already in use by another invoice. Please choose a different number.`
          });
        }
        const num = extractTrailingNumber(finalInvoiceNo);
        if (num > 0) {
          await advanceSequenceNumber({ minTarget: num, isInvoice: true, category: invCategory }).catch(() => { });
        }
      } else {
        const nextInvInfo = await getNextInvoiceNumber({ commit: true, category: invCategory });
        finalInvoiceNo = nextInvInfo.invoiceNo;
      }

      // 3. Create official Invoice document with exact quotation data and invoice date
      const invoiceDoc = await InvoiceModel.create({
        invoiceNo: finalInvoiceNo,
        invoiceDate: finalInvoiceDate,
        createdAt: finalInvoiceDate,
        dueDate: new Date(finalInvoiceDate.getTime() + 15 * 86400000),
        quotationId: quotation._id,
        quotationNo: quotation.quotationNo,
        dealerId: invCategory === 'DL' ? (quotation.dealerId?._id || quotation.dealerId || undefined) : undefined,
        storeId: invCategory === 'RT' ? (quotation.customerId?._id || quotation.customerId || undefined) : undefined,
        customerName: custName,
        customerPhone: custPhone,
        customerAddress: custAddress,
        customerGstAddress: custGstAddress,
        customerGst: custGst,
        channel: invChannel,
        subtotal: quotation.subtotal,
        totalDiscount: quotation.discountTotal || 0,
        totalGst: quotation.taxTotal || 0,
        cgst: quotation.isWithGst !== false ? ((quotation.taxTotal || 0) / 2) : 0,
        sgst: quotation.isWithGst !== false ? ((quotation.taxTotal || 0) / 2) : 0,
        isGstEnabled: quotation.isWithGst !== false,
        shippingCharges: quotation.shippingCharges || 0,
        totalAmount: quotation.grandTotal,
        status: 'OPEN',
        notes: quotation.specialTerms ? `${quotation.specialTerms}\nApproval Reason: ${adminRemarks || ''}` : (adminRemarks || ''),
        salespersonId: quotation.salespersonId?._id || quotation.salespersonId || req.user.id,
        rawItems: quotation.items || []
      });

      // Guarantee createdAt and invoiceDate persist without Mongoose override
      await InvoiceModel.updateOne(
        { _id: invoiceDoc._id },
        { $set: { createdAt: finalInvoiceDate, invoiceDate: finalInvoiceDate, dueDate: new Date(finalInvoiceDate.getTime() + 15 * 86400000) } },
        { timestamps: false }
      ).catch(() => null);

      // 3. Create items in InvoiceItem for all items in the quotation
      const InvoiceItemModel = mongoose.model('InvoiceItem');
      const ProductModel = mongoose.model('Product');
      if (quotation.items && quotation.items.length) {
        for (const it of quotation.items) {
          let pId = (it.productId && mongoose.Types.ObjectId.isValid(String(it.productId))) ? it.productId : undefined;
          let productDoc = null;
          if (pId) {
            productDoc = await ProductModel.findById(pId).catch(() => null);
          }
          if (!productDoc && (it.sku || it.productName || it.name)) {
            productDoc = await ProductModel.findOne({
              $or: [
                { sku: it.sku || '' },
                { name: it.productName || it.name || '' }
              ]
            }).catch(() => null);
            if (productDoc) pId = productDoc._id;
          }
          if (!pId) {
            const anyProd = await ProductModel.findOne({ isActive: true }).select('_id name costPrice');
            if (anyProd) {
              pId = anyProd._id;
              if (!productDoc) productDoc = anyProd;
            }
          }

          const qty = it.quantity || it.pieces || 1;
          const uPrice = it.unitPrice || it.mrp || 0;
          const lineTot = it.totalPrice || (qty * uPrice);
          const taxPct = it.taxPercent !== undefined ? it.taxPercent : 5;
          const gstAmt = (lineTot * taxPct) / 100;

          await InvoiceItemModel.create({
            invoiceId: invoiceDoc._id,
            productId: pId,
            productName: it.productName || it.name || 'Product',
            quantity: qty,
            unit: it.unit || 'PCS',
            unitPrice: it.mrp || uPrice,
            marginPct: it.discountPercent || 0,
            sellingPrice: uPrice,
            gstPercent: taxPct,
            gstAmount: gstAmt,
            lineTotal: lineTot,
            costPrice: productDoc?.costPrice || 0,
            totalCost: (productDoc?.costPrice || 0) * qty,
            profit: lineTot - ((productDoc?.costPrice || 0) * qty)
          }).catch(err => console.warn('Failed to save InvoiceItem:', err.message));
        }
      }

      // 4. Update quotation record with official invoice reference & approval reason
      quotation.status = 'APPROVED';
      quotation.invoiceNo = finalInvoiceNo;
      quotation.invoiceId = invoiceDoc._id;
      quotation.invoiceDate = finalInvoiceDate;
      quotation.customerName = custName;
      quotation.customerPhone = custPhone;
      quotation.customerAddress = custAddress;
      quotation.customerGstAddress = custGstAddress;
      quotation.approvedBy = req.user.id;
      quotation.approvedAt = finalInvoiceDate;
      quotation.adminRemarks = adminRemarks || '';
      await quotation.save();

      // Auto-create idempotent dispatch & persist Original Invoice PDF without deducting warehouse stock
      let autoDispatch = null;
      try {
        const { ensureDispatchForInvoice } = require('../dispatches/dispatchAutomation.service');
        const dspRes = await ensureDispatchForInvoice(invoiceDoc._id, {
          triggerBy: req.user.id,
          orderSource: 'CRM_SALES',
          orderRemarks: adminRemarks || quotation.specialTerms || ''
        });
        autoDispatch = dspRes?.dispatch || null;
      } catch (dspErr) {
        console.warn('[AutoDispatch] Quotation approval dispatch warning:', dspErr.message);
      }

      return res.json({
        success: true,
        message: `Quotation approved and official Invoice ${finalInvoiceNo} generated successfully!`,
        data: quotation,
        dispatch: autoDispatch
      });
    }

    if (status === 'REJECTED') {
      quotation.status = 'REJECTED';
      quotation.rejectedBy = req.user.id;
      quotation.rejectedAt = new Date();
      quotation.adminRemarks = adminRemarks || '';
      await quotation.save();

      return res.json({
        success: true,
        message: 'Quotation rejected with reason noted',
        data: quotation
      });
    }

    res.json({ success: true, data: quotation });
  } catch (error) {
    next(error);
  }
};

exports.editQuotationApproval = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      items,
      subtotal,
      discountTotal,
      taxTotal,
      shippingCharges,
      grandTotal,
      adminRemarks,
      customerName,
      customerPhone,
      customerAddress,
      customerGstAddress
    } = req.body;

    const QuotationModel = mongoose.model('Quotation');
    const quotation = await QuotationModel.findById(id);
    if (!quotation) {
      return res.status(404).json({ success: false, message: 'Quotation not found' });
    }

    const cleanVal = (val) => (!val || val === 'undefined' || val === 'null' ? '' : String(val).trim());
    if (customerName !== undefined) quotation.customerName = cleanVal(customerName) || 'Valued Trade Partner';
    if (customerPhone !== undefined) quotation.customerPhone = cleanVal(customerPhone);
    if (customerAddress !== undefined) quotation.customerAddress = cleanVal(customerAddress);
    if (customerGstAddress !== undefined) quotation.customerGstAddress = cleanVal(customerGstAddress);
    if (items && items.length) quotation.items = items;
    if (subtotal !== undefined) quotation.subtotal = parseFloat(subtotal);
    if (discountTotal !== undefined) quotation.discountTotal = parseFloat(discountTotal);
    if (taxTotal !== undefined) quotation.taxTotal = parseFloat(taxTotal);
    if (shippingCharges !== undefined) quotation.shippingCharges = parseFloat(shippingCharges);
    if (grandTotal !== undefined) quotation.grandTotal = parseFloat(grandTotal);
    if (req.body.invoiceNo && typeof req.body.invoiceNo === 'string' && req.body.invoiceNo.trim()) {
      quotation.invoiceNo = req.body.invoiceNo.trim();
    }
    if (req.body.invoiceDate) {
      const parsed = new Date(req.body.invoiceDate);
      if (!isNaN(parsed.getTime())) {
        parsed.setHours(12, 0, 0, 0);
        quotation.invoiceDate = parsed;
      }
    }
    if (adminRemarks) {
      quotation.adminRemarks = adminRemarks;
    }
    await quotation.save();

    // If already linked to an official invoice, sync updated details to invoice as well
    if (quotation.invoiceId) {
      const InvoiceModel = mongoose.model('Invoice');
      const invoiceUpdate = {
        customerName: quotation.customerName,
        customerPhone: quotation.customerPhone,
        customerAddress: quotation.customerAddress,
        customerGstAddress: quotation.customerGstAddress,
        subtotal: quotation.subtotal,
        totalDiscount: quotation.discountTotal || 0,
        totalGst: quotation.taxTotal || 0,
        shippingCharges: quotation.shippingCharges || 0,
        totalAmount: quotation.grandTotal,
        rawItems: quotation.items || []
      };
      if (quotation.invoiceNo) {
        invoiceUpdate.invoiceNo = quotation.invoiceNo;
      }
      if (quotation.invoiceDate) {
        invoiceUpdate.invoiceDate = quotation.invoiceDate;
        invoiceUpdate.createdAt = quotation.invoiceDate;
        invoiceUpdate.dueDate = new Date(quotation.invoiceDate.getTime() + 15 * 86400000);
      }
      await InvoiceModel.updateOne(
        { _id: quotation.invoiceId },
        { $set: invoiceUpdate },
        { timestamps: false }
      ).catch(() => null);
    }

    res.json({
      success: true,
      message: 'Quotation updated and edit reason recorded successfully',
      data: quotation
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteQuotationApproval = async (req, res, next) => {
  try {
    const { id } = req.params;
    const QuotationModel = mongoose.model('Quotation');
    const InvoiceModel = mongoose.model('Invoice');
    const InvoiceItemModel = mongoose.model('InvoiceItem');

    let quotation = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      quotation = await QuotationModel.findById(id);
    }
    if (!quotation) {
      quotation = await QuotationModel.findOne({
        $or: [{ quotationNo: id }, { invoiceNo: id }]
      });
    }

    if (!quotation) {
      const inv = await InvoiceModel.findOne({
        $or: [
          ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: id }] : []),
          { invoiceNo: id }
        ]
      });
      if (inv) {
        await InvoiceItemModel.deleteMany({ invoiceId: inv._id }).catch(() => null);
        await InvoiceModel.findByIdAndDelete(inv._id).catch(() => null);
        return res.json({ success: true, message: `Invoice ${inv.invoiceNo} deleted successfully.` });
      }
      return res.status(404).json({ success: false, message: 'Quotation or invoice record not found.' });
    }

    // 1. Delete associated Invoice & items
    const linkedInvoiceId = quotation.invoiceId;
    const linkedInvoiceNo = quotation.invoiceNo;

    if (linkedInvoiceId) {
      await InvoiceItemModel.deleteMany({ invoiceId: linkedInvoiceId }).catch(() => null);
      await InvoiceModel.findByIdAndDelete(linkedInvoiceId).catch(() => null);
    }
    if (linkedInvoiceNo) {
      const inv = await InvoiceModel.findOne({ invoiceNo: linkedInvoiceNo });
      if (inv) {
        await InvoiceItemModel.deleteMany({ invoiceId: inv._id }).catch(() => null);
        await InvoiceModel.findByIdAndDelete(inv._id).catch(() => null);
      }
    }

    // 2. Delete the quotation itself
    await QuotationModel.findByIdAndDelete(quotation._id);

    res.json({
      success: true,
      message: `Quotation ${quotation.quotationNo || ''} and linked invoices removed successfully.`
    });
  } catch (error) {
    next(error);
  }
};

exports.reviewAmendmentApproval = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, adminRemarks } = req.body;

    const AmendmentModel = mongoose.model('OrderAmendment');
    const updated = await AmendmentModel.findByIdAndUpdate(
      id,
      {
        status,
        adminRemarks: adminRemarks || '',
        reviewedBy: req.user.id,
        reviewedAt: new Date()
      },
      { new: true }
    );

    res.json({ success: true, message: `Amendment request ${status.toLowerCase()}`, data: updated });
  } catch (error) {
    next(error);
  }
};

// 4. Admin Competitor Intelligence Feed
exports.getAdminCompetitorFeed = async (req, res, next) => {
  try {
    const IntelModel = mongoose.model('CompetitorIntel');
    const intelList = await IntelModel.find({})
      .populate('salespersonId', 'name email phone')
      .sort({ createdAt: -1 })
      .limit(100);

    res.json({ success: true, data: intelList });
  } catch (error) {
    next(error);
  }
};

// 5. Admin DAR Summary & Activity Audit
exports.getAdminDarAudit = async (req, res, next) => {
  try {
    let dayStart, dayEnd;
    if (req.query.startDate && req.query.endDate) {
      dayStart = new Date(req.query.startDate);
      dayStart.setHours(0, 0, 0, 0);
      dayEnd = new Date(req.query.endDate);
      dayEnd.setHours(23, 59, 59, 999);
    } else {
      const dateQuery = req.query.date ? new Date(req.query.date) : new Date();
      dayStart = new Date(dateQuery);
      dayStart.setHours(0, 0, 0, 0);
      dayEnd = new Date(dateQuery);
      dayEnd.setHours(23, 59, 59, 999);
    }

    const { salespersonId } = req.query;

    const VisitModel = mongoose.model('Visit');
    const visitFilter = {
      $or: [
        { date: { $gte: dayStart, $lte: dayEnd } },
        { checkInTime: { $gte: dayStart, $lte: dayEnd } },
        { createdAt: { $gte: dayStart, $lte: dayEnd } }
      ]
    };
    if (salespersonId && salespersonId !== 'ALL') {
      visitFilter.salespersonId = salespersonId;
    }

    const visits = await VisitModel.find(visitFilter)
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone')
      .populate('dealerId', 'companyName phone')
      .sort({ checkInTime: -1 });

    const totalSalesValue = visits.reduce((acc, v) => acc + (parseFloat(v.orderValue) || 0), 0);
    const totalCollections = visits.reduce((acc, v) => acc + (parseFloat(v.paymentsCollected) || 0), 0);
    const uniqueAuditVisits = dedupeVisitsByStoreDay(visits);
    const completedVisits = uniqueAuditVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED');
    const revisitsCount = visits.filter(v => v.isRevisit).length;

    // Query Invoices generated by salespeople
    const InvoiceModel = mongoose.model('Invoice');
    const invoiceFilter = {
      createdAt: { $gte: dayStart, $lte: dayEnd }
    };
    if (salespersonId && salespersonId !== 'ALL') {
      invoiceFilter.salespersonId = salespersonId;
    }

    const generatedBills = await InvoiceModel.find(invoiceFilter)
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone')
      .populate('dealerId', 'companyName phone')
      .sort({ createdAt: -1 });

    const totalBillsAmount = generatedBills.reduce((acc, b) => acc + (parseFloat(b.totalAmount) || 0), 0);

    res.json({
      success: true,
      data: {
        date: dayStart.toISOString().split('T')[0],
        totalVisits: uniqueAuditVisits.length,
        completedVisits: completedVisits.length,
        revisitsCount,
        totalSalesValue,
        totalCollections,
        totalBillsCount: generatedBills.length,
        totalBillsAmount,
        visits,
        bills: generatedBills.map(inv => ({
          id: inv._id,
          invoiceNo: inv.invoiceNo,
          salesperson: inv.salespersonId?.name || 'Direct / Store',
          salespersonPhone: inv.salespersonId?.phone || '',
          customerName: inv.customerName || inv.storeId?.name || 'Retail Customer',
          customerAddress: inv.customerAddress || inv.storeId?.address || '',
          customerPhone: inv.customerPhone || inv.storeId?.phone || '',
          totalAmount: inv.totalAmount,
          subtotal: inv.subtotal,
          totalGst: inv.totalGst,
          billingReason: inv.billingReason || 'Spot Sale / Direct Order',
          resultStatus: inv.resultStatus || (inv.status === 'PAID' ? 'COLLECTED' : 'PENDING_PAYMENT'),
          paymentMethod: inv.isCredit ? 'CREDIT' : 'CASH / SPOT',
          status: inv.status,
          date: inv.createdAt,
          dueDate: inv.dueDate
        }))
      }
    });
  } catch (error) {
    next(error);
  }
};

// 6. Admin Field Sales Orders Ledger & Status
exports.getAdminSalesOrders = async (req, res, next) => {
  try {
    const { status, salespersonId, storeId, search } = req.query;
    const FieldOrderModel = mongoose.model('FieldSalesOrder');

    const query = {};
    if (status && status !== 'ALL') query.status = status;
    if (salespersonId) query.salespersonId = salespersonId;
    if (storeId) query.storeId = storeId;
    if (search) {
      query.$or = [
        { orderNumber: new RegExp(search, 'i') },
        { storeName: new RegExp(search, 'i') },
        { salespersonName: new RegExp(search, 'i') }
      ];
    }

    const orders = await FieldOrderModel.find(query)
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone category zones ownerName')
      .populate('dealerId', 'companyName phone gstNumber')
      .sort({ createdAt: -1 });

    const totalOrderValue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const pendingOrdersCount = await FieldOrderModel.countDocuments({ status: 'PENDING' });
    const approvedOrdersCount = await FieldOrderModel.countDocuments({ status: 'APPROVED' });
    const dispatchedOrdersCount = await FieldOrderModel.countDocuments({ status: 'DISPATCHED' });
    const totalOrdersCount = await FieldOrderModel.countDocuments({});

    res.json({
      success: true,
      data: {
        orders,
        totalOrders: totalOrdersCount,
        totalOrderValue,
        pendingOrdersCount,
        approvedOrdersCount,
        dispatchedOrdersCount
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.updateAdminOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, notes, dispatchDetails } = req.body;

    const updateFields = { status };
    if (notes) {
      updateFields.adminNotes = notes;
    }
    if (dispatchDetails) {
      updateFields.dispatchDetails = dispatchDetails;
    }

    const now = new Date();
    if (status === 'APPROVED') updateFields.approvedAt = now;
    if (status === 'DISPATCHED') updateFields.dispatchedAt = now;
    if (status === 'DELIVERED') updateFields.deliveredAt = now;
    if (status === 'CANCELLED') updateFields.cancelledAt = now;

    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const updated = await FieldOrderModel.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { new: true }
    )
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone')
      .populate('dealerId', 'companyName phone');

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Notify Salesperson of Admin Action on their order request
    try {
      const salesRepId = updated.salespersonId?._id || updated.salespersonId;
      if (salesRepId) {
        const NotificationModel = mongoose.model('Notification');
        const storeDisplayName = updated.storeName || updated.storeId?.name || 'Retail Store';
        const actionLabel =
          status === 'APPROVED' ? 'Approved' :
            status === 'DISPATCHED' ? 'Dispatched' :
              status === 'DELIVERED' ? 'Marked Delivered' :
                status === 'CANCELLED' ? 'Rejected/Cancelled' : status;

        await NotificationModel.create({
          userId: salesRepId,
          type: 'ORDER_STATUS_UPDATE',
          title: `Order #${updated.orderNumber} ${actionLabel}`,
          message: `Admin has ${actionLabel.toLowerCase()} order request #${updated.orderNumber} for "${storeDisplayName}" (₹${(updated.totalAmount || 0).toFixed(2)}).${notes ? ` Note: "${notes}"` : ''}`,
          metadata: {
            orderId: updated._id,
            orderNumber: updated.orderNumber,
            status,
            storeName: storeDisplayName,
            totalAmount: updated.totalAmount,
            notes: notes || ''
          }
        });
      }
    } catch (notifErr) {
      console.warn('Could not create notification for salesperson:', notifErr.message);
    }

    res.json({ success: true, message: `Order status updated to ${status}`, data: updated });
  } catch (error) {
    next(error);
  }
};

// 7. Admin Collections & Commitments Audit
exports.getAdminCollections = async (req, res, next) => {
  try {
    const { salespersonId, paymentMethod, startDate, endDate } = req.query;
    const VisitModel = mongoose.model('Visit');
    const CommitmentModel = mongoose.model('PaymentCommitment');

    const visitQuery = { paymentsCollected: { $gt: 0 } };
    if (salespersonId) visitQuery.salespersonId = salespersonId;
    if (paymentMethod && paymentMethod !== 'ALL') visitQuery.paymentMethod = paymentMethod;
    if (startDate || endDate) {
      visitQuery.checkInTime = {};
      if (startDate) visitQuery.checkInTime.$gte = new Date(startDate);
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        visitQuery.checkInTime.$lte = e;
      }
    }

    const collections = await VisitModel.find(visitQuery)
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone')
      .populate('dealerId', 'companyName phone')
      .sort({ checkInTime: -1 });

    const commitments = await CommitmentModel.find({})
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name address phone')
      .sort({ expectedDate: 1 });

    const totalCollected = collections.reduce((acc, c) => acc + (c.paymentsCollected || 0), 0);
    const totalCash = collections.filter(c => c.paymentMethod === 'CASH').reduce((acc, c) => acc + (c.paymentsCollected || 0), 0);
    const totalOnline = collections.filter(c => c.paymentMethod === 'ONLINE' || c.paymentMethod === 'UPI').reduce((acc, c) => acc + (c.paymentsCollected || 0), 0);
    const totalCommitments = commitments.reduce((acc, c) => acc + (c.promisedAmount || 0), 0);

    res.json({
      success: true,
      data: {
        collections,
        commitments,
        totalCollected,
        totalCash,
        totalOnline,
        totalCommitments
      }
    });
  } catch (error) {
    next(error);
  }
};

// 8. Admin Sales Target & Rep Performance Matrix
exports.getAdminPerformance = async (req, res, next) => {
  try {
    const UserModel = mongoose.model('User');
    const ProfileModel = mongoose.model('SalespersonProfile');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const VisitModel = mongoose.model('Visit');

    const salesUsers = await UserModel.find({ role: 'SALESPERSON' }).select('name email phone isActive');
    const userIds = salesUsers.map(u => u._id);
    const profiles = await ProfileModel.find({ userId: { $in: userIds } });
    const profileMap = {};
    profiles.forEach(p => {
      profileMap[p.userId.toString()] = p;
    });

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const performanceList = await Promise.all(salesUsers.map(async (u) => {
      const prof = profileMap[u._id.toString()] || {};
      const target = prof.monthlyTarget || 100000;
      const dailyVisitsTarget = prof.dailyVisitsTarget || 6;

      // Month orders
      const orders = await FieldOrderModel.find({
        salespersonId: u._id,
        createdAt: { $gte: monthStart }
      });
      const actualSales = orders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);

      // Month visits (unique store per salesperson per IST day)
      const visits = await VisitModel.find({
        salespersonId: u._id,
        checkInTime: { $gte: monthStart }
      });
      const uniqueMonthVisits = dedupeVisitsByStoreDay(visits);
      const completedVisits = uniqueMonthVisits.filter(v => v.checkOutTime != null || v.status === 'COMPLETED').length;
      const collectionsTotal = visits.reduce((acc, v) => acc + (v.paymentsCollected || 0), 0);

      const achievementPct = target > 0 ? Math.round((actualSales / target) * 100) : 0;

      return {
        salesperson: u,
        profile: prof,
        monthlyTarget: target,
        actualSales,
        achievementPct,
        dailyVisitsTarget,
        monthVisitsCount: uniqueMonthVisits.length,
        completedVisits,
        collectionsTotal,
        ordersBookedCount: orders.length,
        status: prof.status || 'ACTIVE'
      };
    }));

    // Sort by actualSales desc for leaderboard ranking
    performanceList.sort((a, b) => b.actualSales - a.actualSales);

    res.json({
      success: true,
      data: performanceList
    });
  } catch (error) {
    next(error);
  }
};

// ======================================================
// ADMIN STORE VISITS & ALLOCATIONS
// ======================================================

// Allocate store visit to a salesperson
exports.allocateStoreVisit = async (req, res, next) => {
  try {
    const {
      salespersonId,
      storeId,
      dealerId,
      scheduledDate,
      purpose,
      priority = 'NORMAL',
      remarks
    } = req.body;

    if (!salespersonId) {
      return res.status(400).json({ success: false, message: 'Salesperson assignment is required.' });
    }
    if (!storeId) {
      return res.status(400).json({ success: false, message: 'Store / Outlet selection is required.' });
    }

    const UserModel = mongoose.model('User');
    const StoreModel = mongoose.model('Store');
    const DealerModel = mongoose.model('Dealer');
    const VisitModel = mongoose.model('Visit');

    const salesUser = await UserModel.findById(salespersonId);
    if (!salesUser) {
      return res.status(404).json({ success: false, message: 'Selected salesperson not found.' });
    }

    const store = await StoreModel.findById(storeId);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Selected store not found.' });
    }

    const effectiveDealerId = dealerId || store.dealerId || null;
    const targetDate = scheduledDate ? new Date(scheduledDate) : new Date();

    const newVisit = await VisitModel.create({
      salespersonId: salesUser._id,
      storeId: store._id,
      dealerId: effectiveDealerId,
      visitorName: salesUser.name || 'Field Sales Executive',
      purpose: purpose || 'Store Visit & Order Booking',
      priority: (priority || 'NORMAL').toUpperCase(),
      status: 'SCHEDULED',
      remarks: remarks || '',
      scheduledDate: targetDate,
      date: targetDate,
      verified: false,
      allocatedBy: req.user.id
    });

    const populatedVisit = await VisitModel.findById(newVisit._id)
      .populate('salespersonId', 'name email phone role')
      .populate('storeId', 'name address city phone')
      .populate('dealerId', 'companyName phone city')
      .populate('allocatedBy', 'name email');

    res.status(201).json({
      success: true,
      message: `Store visit successfully allocated to ${salesUser.name}.`,
      data: populatedVisit
    });
  } catch (error) {
    next(error);
  }
};

// Get Today's Visits (or date-filtered visits) with metrics and full details
exports.getAdminTodayVisits = async (req, res, next) => {
  try {
    const VisitModel = mongoose.model('Visit');
    const UserModel = mongoose.model('User');
    const SalespersonProfileModel = mongoose.model('SalespersonProfile');
    const FieldSalesOrderModel = mongoose.model('FieldSalesOrder');

    const { date, salespersonId, status, search } = req.query;

    // Date range calculation (IST +05:30; supports date=ALL for all recent visits)
    let startOfDay = null;
    let endOfDay = null;
    let query = {};
    if (date !== 'ALL') {
      const targetDateStr = date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      startOfDay = new Date(`${targetDateStr}T00:00:00+05:30`);
      endOfDay = new Date(`${targetDateStr}T23:59:59.999+05:30`);
      query = {
        $or: [
          { scheduledDate: { $gte: startOfDay, $lte: endOfDay } },
          { date: { $gte: startOfDay, $lte: endOfDay } },
          { checkInTime: { $gte: startOfDay, $lte: endOfDay } }
        ]
      };
    }

    if (salespersonId && salespersonId !== 'ALL') {
      query.salespersonId = salespersonId;
    }

    if (status && status !== 'ALL') {
      query.status = status;
    }

    let visits = await VisitModel.find(query)
      .populate('salespersonId', 'name email phone role')
      .populate('storeId', 'name address city phone category outstandingBalance creditLimit')
      .populate('dealerId', 'companyName phone city')
      .populate('allocatedBy', 'name email')
      .sort(date === 'ALL' ? { createdAt: -1 } : { scheduledDate: 1, createdAt: -1 })
      .limit(date === 'ALL' ? 100 : 500);

    // Optional text search filter
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      visits = visits.filter(v => {
        const storeName = v.storeId?.name?.toLowerCase() || '';
        const repName = v.salespersonId?.name?.toLowerCase() || '';
        const dealerName = v.dealerId?.companyName?.toLowerCase() || '';
        const purpose = v.purpose?.toLowerCase() || '';
        const city = v.storeId?.city?.toLowerCase() || '';
        return storeName.includes(q) || repName.includes(q) || dealerName.includes(q) || purpose.includes(q) || city.includes(q);
      });
    }

    // Attach salesperson employeeCode & Beat metadata cleanly
    const salesUserIds = [...new Set(visits.map(v => v.salespersonId?._id?.toString()).filter(Boolean))];
    const BeatModel = mongoose.model('Beat');
    const BeatSessionModel = mongoose.model('BeatSession');
    const targetDateStrForBeats = date === 'ALL' ? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : (date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));

    const [profiles, allBeats, beatSessions] = await Promise.all([
      SalespersonProfileModel.find({ userId: { $in: salesUserIds } }),
      BeatModel.find({}).select('name beatCode territory stores').lean().catch(() => []),
      BeatSessionModel.find({ date: targetDateStrForBeats })
        .populate('beatId', 'name beatCode territory stores')
        .populate('salespersonId', 'name phone')
        .lean()
        .catch(() => [])
    ]);
    const profileMap = new Map(profiles.map(p => [p.userId.toString(), p]));
    const beatByStoreMap = new Map();
    const beatByIdMap = new Map();
    for (const b of allBeats) {
      beatByIdMap.set(String(b._id), b.name);
      for (const sid of (b.stores || [])) {
        beatByStoreMap.set(String(sid), b.name);
      }
    }
    const activeBeatByRepMap = new Map();
    const beatSummaries = beatSessions.map(s => {
      const repKey = s.salespersonId?._id ? String(s.salespersonId._id) : String(s.salespersonId || '');
      const bName = s.beatId?.name || 'Beat Route';
      if (repKey && !activeBeatByRepMap.has(repKey)) activeBeatByRepMap.set(repKey, bName);
      const plannedStops = (s.plannedStops || []).length || (s.beatId?.stores || []).length || 0;
      const completedStops = new Set((s.actualStops || []).filter(a => !a.skipped && a.storeId).map(a => String(a.storeId))).size;
      return {
        sessionId: String(s._id),
        beatId: s.beatId?._id ? String(s.beatId._id) : null,
        beatName: bName,
        salespersonId: repKey,
        salespersonName: s.salespersonId?.name || 'Sales Executive',
        status: s.status || 'IN_PROGRESS',
        plannedStops,
        completedStops
      };
    });

    const enrichedVisits = visits.map(v => {
      const visitObj = v.toObject ? v.toObject() : v;
      const repIdStr = visitObj.salespersonId?._id?.toString();
      const storeIdStr = visitObj.storeId?._id?.toString() || (visitObj.storeId ? String(visitObj.storeId) : '');
      visitObj.beatName =
        (storeIdStr && beatByStoreMap.get(storeIdStr)) ||
        (visitObj.storeId?.primaryBeatId && beatByIdMap.get(String(visitObj.storeId.primaryBeatId))) ||
        (repIdStr && activeBeatByRepMap.get(repIdStr)) ||
        null;
      if (repIdStr) {
        const prof = profileMap.get(repIdStr);
        if (prof) {
          visitObj.salespersonProfile = {
            employeeCode: prof.employeeCode,
            designation: prof.designation,
            phone: prof.phone
          };
        }
      }
      return visitObj;
    });

    // Compute live KPI metrics for today (unique store per salesperson per IST day for visit counts)
    const uniqueKpiVisits = dedupeVisitsByStoreDay(enrichedVisits);
    const totalScheduled = uniqueKpiVisits.length;
    const completedCount = uniqueKpiVisits.filter(v => v.status === 'COMPLETED' || (v.checkOutTime && v.outcome)).length;
    const inProgressCount = uniqueKpiVisits.filter(v => v.status === 'IN_PROGRESS' || (v.checkInTime && !v.checkOutTime)).length;
    const pendingCount = uniqueKpiVisits.filter(v => v.status === 'SCHEDULED' || (!v.checkInTime && v.status !== 'COMPLETED' && v.status !== 'CANCELLED')).length;
    const cancelledCount = uniqueKpiVisits.filter(v => v.status === 'CANCELLED' || v.status === 'MISSED').length;
    const revisitsCount = enrichedVisits.filter(v => v.isRevisit).length;

    const todayCollections = enrichedVisits.reduce((sum, v) => sum + (v.paymentsCollected || 0), 0);
    const visitOrderValue = enrichedVisits.reduce((sum, v) => sum + (v.orderValue || 0), 0);

    // Also fetch today's FieldSalesOrder total for accurate booked order value
    const orderDateFilter = (startOfDay && endOfDay) ? { orderDate: { $gte: startOfDay, $lte: endOfDay } } : {};
    const todayOrders = await FieldSalesOrderModel.find(orderDateFilter);
    const fieldOrderTotal = todayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const todayOrderValue = Math.max(visitOrderValue, fieldOrderTotal);

    res.json({
      success: true,
      data: {
        visits: enrichedVisits,
        beatSummaries,
        stats: {
          totalScheduled,
          completedCount,
          inProgressCount,
          pendingCount,
          cancelledCount,
          revisitsCount,
          todayOrderValue,
          todayCollections,
          date: date === 'ALL' ? 'ALL' : (date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

// Admin update / reschedule / cancel visit
exports.updateAdminVisitStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, scheduledDate, salespersonId, remarks, priority } = req.body;

    const VisitModel = mongoose.model('Visit');
    const visit = await VisitModel.findById(id);
    if (!visit) {
      return res.status(404).json({ success: false, message: 'Visit record not found' });
    }

    if (status) visit.status = status;
    if (scheduledDate) {
      visit.scheduledDate = new Date(scheduledDate);
      visit.date = new Date(scheduledDate);
    }
    if (salespersonId) {
      const UserModel = mongoose.model('User');
      const rep = await UserModel.findById(salespersonId);
      if (rep) {
        visit.salespersonId = rep._id;
        visit.visitorName = rep.name;
      }
    }
    if (remarks !== undefined) visit.remarks = remarks;
    if (priority) visit.priority = priority.toUpperCase();

    await visit.save();

    const updated = await VisitModel.findById(id)
      .populate('salespersonId', 'name email phone role')
      .populate('storeId', 'name address city phone')
      .populate('dealerId', 'companyName phone city');

    res.json({ success: true, message: 'Visit record updated successfully', data: updated });
  } catch (error) {
    next(error);
  }
};

exports.recordStockAudit = async (req, res, next) => {
  try {
    const { storeId, dealerId, condition, shelfFacingUnits = 0, damagedUnits = 0, remarks = '', visitId } = req.body;
    const userId = req.user.id;

    const StockAuditModel = mongoose.model('StockAudit');
    const StoreModel = mongoose.model('Store');
    const store = storeId ? await StoreModel.findById(storeId) : null;

    const audit = await StockAuditModel.create({
      storeId,
      dealerId,
      salespersonId: userId,
      visitId,
      condition: condition || 'Stock Sufficient & Good',
      shelfFacingUnits: parseInt(shelfFacingUnits, 10) || 0,
      damagedUnits: parseInt(damagedUnits, 10) || 0,
      remarks: remarks || ''
    });

    notifyAdminOfSalesAction({
      actionType: 'STOCK_AUDIT',
      title: `Shelf Stock Audit: ${store?.name || 'Retail Store'}`,
      message: `${req.user.name || 'Sales Officer'} performed shelf stock audit at ${store?.name || 'store'}. Condition: ${condition || 'Stock Sufficient & Good'}.`,
      salesperson: { id: userId, name: req.user.name, phone: req.user.phone },
      store: { id: store?._id || storeId, name: store?.name, phone: store?.phone, address: store?.address, city: store?.city },
      details:
        `• *Store:* ${store?.name || 'Retail Counter'} (${store?.phone || 'N/A'})
• *Shelf Condition:* ${condition || 'Stock Sufficient & Good'}
• *Shelf Facing Units:* ${shelfFacingUnits} units
• *Damaged / Near Expiry Units:* ${damagedUnits} units
• *Observations / Remarks:* ${remarks || 'None'}`,
      metadata: {
        auditId: audit._id,
        storeId: store?._id || storeId,
        storeName: store?.name,
        condition,
        shelfFacingUnits,
        damagedUnits
      },
      targetUrl: 'https://crm.mansarafoods.com/admin/retail-stores'
    }).catch(err => console.warn('Stock audit notification failed:', err.message));

    res.status(201).json({ success: true, message: 'Stock audit recorded successfully', data: audit });
  } catch (error) {
    next(error);
  }
};

exports.recordStockAdjustment = async (req, res, next) => {
  try {
    const { storeId, actionType = 'RETURN', productId, productName, quantity = 1, replacementProductId, reason = '', remarks = '' } = req.body;
    const userId = req.user.id;

    const StockAdjustmentModel = mongoose.model('StockAdjustment');
    const StoreModel = mongoose.model('Store');
    const store = storeId ? await StoreModel.findById(storeId) : null;

    const adjustment = await StockAdjustmentModel.create({
      storeId,
      salespersonId: userId,
      actionType,
      productId: (productId && mongoose.Types.ObjectId.isValid(productId)) ? productId : undefined,
      productName: productName || 'Product',
      quantity: parseInt(quantity, 10) || 1,
      replacementProductId: (replacementProductId && mongoose.Types.ObjectId.isValid(replacementProductId)) ? replacementProductId : undefined,
      reason,
      remarks
    });

    // Keep StoreStock in sync on RETURN
    if (actionType === 'RETURN' && storeId && productId && mongoose.Types.ObjectId.isValid(productId)) {
      try {
        const StoreStockModel = mongoose.model('StoreStock');
        const ss = await StoreStockModel.findOne({ storeId, productId });
        if (ss) {
          const prev = Number(ss.currentStock) || 0;
          const nextQty = Math.max(0, prev - (parseInt(quantity, 10) || 1));
          ss.currentStock = nextQty;
          ss.history.push({
            action: 'AUDIT_ADJUSTMENT',
            quantityChanged: -(parseInt(quantity, 10) || 1),
            previousStock: prev,
            newStock: nextQty,
            notes: `Stock RETURN: ${reason || remarks || 'Returned'}`,
            updatedBy: userId
          });
          await ss.save();
        }
      } catch (e) { }
    }

    notifyAdminOfSalesAction({
      actionType: 'STOCK_ADJUSTMENT',
      title: `Stock ${actionType}: ${productName || 'Product'} (${quantity} units)`,
      message: `${req.user.name || 'Sales Officer'} processed stock ${actionType.toLowerCase()} (${quantity} units of ${productName || 'product'}) at ${store?.name || 'store'}.`,
      salesperson: { id: userId, name: req.user.name, phone: req.user.phone },
      store: { id: store?._id || storeId, name: store?.name, phone: store?.phone, address: store?.address, city: store?.city },
      details:
        `• *Action Type:* Stock ${actionType}
• *Store:* ${store?.name || 'Retail Counter'} (${store?.phone || 'N/A'})
• *Product:* ${productName || 'Product'}
• *Quantity:* ${quantity} unit(s)
• *Reason:* ${reason || 'Damaged / Expiry replacement'}
• *Remarks:* ${remarks || 'None'}`,
      metadata: {
        adjustmentId: adjustment._id,
        storeId: store?._id || storeId,
        storeName: store?.name,
        actionType,
        quantity,
        productName
      },
      targetUrl: 'https://crm.mansarafoods.com/admin/retail-stores'
    }).catch(err => console.warn('Stock adjustment notification failed:', err.message));

    res.status(201).json({ success: true, message: `Stock ${actionType.toLowerCase()} recorded successfully`, data: adjustment });
  } catch (error) {
    next(error);
  }
};

// Update StoreStock & store.stockConfig directly from Field Sales Store Visit page
exports.updateFieldStoreStock = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { productId, currentStock, notes = '' } = req.body;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Valid Store ID is required' });
    }
    if (!productId || !mongoose.Types.ObjectId.isValid(productId) || currentStock === undefined) {
      return res.status(400).json({ success: false, message: 'Valid Product ID and currentStock are required' });
    }

    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const ProductModel = mongoose.model('Product');
    const product = await ProductModel.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const newStockQty = Math.max(0, parseInt(currentStock, 10) || 0);
    const StoreStockModel = mongoose.model('StoreStock');
    let record = await StoreStockModel.findOne({ storeId: id, productId });
    const prevStockQty = record ? (Number(record.currentStock) || 0) : 0;
    const change = newStockQty - prevStockQty;

    if (record) {
      record.currentStock = newStockQty;
      record.updatedBy = req.user.id;
      record.lastAuditAt = new Date();
      if (change > 0) record.lastRestockedAt = new Date();
      record.history.push({
        action: 'MANUAL_UPDATE',
        quantityChanged: change,
        previousStock: prevStockQty,
        newStock: newStockQty,
        notes: (notes || '').trim() || `Updated during store visit by ${req.user.name || 'Sales Officer'}`,
        updatedBy: req.user.id,
        date: new Date()
      });
      await record.save();
    } else {
      record = await StoreStockModel.create({
        storeId: id,
        productId,
        currentStock: newStockQty,
        minThreshold: 10,
        updatedBy: req.user.id,
        lastRestockedAt: newStockQty > 0 ? new Date() : undefined,
        lastAuditAt: new Date(),
        history: [{
          action: 'INITIAL',
          quantityChanged: newStockQty,
          previousStock: 0,
          newStock: newStockQty,
          notes: (notes || '').trim() || `Initial stock update during store visit by ${req.user.name || 'Sales Officer'}`,
          updatedBy: req.user.id,
          date: new Date()
        }]
      });
    }

    if (!store.stockConfig) store.stockConfig = [];
    const cfgIdx = store.stockConfig.findIndex(c => String(c.productId) === String(productId));
    if (cfgIdx >= 0) {
      store.stockConfig[cfgIdx].currentStock = newStockQty;
    } else {
      store.stockConfig.push({
        productId: product._id,
        productName: product.name,
        assignedStock: newStockQty,
        currentStock: newStockQty,
        price: product.price || product.mrp || 0
      });
    }
    await store.save();

    res.json({
      success: true,
      message: `Store stock updated for ${product.name} (${newStockQty} units)`,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// GSTIN lookup & registered Principal Place of Business address resolver for Shop Registration
const formatPradrAddress = (pradr) => {
  if (!pradr) return '';
  if (typeof pradr.adr === 'string' && pradr.adr.trim()) return pradr.adr.trim();
  const a = pradr.addr || pradr;
  return [a.bno, a.flno, a.bnm, a.st, a.loc, a.city, a.dst, a.stcd, a.pncd]
    .map(v => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
};

const decodeHtmlEntities = (str) => String(str || '')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#x27;|&#39;/g, "'")
  .replace(/,\s*,+/g, ', ')
  .replace(/\s+/g, ' ')
  .trim();

exports.lookupGstin = async (req, res) => {
  const gstin = String(req.params.gstin || '').trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    return res.status(400).json({ success: false, message: 'Invalid 15-character GSTIN format' });
  }
  const GST_STATE_CODES = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
    '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
    '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
    '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
    '24': 'Gujarat', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '32': 'Kerala',
    '33': 'Tamil Nadu', '34': 'Puducherry', '36': 'Telangana', '37': 'Andhra Pradesh'
  };
  const stateCode = gstin.slice(0, 2);
  const state = GST_STATE_CODES[stateCode] || 'India';
  const pan = gstin.slice(2, 12);
  const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${gstin} GST address`)}`;

  let legalName = '';
  let tradeName = '';
  let gstAddress = '';
  let gstCity = '';
  let gstState = state;
  let gstPincode = '';
  let source = 'format_verified';

  // 0. Check existing CRM Store / Dealer records first (instant cache hit)
  try {
    const StoreModel = mongoose.model('Store');
    const DealerModel = mongoose.model('Dealer');
    const [existingStore, existingDealer] = await Promise.all([
      StoreModel.findOne({ gstNumber: gstin, $or: [{ gstAddress: { $nin: [null, ''] } }, { address: { $nin: [null, ''] } }] })
        .select('name gstLegalName gstAddress gstCity gstState gstPincode address city state pincode')
        .lean(),
      DealerModel.findOne({ gstNumber: gstin, $or: [{ gstAddress: { $nin: [null, ''] } }, { address: { $nin: [null, ''] } }] })
        .select('companyName gstAddress address city state pincode')
        .lean()
    ]);
    if (existingStore && (existingStore.gstAddress || existingStore.address)) {
      legalName = existingStore.gstLegalName || existingStore.name || '';
      tradeName = existingStore.name || '';
      gstAddress = existingStore.gstAddress || existingStore.address || '';
      gstCity = existingStore.gstCity || existingStore.city || '';
      gstState = existingStore.gstState || existingStore.state || state;
      gstPincode = existingStore.gstPincode || existingStore.pincode || '';
      if (gstAddress) source = 'crm_cache';
    } else if (existingDealer && (existingDealer.gstAddress || existingDealer.address)) {
      legalName = existingDealer.companyName || '';
      tradeName = existingDealer.companyName || '';
      gstAddress = existingDealer.gstAddress || existingDealer.address || '';
      gstCity = existingDealer.city || '';
      gstState = existingDealer.state || state;
      gstPincode = existingDealer.pincode || '';
      if (gstAddress) source = 'crm_cache';
    }
  } catch (e) {
    // non-fatal
  }

  // 1. Official GSTIN Check API (if GSTIN_CHECK_API_KEY is configured)
  const gstinCheckKey = process.env.GSTIN_CHECK_API_KEY;
  if (gstinCheckKey && !gstAddress) {
    try {
      const apiRes = await axios.get(`https://sheet.gstincheck.co.in/check/${gstinCheckKey}/${gstin}`, { timeout: 6000 });
      const d = apiRes.data?.data;
      if (apiRes.data?.flag && d) {
        legalName = d.lgnm || d.tradeNam || '';
        tradeName = d.tradeNam || d.lgnm || '';
        const addrObj = d.pradr?.addr || {};
        gstAddress = formatPradrAddress(d.pradr);
        gstCity = addrObj.dst || addrObj.city || addrObj.loc || '';
        gstState = addrObj.stcd || state;
        gstPincode = addrObj.pncd || '';
        if (gstAddress) source = 'gstincheck';
      }
    } catch (e) {
      console.warn('GSTINCheck lookup failed:', e.message);
    }
  }

  // 2. AppyFlow GST API (if APPYFLOW_KEY_SECRET is configured)
  const appyFlowKey = process.env.APPYFLOW_KEY_SECRET;
  if (appyFlowKey && !gstAddress) {
    try {
      const apiRes = await axios.get(`https://appyflow.in/api/verifyGST?gstNo=${encodeURIComponent(gstin)}&key_secret=${encodeURIComponent(appyFlowKey)}`, { timeout: 6000 });
      const info = apiRes.data?.taxpayerInfo || apiRes.data;
      if (info && !apiRes.data?.error) {
        legalName = legalName || info.lgnm || info.tradeNam || '';
        tradeName = tradeName || info.tradeNam || info.lgnm || '';
        const addrObj = info.pradr?.addr || {};
        gstAddress = formatPradrAddress(info.pradr);
        gstCity = gstCity || addrObj.dst || addrObj.city || addrObj.loc || '';
        gstState = addrObj.stcd || gstState;
        gstPincode = gstPincode || addrObj.pncd || '';
        if (gstAddress) source = 'appyflow';
      }
    } catch (e) {
      console.warn('AppyFlow GST lookup failed:', e.message);
    }
  }

  // 3. Google Custom Search JSON API (if GOOGLE_SEARCH_API_KEY + GOOGLE_SEARCH_CX are configured)
  const googleSearchKey = process.env.GOOGLE_SEARCH_API_KEY || process.env.GOOGLE_API_KEY;
  const googleSearchCx = process.env.GOOGLE_SEARCH_CX;
  if (googleSearchKey && googleSearchCx && !gstAddress) {
    try {
      const cseRes = await axios.get('https://www.googleapis.com/customsearch/v1', {
        params: { key: googleSearchKey, cx: googleSearchCx, q: `${gstin} GST address` },
        timeout: 6000
      });
      const items = cseRes.data?.items || [];
      for (const item of items.slice(0, 3)) {
        const snippet = String(item.snippet || '').replace(/\s+/g, ' ').trim();
        const title = String(item.title || '').trim();
        if (!tradeName && title) {
          tradeName = title.split(/[-|•]/)[0].trim();
        }
        const addrMatch = snippet.match(/(?:Principal Place of Business|Address)\s*[:\-]\s*([^.;\n]{12,220})/i);
        const pinMatch = snippet.match(/\b([1-9][0-9]{5})\b/);
        if (pinMatch && !gstPincode) gstPincode = pinMatch[1];
        if (addrMatch && addrMatch[1]) {
          gstAddress = addrMatch[1].trim();
          source = 'google_search';
          break;
        }
      }
    } catch (e) {
      console.warn('Google Custom Search GST lookup failed:', e.message);
    }
  }

  // 4. Public Indian GST Directory Lookup (no CAPTCHA, no API key required)
  if (!gstAddress) {
    try {
      const piceRes = await axios.get(`https://piceapp.com/gst-number-search/${gstin}/`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml'
        },
        timeout: 7000
      });
      const html = String(piceRes.data || '');
      const legalMatch = html.match(/Legal Name Of Business<\/h2><h3[^>]*>([^<]+)<\/h3>/i);
      const tradeMatch = html.match(/Trade Name<\/h2><h3[^>]*>([^<]+)<\/h3>/i);
      const addrMatch = html.match(/Principal place of Business<\/h2><h3[^>]*>([^<]+)<\/h3>/i);

      if (legalMatch?.[1] && !legalName) legalName = decodeHtmlEntities(legalMatch[1]);
      if (tradeMatch?.[1] && !tradeName) tradeName = decodeHtmlEntities(tradeMatch[1]);
      if (addrMatch?.[1]) {
        const rawAddr = decodeHtmlEntities(addrMatch[1]);
        if (rawAddr && !/^[-n/a\s]+$/i.test(rawAddr)) {
          gstAddress = rawAddr;
          const pinMatch = rawAddr.match(/\b([1-9][0-9]{5})\b/);
          if (pinMatch && !gstPincode) gstPincode = pinMatch[1];
          const parts = rawAddr.split(',').map(p => p.trim()).filter(Boolean);
          if (parts.length >= 3 && !gstCity) {
            const candidate = parts[parts.length - 3];
            if (candidate && !/^[0-9]{6}$/.test(candidate)) gstCity = candidate;
          }
          source = 'gst_directory';
        }
      }
    } catch (e) {
      // Fall through cleanly to next source
    }
  }

  // 5. Public GSTIN Metadata API (Razorpay public GST endpoint)
  if (!gstAddress || !legalName) {
    try {
      const rpRes = await axios.get(`https://razorpay.com/api/gstin/${gstin}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        timeout: 6000
      });
      const details = rpRes.data?.enrichment_details?.online_provider?.details;
      if (details) {
        if (!legalName && details.legal_name?.value) legalName = decodeHtmlEntities(details.legal_name.value);
        if (!tradeName && details.trade_name?.value) tradeName = decodeHtmlEntities(details.trade_name.value);
        if (!gstCity && details.state_jurisdiction?.value) gstCity = decodeHtmlEntities(details.state_jurisdiction.value);
        if (!gstAddress && details.primary_address?.value) {
          gstAddress = decodeHtmlEntities(details.primary_address.value);
          const pinMatch = gstAddress.match(/\b([1-9][0-9]{5})\b/);
          if (pinMatch && !gstPincode) gstPincode = pinMatch[1];
          source = 'razorpay_gst';
        }
      }
    } catch (e) {
      // Non-fatal
    }
  }

  // 6. Optional Google Places Text Search enrichment ONLY when tradeName/storeName is available & GOOGLE_MAPS_API_KEY is set
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const queryName = String(req.query?.storeName || tradeName || legalName || '').trim();
  const queryCity = String(req.query?.city || gstCity || '').trim();
  if (mapsKey && !gstAddress && queryName) {
    try {
      const textQuery = [queryName, queryCity || state, 'India'].filter(Boolean).join(' ');
      const placeRes = await axios.get('https://maps.googleapis.com/maps/api/place/textsearch/json', {
        params: { query: textQuery, key: mapsKey },
        timeout: 5000
      });
      const top = placeRes.data?.results?.[0];
      if (top?.formatted_address) {
        gstAddress = top.formatted_address;
        const pinMatch = gstAddress.match(/\b([1-9][0-9]{5})\b/);
        if (pinMatch && !gstPincode) gstPincode = pinMatch[1];
        source = 'google_places';
      }
    } catch (e) {
      console.warn('Google Places GST address fallback failed:', e.message);
    }
  }

  return res.json({
    success: true,
    data: {
      gstin,
      stateCode,
      state,
      pan,
      legalName,
      tradeName,
      gstAddress,
      gstCity,
      gstState,
      gstPincode,
      addressFound: Boolean(gstAddress),
      source,
      googleSearchUrl,
      valid: true
    }
  });
};

// Live Traffic & Travel ETA (Google Maps Distance Matrix when GOOGLE_MAPS_API_KEY is set, Haversine fallback otherwise)
const travelEtaCache = new Map();
exports.getTravelEta = async (req, res, next) => {
  try {
    const { origin, destinations = [] } = req.body;
    if (!origin?.lat || !origin?.lng || !Array.isArray(destinations) || destinations.length === 0) {
      return res.status(400).json({ success: false, message: 'origin { lat, lng } and destinations[] are required' });
    }

    const oLat = parseFloat(origin.lat);
    const oLng = parseFloat(origin.lng);
    const validDests = destinations
      .filter(d => d && d.id && d.lat != null && d.lng != null)
      .slice(0, 25);

    if (validDests.length === 0) {
      return res.json({ success: true, source: 'gps_estimate', data: {} });
    }

    const haversineKm = (lat1, lon1, lat2, lon2) => {
      const toRad = (v) => (v * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const cacheKey = `${oLat.toFixed(3)},${oLng.toFixed(3)}:${validDests.map(d => d.id).join(',')}`;
    const cached = travelEtaCache.get(cacheKey);
    if (cached && (Date.now() - cached.ts) < 3 * 60 * 1000) {
      return res.json({ success: true, source: cached.source, data: cached.data });
    }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    const resultMap = {};
    let source = 'gps_estimate';

    if (apiKey) {
      try {
        const destParam = validDests.map(d => `${parseFloat(d.lat)},${parseFloat(d.lng)}`).join('|');
        const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${oLat},${oLng}&destinations=${encodeURIComponent(destParam)}&departure_time=now&traffic_model=best_guess&key=${encodeURIComponent(apiKey)}`;
        const gmRes = await axios.get(url, { timeout: 6000 });
        const elements = gmRes.data?.rows?.[0]?.elements;
        if (gmRes.data?.status === 'OK' && Array.isArray(elements) && elements.length === validDests.length) {
          source = 'google_traffic';
          validDests.forEach((d, idx) => {
            const el = elements[idx];
            if (el?.status === 'OK') {
              const baseSec = el.duration?.value || 0;
              const trafficSec = el.duration_in_traffic?.value || baseSec;
              const mins = Math.max(1, Math.round(trafficSec / 60));
              const ratio = baseSec > 0 ? trafficSec / baseSec : 1;
              const trafficLevel = ratio >= 1.35 ? 'HEAVY' : ratio >= 1.15 ? 'MODERATE' : 'NORMAL';
              resultMap[String(d.id)] = {
                distanceText: el.distance?.text || '',
                durationText: el.duration_in_traffic?.text || el.duration?.text || `${mins} min`,
                durationMinutes: mins,
                trafficLevel,
                source: 'google_traffic'
              };
            }
          });
        }
      } catch (gmErr) {
        console.warn('Google Distance Matrix failed, using GPS fallback:', gmErr.message);
      }
    }

    // Fill any missing destinations with GPS road-distance estimate
    for (const d of validDests) {
      const idKey = String(d.id);
      if (!resultMap[idKey]) {
        const straightKm = haversineKm(oLat, oLng, parseFloat(d.lat), parseFloat(d.lng));
        const roadKm = straightKm * 1.3;
        const mins = Math.max(3, Math.round((roadKm / 22) * 60 + 2));
        resultMap[idKey] = {
          distanceText: `${roadKm.toFixed(1)} km`,
          durationText: `~${mins} min`,
          durationMinutes: mins,
          trafficLevel: 'NORMAL',
          source: 'gps_estimate'
        };
      }
    }

    travelEtaCache.set(cacheKey, { ts: Date.now(), source, data: resultMap });
    if (travelEtaCache.size > 50) {
      travelEtaCache.delete(travelEtaCache.keys().next().value);
    }

    res.json({ success: true, source, data: resultMap });
  } catch (error) {
    next(error);
  }
};

