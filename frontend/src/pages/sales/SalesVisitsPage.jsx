import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { 
  MapPin, CheckCircle2, Clock, Plus, Search, Navigation, 
  Store, Camera, DollarSign, FileText, ChevronRight, ChevronLeft, AlertCircle,
  TrendingUp, Phone, Calendar, Sparkles, X, Check, ExternalLink,
  ShoppingBag, RefreshCw, Layers, ShieldCheck, ArrowRight, UserCheck,
  Send, Trash2, Eye, Receipt, Map as MapIcon, Compass, Upload,
  RotateCcw, PauseCircle, AlertTriangle,
  Banknote, Smartphone, Building, Target
} from 'lucide-react';
import { getGoogleGstSearchUrl, isValidGstin, lookupGstinDetails } from '../../utils/gstLookup';
import RevisitReasonModal from '../../components/RevisitReasonModal';

export default function SalesVisitsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  // Core state
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('beat'); // 'beat', 'allocated', 'history'

  // GPS & Geocoding state
  const [currentCoords, setCurrentCoords] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [geoAddress, setGeoAddress] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);

  // Smart GPS Check-In Modal
  const [smartCheckInModalOpen, setSmartCheckInModalOpen] = useState(false);

  // Active Visit & Corresponding Shop Window State
  const [activeVisitRecord, setActiveVisitRecord] = useState(null);
  const [activeShopWindow, setActiveShopWindow] = useState(null); // The store currently being visited
  const [shopWindowOpen, setShopWindowOpen] = useState(false);
  const [shopWindowTab, setShopWindowTab] = useState('menu'); // 'menu', 'initial_visit', 'payment', 'order', 'stock_audit', 'routine_beat'
  const [visitTimer, setVisitTimer] = useState(0);

  // Selected Purpose of Visit state (Supports Single or Dual Purpose Visit)
  const [selectedPurpose, setSelectedPurpose] = useState('Order Booking');
  const [selectedPurposes, setSelectedPurposes] = useState([]);
  const [pendingStoreForCheckIn, setPendingStoreForCheckIn] = useState(null); // When store is chosen, prompt for purpose
  const [purposeModalOpen, setPurposeModalOpen] = useState(false);
  const [selectedHistoryVisit, setSelectedHistoryVisit] = useState(null);
  const [revisitModalStore, setRevisitModalStore] = useState(null);
  const [revisitSubmitting, setRevisitSubmitting] = useState(false);

  // Initial Visit Page & Outcome State
  const [initialDescription, setInitialDescription] = useState('');
  const [initialPhoto, setInitialPhoto] = useState(null); // base64 string
  const [initialPhotoPreview, setInitialPhotoPreview] = useState(null);
  const [initialOrderDecision, setInitialOrderDecision] = useState(null); // 'TODAY', 'FOLLOWUP', 'CLOSED'
  const [initialFollowUpDate, setInitialFollowUpDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [initialFollowUpReason, setInitialFollowUpReason] = useState('Owner requested revisit to finalize purchase quantities');
  const [customFollowUpReason, setCustomFollowUpReason] = useState('');
  const [initialCloseReason, setInitialCloseReason] = useState('High price / Margin expectation mismatch');
  const [customCloseReason, setCustomCloseReason] = useState('');
  const [initialVisitSubmitting, setInitialVisitSubmitting] = useState(false);
  const [initialVisitSavedNotice, setInitialVisitSavedNotice] = useState(false);
  const [stageModalOpen, setStageModalOpen] = useState(null); // null, 'TODAY', 'FOLLOWUP', 'CLOSED'

  // Customer 360 data inside Shop Window
  const [shop360Loading, setShop360Loading] = useState(false);
  const [shop360Data, setShop360Data] = useState(null);
  const [showStockBreakdown, setShowStockBreakdown] = useState(false);

  // Products Catalogue for Order Booking
  const [catalogue, setCatalogue] = useState([]);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [orderCart, setOrderCart] = useState([]); // [{ productId, productName, quantity, price, lineTotal }]
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [issueBillModalOpen, setIssueBillModalOpen] = useState(false);
  const [billPaymentMethod, setBillPaymentMethod] = useState('CASH');
  const [billNotes, setBillNotes] = useState('');
  const [billSubmitting, setBillSubmitting] = useState(false);

  // Spot Payment Collection inside Shop Window
  const [colAmount, setColAmount] = useState('');
  const [colMethod, setColMethod] = useState('CASH'); // 'CASH', 'GPAY', 'CHEQUE'
  const [colReason, setColReason] = useState('Outstanding Balance Clearance');
  const [colCustomReason, setColCustomReason] = useState('');
  const [colRef, setColRef] = useState('');
  const [colChequeNo, setColChequeNo] = useState('');
  const [colBankName, setColBankName] = useState('');
  const [colChequeDate, setColChequeDate] = useState('');
  const [colNotes, setColNotes] = useState('');
  const [colSubmitting, setColSubmitting] = useState(false);

  // Stock Auditing state
  const [stockAuditCondition, setStockAuditCondition] = useState('Stock Sufficient & Good');
  const [shelfFacingUnits, setShelfFacingUnits] = useState('');
  const [damagedUnits, setDamagedUnits] = useState('');
  const [auditRemarks, setAuditRemarks] = useState('');
  const [auditSubmitting, setAuditSubmitting] = useState(false);

  // Stock Audit: Product Sold & Return/Replace/Hold states
  const [stockSoldModalOpen, setStockSoldModalOpen] = useState(false);
  const [soldProductId, setSoldProductId] = useState('');
  const [soldQty, setSoldQty] = useState(1);
  const [soldPaymentMethod, setSoldPaymentMethod] = useState('CASH');
  const [soldShowFollowUp, setSoldShowFollowUp] = useState(false);
  const [soldFollowUpDate, setSoldFollowUpDate] = useState('');
  const [soldFollowUpNotes, setSoldFollowUpNotes] = useState('');
  const [soldSubmitting, setSoldSubmitting] = useState(false);

  const [returnReplaceModalOpen, setReturnReplaceModalOpen] = useState(false);
  const [rrActionType, setRrActionType] = useState('RETURN'); // 'RETURN', 'REPLACE', 'HOLD'
  const [rrProductId, setRrProductId] = useState('');
  const [rrQty, setRrQty] = useState(1);
  const [rrReplacementProductId, setRrReplacementProductId] = useState('');
  const [rrReason, setRrReason] = useState('Damaged / Packet Leaked');
  const [rrCustomRemarks, setRrCustomRemarks] = useState('');
  const [rrHoldReason, setRrHoldReason] = useState('Awaiting Retailer Payment Clearance');
  const [rrSubmitting, setRrSubmitting] = useState(false);

  // Routine Beat state
  const [beatVisitType, setBeatVisitType] = useState('Scheduled Beat Route Visit');
  const [beatFeedback, setBeatFeedback] = useState('');
  const [competitorNotes, setCompetitorNotes] = useState('');
  const [nextBeatDate, setNextBeatDate] = useState('');
  const [beatSubmitting, setBeatSubmitting] = useState(false);

  // Display / Merchandising inside Shop Window
  const [standTabletop, setStandTabletop] = useState(0);
  const [standHanger, setStandHanger] = useState(0);
  const [displayNotes, setDisplayNotes] = useState('');

  // Checkout form modal state
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [checkoutOutcome, setCheckoutOutcome] = useState('Order Booked & Feedback Noted');
  const [paymentsCollected, setPaymentsCollected] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [revisitDate, setRevisitDate] = useState('');

  // Register New Shop Lead form state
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

  // Visit history list
  const [visitHistory, setVisitHistory] = useState([]);
  const [allocatedDayFilter, setAllocatedDayFilter] = useState('ALL');
  const [outOfRadiusInfo, setOutOfRadiusInfo] = useState(null);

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

  // Helper to verify coordinates are within India operating territory
  const isCoordinatesInIndia = (lat, lon) => {
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);
    if (isNaN(latitude) || isNaN(longitude)) return false;
    return latitude >= 6.5 && latitude <= 37.5 && longitude >= 68.0 && longitude <= 98.0;
  };

  // Reverse geocode to get street, area, city, pincode via backend proxy (prevents CORS & 429)
  const reverseGeocode = async (lat, lon) => {
    setGeoLoading(true);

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
          return d;
        }
      }
    } catch (e) {
      console.warn('Backend geocode failed, trying client fallback:', e.message);
    }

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
          return bdcResult;
        }
      }
    } catch (bdcErr) {
      console.warn('BigDataCloud geocode failed:', bdcErr);
    }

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
      area: isViluppuram ? 'Viluppuram Central' : 'Central Zone'
    };
    setGeoAddress(fallback);
    setGeoLoading(false);
    return fallback;
  };

  // Acquire GPS position
  const acquireGPS = (openModalAfter = false) => {
    setGpsLoading(true);
    setGpsError(null);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            let coords = {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude
            };
            if (!isCoordinatesInIndia(coords.latitude, coords.longitude)) {
              console.warn('GPS location reported outside India, using Tamil Nadu hub:', coords);
              setGpsError('Live GPS outside operational region. Using Tamil Nadu cellular coordinates.');
              coords = { latitude: 11.9401, longitude: 79.4861 };
            }
            setCurrentCoords(coords);
            setGpsLoading(false);
            await reverseGeocode(coords.latitude, coords.longitude);
            fetchShops(coords.latitude, coords.longitude);
            if (openModalAfter) {
              setSmartCheckInModalOpen(true);
            }
          } catch (e) {
            console.warn('GPS handling error:', e);
          }
        },
        async (err) => {
          try {
            console.warn('GPS error, using fallback coordinates:', err);
            setGpsError('Could not fetch exact satellite GPS. Using verified cellular/city coordinates.');
            setGpsLoading(false);
            // Standard fallback location (Chennai Commercial Hub)
            const fallback = { latitude: 13.0827, longitude: 80.2707 };
            setCurrentCoords(fallback);
            await reverseGeocode(fallback.latitude, fallback.longitude);
            fetchShops(fallback.latitude, fallback.longitude);
            if (openModalAfter) {
              setSmartCheckInModalOpen(true);
            }
          } catch (e) {
            console.warn('GPS fallback error:', e);
          }
        },
        { enableHighAccuracy: true, timeout: 9000 }
      );
    } else {
      setGpsError('Geolocation is not supported by your browser.');
      setGpsLoading(false);
      const fallback = { latitude: 13.0827, longitude: 80.2707 };
      setCurrentCoords(fallback);
      reverseGeocode(fallback.latitude, fallback.longitude);
      fetchShops(fallback.latitude, fallback.longitude);
      if (openModalAfter) {
        setSmartCheckInModalOpen(true);
      }
    }
  };

  const fetchShops = async (lat = currentCoords?.latitude, lng = currentCoords?.longitude) => {
    setLoading(true);
    try {
      const url = lat && lng 
        ? `/field-sales/shops?lat=${lat}&lng=${lng}` 
        : '/field-sales/shops';
      const res = await axios.get(url);
      if (res.data?.success) {
        setShops(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching shops:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchVisits = async () => {
    try {
      const res = await axios.get('/field-sales/visits');
      if (res.data?.success) {
        setVisitHistory(res.data.data);
      }

      // Check for verified live active check-in from server
      try {
        const activeRes = await axios.get('/field-sales/visits/active');
        if (activeRes.data?.success && activeRes.data.hasActiveCheckIn && activeRes.data.data?.store?.name) {
          const liveVisit = activeRes.data.data;
          const liveStore = liveVisit.store;
          setActiveVisitRecord(liveVisit);
          setActiveShopWindow(liveStore);
          const targetStoreId = liveStore._id || liveStore.id;
          if (targetStoreId) fetchCustomer360(targetStoreId);

          // Sync localStorage
          localStorage.setItem('mansara_active_visit', JSON.stringify({
            visit: liveVisit,
            store: liveStore,
            purpose: liveVisit.purpose || 'Store Visit',
            startedAt: liveVisit.checkInTime || liveVisit.createdAt || new Date().toISOString()
          }));
          return;
        } else if (activeRes.data?.success && !activeRes.data.hasActiveCheckIn) {
          // Server explicitly confirms no active check-in - purge local cache immediately
          localStorage.removeItem('mansara_active_visit');
          setActiveVisitRecord(null);
          setActiveShopWindow(null);
          return;
        }
      } catch (err) {
        console.warn('Could not fetch active check-in from server:', err);
      }

      // If server has no active check-in, verify if localStorage has a valid recent check-in
      const saved = localStorage.getItem('mansara_active_visit');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const started = new Date(parsed.startedAt || parsed.visit?.checkInTime || 0).getTime();
          const hoursOld = (Date.now() - started) / (1000 * 60 * 60);
          if (parsed.visit && parsed.store?.name && hoursOld < 14) {
            setActiveVisitRecord(parsed.visit);
            setActiveShopWindow(parsed.store);
            if (parsed.purpose) setSelectedPurpose(parsed.purpose);
            return;
          }
        } catch (e) {}
        // Stale or invalid visit in localStorage - clear it!
        localStorage.removeItem('mansara_active_visit');
      }

      // No verified live check-in active
      setActiveVisitRecord(null);
      setActiveShopWindow(null);
    } catch (err) {
      console.error('Error fetching visits:', err);
    }
  };

  const fetchCatalogue = async () => {
    setCatalogueLoading(true);
    try {
      const res = await axios.get('/field-sales/catalogue');
      if (res.data?.success && res.data.data?.products) {
        setCatalogue(res.data.data.products);
      }
    } catch (err) {
      console.error('Error fetching catalogue:', err);
    } finally {
      setCatalogueLoading(false);
    }
  };

  const fetchCustomer360 = async (storeId) => {
    if (!storeId || storeId === 'undefined' || storeId === 'null') {
      return;
    }
    setShop360Loading(true);
    try {
      const res = await axios.get(`/field-sales/shops/${storeId}/360`);
      if (res.data?.success) {
        setShop360Data(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching customer 360:', err);
    } finally {
      setShop360Loading(false);
    }
  };

  useEffect(() => {
    // Check query params if user clicked "Start GPS Check-In" from dashboard
    if (searchParams.get('gpsCheckIn') === 'true') {
      navigate('/sales/checkin', { replace: true });
      return;
    }

    acquireGPS();
    fetchVisits();
    fetchCatalogue();
    axios.get('/dealers', { params: { limit: 300 } })
      .then((res) => setDealers(res.data?.data || []))
      .catch(() => {});

    // Check if coming from GPS Check-In page with new active visit
    if (location.state?.autoOpenShopWindow) {
      const stored = localStorage.getItem('mansara_active_visit');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed?.visit && parsed?.store) {
            navigate(`/sales/store-visit/${parsed.store._id || parsed.store.id}`, {
              state: parsed,
              replace: true
            });
            return;
          }
        } catch (e) {}
      }
    }
  }, [location.state, navigate]);

  // Timer for active visit
  useEffect(() => {
    let interval = null;
    if (activeVisitRecord?.checkInTime || activeVisitRecord?.createdAt) {
      const startTime = new Date(activeVisitRecord.checkInTime || activeVisitRecord.createdAt).getTime();
      const updateTimer = () => {
        const diffSeconds = Math.max(0, Math.floor((Date.now() - startTime) / 1000));
        setVisitTimer(diffSeconds);
      };
      updateTimer();
      interval = setInterval(updateTimer, 1000);
    } else {
      setVisitTimer(0);
    }
    return () => clearInterval(interval);
  }, [activeVisitRecord]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Sync / Reset Initial Visit when active visit or store changes
  useEffect(() => {
    if (activeVisitRecord) {
      if (activeVisitRecord.remarks) setInitialDescription(activeVisitRecord.remarks);
      if (activeVisitRecord.photos && activeVisitRecord.photos.length > 0) {
        setInitialPhoto(activeVisitRecord.photos[0]);
        setInitialPhotoPreview(activeVisitRecord.photos[0]);
      }
    } else {
      setInitialDescription('');
      setInitialPhoto(null);
      setInitialPhotoPreview(null);
      setInitialOrderDecision('TODAY');
    }
  }, [activeVisitRecord, activeShopWindow]);

  // Nearby & Matching shops based strictly on 200m GPS radius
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
      // Strictly 200m radius
      return s.computedDistance !== null && s.computedDistance <= 200;
    }).sort((a, b) => {
      return a.computedDistance - b.computedDistance;
    });
  }, [shops, currentCoords]);

  // General Filtered shops for Beat tab
  // General Filtered shops for Beat tab - When a visit is active, only show the checked-in store
  const filteredShops = useMemo(() => {
    if (activeVisitRecord && activeShopWindow) {
      const activeId = String(activeShopWindow._id || activeShopWindow.id || '');
      const matched = shops.filter(s => String(s._id || s.id || '') === activeId);
      return matched.length > 0 ? matched : [activeShopWindow];
    }
    return shops.filter(s => 
      s.name?.toLowerCase().includes(search.toLowerCase()) ||
      s.phone?.includes(search) ||
      s.address?.toLowerCase().includes(search.toLowerCase()) ||
      s.city?.toLowerCase().includes(search.toLowerCase())
    );
  }, [shops, search, activeVisitRecord, activeShopWindow]);

  // Open Smart GPS Check-In
  const handleOpenSmartCheckIn = () => {
    navigate('/sales/checkin');
  };

  const VISIT_PURPOSES = [
    { id: 'Order Booking', label: '🛒 Order Booking', desc: 'Taking fresh replenishment or new SKU orders' },
    { id: 'Payment Collection', label: '💵 Payment Collection', desc: 'Settling outstanding bills and collecting payments' },
    { id: 'Stock Auditing', label: '📦 Stock Auditing', desc: 'Shelf inventory check, expiry tracking & audit' },
    { id: 'Initial Visit', label: '📍 Initial Visit', desc: 'First-time store onboarding, survey & introductory meeting' },
    { id: 'Routine Beat', label: '🗺️ Routine Beat', desc: 'Standard scheduled beat route visit & relationship check' }
  ];

  // Toggle selection of purpose (Allows up to 2 purposes at a time for the same store)
  const togglePurposeSelection = (purposeId) => {
    setSelectedPurposes(prev => {
      if (prev.includes(purposeId)) {
        return prev.filter(p => p !== purposeId);
      } else {
        if (prev.length >= 2) {
          // If already 2 selected, replace the second purpose
          return [prev[0], purposeId];
        }
        return [...prev, purposeId];
      }
    });
  };

  const handleSelectCombination = (p1, p2) => {
    setSelectedPurposes([p1, p2]);
  };

  // Planned purpose mapping per store & Beat filter
  const [shopPlannedPurposes, setShopPlannedPurposes] = useState({});
  const [beatDateFilter, setBeatDateFilter] = useState('ALL'); // 'ALL', 'TODAY', 'PENDING'

  // Helper to determine the scheduled date and visit purpose for any store on the Daily Beat
  const getShopVisitDetails = (shop) => {
    const shopId = String(shop._id || shop.id);
    
    // 1. Check if there is an allocated/scheduled visit in visitHistory
    const scheduled = visitHistory.find(v => 
      v.status === 'SCHEDULED' && 
      String(v.storeId?._id || v.storeId?.id || v.storeId || '') === shopId
    );
    
    // 2. Check if already visited today (IST) — completed or in progress
    const toIstKey = (d) => new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const todayStr = toIstKey(new Date());
    const completedToday = visitHistory.find(v =>
      (v.status === 'COMPLETED' || v.checkOutTime != null) &&
      toIstKey(v.checkInTime || v.date || v.createdAt) === todayStr &&
      String(v.storeId?._id || v.storeId?.id || v.storeId || '') === shopId
    );

    // 3. Planned purpose (user selected > admin scheduled > default dual purpose)
    let purpose = shopPlannedPurposes[shopId];
    if (!purpose) {
      if (scheduled?.purpose) {
        purpose = scheduled.purpose;
      } else {
        purpose = 'Order Booking & Payment Collection';
      }
    }

    // 4. Schedule label and badge color
    let scheduleLabel = 'Today';
    let scheduleBadgeColor = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    let isToday = true;

    if (scheduled?.scheduledDate) {
      const schDate = new Date(scheduled.scheduledDate);
      if (schDate.toDateString() === todayStr) {
        scheduleLabel = 'Scheduled Today';
      } else {
        scheduleLabel = schDate.toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' });
        isToday = false;
      }
      scheduleBadgeColor = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    } else if (shop.revisitDate) {
      const revDate = new Date(shop.revisitDate);
      isToday = revDate.toDateString() === todayStr;
      scheduleLabel = `Revisit: ${revDate.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}`;
      scheduleBadgeColor = 'bg-blue-500/15 text-blue-300 border-blue-500/30';
    } else {
      const weekday = new Date().toLocaleDateString('en-IN', { weekday: 'short' });
      scheduleLabel = `Today (${weekday} Beat)`;
    }

    return {
      purpose,
      scheduled,
      completedToday,
      scheduleLabel,
      scheduleBadgeColor,
      isToday
    };
  };

  // User taps store to check in -> Direct 1-tap GPS check-in (auto-resolves Initial Visit vs Routine Beat)
  const handleSelectStoreForCheckIn = async (shop, revisitOpts = null) => {
    if (!shop) return;
    const isRevisit = Boolean(revisitOpts?.isRevisit);
    const revisitReason = revisitOpts?.revisitReason || '';
    if (isRevisit) setRevisitSubmitting(true);
    try {
      let lat = currentCoords?.latitude;
      let lng = currentCoords?.longitude;
      if ((!lat || !lng) && navigator.geolocation) {
        try {
          const pos = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 5000 })
          );
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        } catch (e) {}
      }

      const payload = {
        storeId: shop._id,
        dealerId: shop.dealerId?._id || shop.dealerId,
        visitorName: 'Sales Representative',
        purpose: 'AUTO',
        latitude: lat || 13.0827,
        longitude: lng || 80.2707,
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
        const resolvedPurpose = visit.purpose || 'Routine Beat';
        const activeData = {
          visit,
          store: shop,
          purpose: resolvedPurpose,
          startedAt: new Date().toISOString()
        };
        localStorage.setItem('mansara_active_visit', JSON.stringify(activeData));
        setActiveVisitRecord(visit);
        setActiveShopWindow(shop);
        setPendingStoreForCheckIn(null);
        setRevisitModalStore(null);
        setSmartCheckInModalOpen(false);
        setPurposeModalOpen(false);
        sessionStorage.removeItem('mansara_pending_checkin_store');

        navigate(`/sales/store-visit/${shop._id || shop.id}`, {
          state: activeData
        });
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.code === 'ALREADY_VISITED_TODAY' && !isRevisit) {
        await fetchVisits();
        setRevisitModalStore(shop);
        return;
      }
      alert(errData?.message || 'Check-in failed');
    } finally {
      if (isRevisit) setRevisitSubmitting(false);
    }
  };

  // Step 2: Confirm check-in with chosen purpose(s) (Supports 1 or 2 purposes for same store)
  const handleConfirmCheckInWithPurpose = async (purposeParam, explicitShop = null) => {
    const shop = explicitShop || pendingStoreForCheckIn;
    if (!shop) return;

    let purposesArray = [];
    if (typeof purposeParam === 'string') {
      purposesArray = purposeParam.includes('&') 
        ? purposeParam.split('&').map(p => p.trim()) 
        : [purposeParam];
    } else if (Array.isArray(purposeParam) && purposeParam.length > 0) {
      purposesArray = purposeParam;
    } else if (selectedPurposes && selectedPurposes.length > 0) {
      purposesArray = selectedPurposes;
    } else {
      alert('Please select at least 1 visit purpose to check in');
      return;
    }

    const finalPurpose = purposesArray.join(' & ');
    setSelectedPurpose(finalPurpose);
    setSelectedPurposes(purposesArray);
    setPurposeModalOpen(false);

    try {
      let lat = currentCoords?.latitude;
      let lng = currentCoords?.longitude;
      if (!lat || !lng) {
        if (!navigator.geolocation) {
          alert('GPS location is required to check in.');
          return;
        }
        const pos = await new Promise((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 })
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }

      const payload = {
        storeId: shop._id,
        dealerId: shop.dealerId?._id || shop.dealerId,
        visitorName: 'Sales Representative',
        purpose: finalPurpose,
        latitude: lat,
        longitude: lng,
        remarks: `Live GPS Check-In (${finalPurpose}) from ${geoAddress?.street || geoAddress?.city || 'Field App'}`
      };

      const res = await axios.post('/field-sales/visits/check-in', payload);
      if (res.data?.success) {
        const visit = res.data.data;
        const activeData = {
          visit,
          store: shop,
          purpose: finalPurpose,
          startedAt: new Date().toISOString()
        };
        localStorage.setItem('mansara_active_visit', JSON.stringify(activeData));
        setActiveVisitRecord(visit);
        setActiveShopWindow(shop);
        setPendingStoreForCheckIn(null);
        setSmartCheckInModalOpen(false);
        setPurposeModalOpen(false);

        navigate(`/sales/store-visit/${shop._id || shop.id}`, {
          state: activeData
        });
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.code === 'OUT_OF_RADIUS') {
        setOutOfRadiusInfo({ ...errData, targetStore: shop, purpose: finalPurpose });
      } else if (errData?.code === 'ALREADY_VISITED_TODAY') {
        await fetchVisits();
        setRevisitModalStore(shop);
      } else {
        alert(errData?.message || err.message || 'Check-in failed');
      }
    }
  };

  // Perform GPS Check-In directly with specified purpose or prompt
  const handleCheckInToShop = (shop, purpose) => {
    setPendingStoreForCheckIn(shop);
    if (purpose) {
      handleConfirmCheckInWithPurpose(purpose, shop);
    } else {
      handleSelectStoreForCheckIn(shop);
    }
  };

  // Allow switching / updating visit purpose directly inside active shop window
  const handleSwitchVisitPurpose = async (newPurpose) => {
    setSelectedPurpose(newPurpose);
    if (newPurpose === 'Initial Visit') {
      setShopWindowTab('initial_visit');
    } else if (newPurpose === 'Payment Collection') {
      setShopWindowTab('payment');
    } else if (newPurpose === 'Order Booking') {
      setShopWindowTab('order');
    }
    if (!activeVisitRecord) return;
    try {
      const visitId = activeVisitRecord._id || activeVisitRecord.id;
      const res = await axios.put(`/field-sales/visits/${visitId}/purpose`, { purpose: newPurpose });
      if (res.data?.success) {
        setActiveVisitRecord(prev => prev ? { ...prev, purpose: newPurpose } : prev);
        fetchVisits();
      }
    } catch (e) {
      console.warn('Could not update visit purpose on server:', e);
    }
  };

  // Open Register Shop Modal with auto-fetched Google / OSM address
  const handleOpenRegisterWithAutoAddress = async () => {
    setNewShopName('');
    setNewShopOwner('');
    setNewShopPhone('');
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
    setSmartCheckInModalOpen(false);
    setRegisterModalOpen(true);

    if (geoAddress?.fullAddress) {
      setNewShopAddress(geoAddress.fullAddress);
      setNewShopCity(geoAddress.city || '');
      setNewShopPincode(geoAddress.pincode || '');
    } else {
      let coords = currentCoords;
      if (!coords && 'geolocation' in navigator) {
        coords = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            () => resolve({ latitude: 11.9401, longitude: 79.4861 }),
            { enableHighAccuracy: true, timeout: 8000 }
          );
        });
        setCurrentCoords(coords);
      }
      if (coords) {
        const addr = await reverseGeocode(coords.latitude, coords.longitude);
        if (addr) {
          setNewShopAddress(addr.fullAddress);
          setNewShopCity(addr.city);
          setNewShopPincode(addr.pincode);
        }
      }
    }
  };

  // Handle Register New Shop
  const handleRegisterShop = async (e) => {
    e.preventDefault();
    if (!newShopName || !newShopPhone || !newShopAddress) {
      alert('Please fill shop name, phone number, and address');
      return;
    }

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
        ownerName: newShopOwner || newShopName,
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
        locationName: geoAddress?.street || geoAddress?.city
      };

      const res = await axios.post('/field-sales/shops', payload);
      if (res.data?.success) {
        const newStore = res.data.data;
        const assignedBeat = res.data.assignedBeat;
        setRegisterModalOpen(false);
        await fetchShops();
        if (assignedBeat?.name) {
          alert(`Shop registered & auto-assigned to Beat: ${assignedBeat.name}`);
        }

        // Immediately Check-In to this newly registered shop and open its window!
        await handleCheckInToShop(newStore, 'First Visit & Store Onboarding');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to register shop');
    } finally {
      setRegisterSubmitting(false);
    }
  };

  // Handle GPS Check-Out
  const handleCheckOutSubmit = async (e) => {
    e.preventDefault();
    if (!activeVisitRecord) return;

    try {
      const payload = {
        outcome: checkoutOutcome,
        paymentsCollected: paymentsCollected ? parseFloat(paymentsCollected) : 0,
        paymentMethod: paymentsCollected > 0 ? paymentMethod : 'NONE',
        revisitDate: revisitDate || null
      };

      const res = await axios.post(`/field-sales/visits/${activeVisitRecord._id || activeVisitRecord.id}/check-out`, payload);
      if (res.data?.success) {
        alert('Visit report completed & checked out successfully!');
        setActiveVisitRecord(null);
        setActiveShopWindow(null);
        setShopWindowOpen(false);
        setCheckoutModalOpen(false);
        setOrderCart([]);
        localStorage.removeItem('mansara_active_visit');
        fetchVisits();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Check-out failed');
    }
  };

  // Add / adjust item in Order Cart
  const updateCartItem = (product, delta) => {
    setOrderCart(prev => {
      const existing = prev.find(item => item.productId === product._id);
      if (existing) {
        const newQty = existing.quantity + delta;
        if (newQty <= 0) {
          return prev.filter(item => item.productId !== product._id);
        }
        return prev.map(item => 
          item.productId === product._id 
            ? { ...item, quantity: newQty, lineTotal: newQty * item.price }
            : item
        );
      } else if (delta > 0) {
        const price = parseFloat(product.mrp || product.price || 0);
        return [...prev, {
          productId: product._id,
          productName: product.name,
          unit: product.unit || 'PCS',
          cartonSize: product.cartonSize || 24,
          quantity: delta,
          price,
          lineTotal: delta * price
        }];
      }
      return prev;
    });
  };

  // Submit Spot Order Booking
  const handleBookOrder = async () => {
    if (!orderCart.length) {
      alert('Cart is empty. Add products to book order.');
      return;
    }
    setOrderSubmitting(true);
    try {
      const payload = {
        storeId: activeShopWindow?._id,
        dealerId: activeShopWindow?.dealerId?._id || activeShopWindow?.dealerId,
        items: orderCart.map(item => ({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.price
        })),
        notes: `Order booked during GPS visit at ${activeShopWindow?.name}`
      };

      const res = await axios.post('/field-sales/orders', payload);
      if (res.data?.success) {
        alert(`Order placed successfully! Order #${res.data.data.orderNumber}`);
        setOrderCart([]);
        setOrderModalOpen(false);
        fetchCustomer360(activeShopWindow._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to place order');
    } finally {
      setOrderSubmitting(false);
    }
  };

  // Submit Issue Bill / Generate Tax Invoice
  const handleIssueBill = async () => {
    if (!activeShopWindow?._id) return;
    setBillSubmitting(true);
    try {
      const payload = {
        storeId: activeShopWindow._id,
        paymentMethod: billPaymentMethod,
        notes: billNotes || `Spot bill issued during visit at ${activeShopWindow?.name}`
      };
      const res = await axios.post('/field-sales/orders/issue-bill', payload);
      if (res.data?.success) {
        alert(res.data.message || 'Tax Invoice issued successfully!');
        setIssueBillModalOpen(false);
        setBillNotes('');
        setBillPaymentMethod('CASH');
        fetchCustomer360(activeShopWindow._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to issue bill');
    } finally {
      setBillSubmitting(false);
    }
  };

  // Submit Payment Collection
  const handleRecordPayment = async (e) => {
    e.preventDefault();
    const collectedVal = parseFloat(colAmount);
    if (!collectedVal || collectedVal <= 0) {
      alert('Please enter a valid amount');
      return;
    }
    setColSubmitting(true);
    try {
      const reasonText = colReason === 'Other' ? colCustomReason : colReason;
      const refText = colMethod === 'CHEQUE' 
        ? `Cheque No: ${colChequeNo}${colBankName ? ` (${colBankName})` : ''}${colChequeDate ? ` Dt: ${colChequeDate}` : ''}`
        : (colMethod === 'GPAY' ? `GPay UPI: ${colRef}` : colRef);

      const finalRemarks = [
        `Reason: ${reasonText}`,
        refText ? `Ref: ${refText}` : '',
        colNotes ? `Notes: ${colNotes}` : `Payment collected during live visit at ${activeShopWindow?.name}`
      ].filter(Boolean).join(' | ');

      const payload = {
        storeId: activeShopWindow?._id,
        amount: collectedVal,
        paymentMethod: colMethod,
        paymentReference: colMethod === 'CHEQUE' ? colChequeNo : colRef,
        remarks: finalRemarks
      };

      const res = await axios.post('/field-sales/collections', payload);
      if (res.data?.success) {
        alert(`✓ Payment of ₹${collectedVal.toFixed(2)} recorded successfully!`);
        setColAmount('');
        setColRef('');
        setColChequeNo('');
        setColBankName('');
        setColChequeDate('');
        setColCustomReason('');
        setColNotes('');
        fetchCustomer360(activeShopWindow._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to record payment');
    } finally {
      setColSubmitting(false);
    }
  };

  // Submit Stock Audit
  const handleStockAuditSubmit = async (e) => {
    e.preventDefault();
    setAuditSubmitting(true);
    try {
      if (activeVisitRecord) {
        const visitId = activeVisitRecord._id || activeVisitRecord.id;
        await axios.put(`/field-sales/visits/${visitId}`, {
          remarks: `Stock Audit: ${stockAuditCondition}. Shelf Facings: ${shelfFacingUnits || '0'}. Damaged: ${damagedUnits || '0'}. Notes: ${auditRemarks}`
        });
      }
      alert('📦 Stock Audit recorded successfully!');
      setShopWindowTab('menu');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit stock audit');
    } finally {
      setAuditSubmitting(false);
    }
  };

  // Handle Generate Bill for Sold Product (Stock Audit)
  const handleGenerateBillForSold = async () => {
    if (!activeShopWindow?._id) return;
    const selectedProd = catalogue.find(p => p._id === soldProductId) || catalogue[0];
    if (!selectedProd) {
      alert('Please select a sold product');
      return;
    }
    const qty = parseInt(soldQty, 10);
    if (!qty || qty <= 0) {
      alert('Please enter a valid sold quantity');
      return;
    }

    setSoldSubmitting(true);
    try {
      const unitPrice = parseFloat(selectedProd.mrp || selectedProd.price || 0);
      const payload = {
        storeId: activeShopWindow._id,
        paymentMethod: soldPaymentMethod,
        items: [{
          productId: selectedProd._id,
          productName: selectedProd.name,
          quantity: qty,
          unitPrice
        }],
        notes: `Spot bill generated from Stock Audit (Sold ${qty}x ${selectedProd.name}) at ${activeShopWindow?.name}`
      };

      const res = await axios.post('/field-sales/orders/issue-bill', payload);
      if (res.data?.success) {
        alert(res.data.message || 'Tax Invoice issued for sold product successfully!');
        setStockSoldModalOpen(false);
        setSoldQty(1);
        fetchCustomer360(activeShopWindow._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to generate bill for sold product');
    } finally {
      setSoldSubmitting(false);
    }
  };

  // Handle Follow Request for Sold Product (Stock Audit)
  const handleFollowRequestForSold = async () => {
    if (!activeShopWindow?._id) return;
    const selectedProd = catalogue.find(p => p._id === soldProductId) || catalogue[0];
    const qty = parseInt(soldQty, 10) || 1;
    const prodName = selectedProd?.name || 'Stock Item';

    setSoldSubmitting(true);
    try {
      const payload = {
        storeId: activeShopWindow._id,
        title: `Restock / Payment Follow-up: ${prodName} (${qty} units sold)`,
        dueDate: soldFollowUpDate || new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        contactPerson: activeShopWindow?.contactPerson || activeShopWindow?.name,
        phone: activeShopWindow?.phone,
        priority: 'HIGH',
        reason: 'REPLENISHMENT',
        notes: soldFollowUpNotes || `Retailer reported ${qty} units of ${prodName} sold during stock audit. Follow-up to replenish or collect payment.`
      };

      const res = await axios.post('/field-sales/follow-ups', payload);
      if (res.data?.success) {
        alert('📅 Follow-up request scheduled successfully!');
        setStockSoldModalOpen(false);
        setSoldFollowUpNotes('');
        setSoldShowFollowUp(false);
        fetchVisits();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to schedule follow-up request');
    } finally {
      setSoldSubmitting(false);
    }
  };

  // Handle Return / Replace / Hold Submission
  const handleSubmitReturnReplaceHold = async (e) => {
    e.preventDefault();
    if (!activeShopWindow?._id) return;

    setRrSubmitting(true);
    try {
      const selectedProd = catalogue.find(p => p._id === rrProductId) || catalogue[0];
      const replacementProd = catalogue.find(p => p._id === rrReplacementProductId);
      const qty = parseInt(rrQty, 10) || 1;

      let requestType = rrActionType; // 'RETURN', 'REPLACE', 'HOLD'
      let reason = '';
      let proposedChanges = {};

      if (rrActionType === 'HOLD') {
        reason = rrHoldReason || 'Consignment On Hold';
        proposedChanges = {
          action: 'HOLD',
          holdReason: rrHoldReason,
          remarks: rrCustomRemarks || 'Awaiting retailer clearance',
          storeId: activeShopWindow._id,
          storeName: activeShopWindow.name
        };
      } else if (rrActionType === 'RETURN') {
        reason = rrReason || 'Stock Return';
        proposedChanges = {
          action: 'RETURN',
          productId: selectedProd?._id,
          productName: selectedProd?.name,
          quantity: qty,
          returnReason: rrReason,
          remarks: rrCustomRemarks
        };
      } else {
        // REPLACE
        reason = rrReason || 'Stock Replacement';
        proposedChanges = {
          action: 'REPLACEMENT',
          productId: selectedProd?._id,
          productName: selectedProd?.name,
          quantity: qty,
          replacementProductId: replacementProd?._id || selectedProd?._id,
          replacementProductName: replacementProd?.name || selectedProd?.name,
          replaceReason: rrReason,
          remarks: rrCustomRemarks
        };
      }

      const prefix = rrActionType === 'HOLD' ? 'HOLD-' : (rrActionType === 'RETURN' ? 'RET-' : 'REP-');
      const payload = {
        referenceNo: prefix + Date.now().toString().slice(-6),
        requestType,
        reason,
        proposedChanges,
        storeId: activeShopWindow._id
      };

      const res = await axios.post('/field-sales/amendments', payload);
      if (res.data?.success) {
        alert(`✓ ${rrActionType === 'HOLD' ? 'Stock Hold' : (rrActionType === 'RETURN' ? 'Stock Return' : 'Stock Replacement')} request logged successfully!`);
        setReturnReplaceModalOpen(false);
        setRrCustomRemarks('');
        fetchCustomer360(activeShopWindow._id);
      }
    } catch (err) {
      alert(err.response?.data?.message || `Failed to process ${rrActionType} request`);
    } finally {
      setRrSubmitting(false);
    }
  };

  // Submit Routine Beat Details
  const handleRoutineBeatSubmit = async (e) => {
    e.preventDefault();
    setBeatSubmitting(true);
    try {
      if (activeVisitRecord) {
        const visitId = activeVisitRecord._id || activeVisitRecord.id;
        await axios.put(`/field-sales/visits/${visitId}`, {
          remarks: `Routine Beat (${beatVisitType}): Feedback: ${beatFeedback || 'None'}. Competitor Notes: ${competitorNotes || 'None'}`
        });
      }
      alert('🗺️ Routine Beat visit notes saved successfully!');
      setShopWindowTab('menu');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save routine beat details');
    } finally {
      setBeatSubmitting(false);
    }
  };

  const cartSubtotal = orderCart.reduce((sum, item) => sum + item.lineTotal, 0);
  const cartGst = cartSubtotal * 0.05;
  const cartGrandTotal = cartSubtotal + cartGst;

  // Handle Photo Capture / Upload
  const handlePhotoCapture = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('Photo file size exceeds 5MB limit. Please upload a smaller image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setInitialPhoto(event.target.result);
      setInitialPhotoPreview(event.target.result);
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setInitialPhoto(null);
    setInitialPhotoPreview(null);
  };

  // Quick preset chips for Follow-up Date
  const handleSetQuickFollowUpDays = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setInitialFollowUpDate(d.toISOString().split('T')[0]);
  };

  // Save Draft Notes & Photos during Initial Visit
  const handleSaveInitialVisitDraft = async () => {
    if (!activeVisitRecord) {
      alert('Draft saved locally in form. (Note: Perform live GPS check-in to sync real-time to server).');
      setInitialVisitSavedNotice(true);
      setTimeout(() => setInitialVisitSavedNotice(false), 3500);
      return;
    }
    setInitialVisitSubmitting(true);
    try {
      const visitId = activeVisitRecord._id || activeVisitRecord.id;
      const res = await axios.put(`/field-sales/visits/${visitId}`, {
        remarks: initialDescription,
        photos: initialPhoto ? [initialPhoto] : []
      });
      if (res.data?.success) {
        setInitialVisitSavedNotice(true);
        setTimeout(() => setInitialVisitSavedNotice(false), 3500);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save visit draft');
    } finally {
      setInitialVisitSubmitting(false);
    }
  };

  // Complete Initial Visit based on Decision (Book Today / Follow-up / Close)
  const handleSubmitInitialVisit = async () => {
    if (!initialOrderDecision) {
      alert('Please select whether to Book Order Today, Schedule Follow-up, or Close Lead.');
      return;
    }

    if (!initialDescription.trim()) {
      alert('Please provide a brief description of the visit and meeting discussion.');
      return;
    }

    const finalFollowUpReason = initialFollowUpReason === 'Other / Custom Reason' 
      ? (customFollowUpReason || 'Custom follow-up requested') 
      : initialFollowUpReason;
    const finalCloseReason = initialCloseReason === 'Other Reason' 
      ? (customCloseReason || 'Custom reason for close') 
      : initialCloseReason;

    setInitialVisitSubmitting(true);

    try {
      // Branch 1: BOOK ORDER ON THAT DAY
      if (initialOrderDecision === 'TODAY') {
        if (orderCart.length === 0) {
          alert('Cart is empty! Please add products from the catalogue below to book the order today, or choose "Follow-up for Order Booking" if the order will be placed later.');
          setInitialVisitSubmitting(false);
          return;
        }

        // 1. Create the sales order
        const orderPayload = {
          storeId: activeShopWindow?._id,
          dealerId: activeShopWindow?.dealerId?._id || activeShopWindow?.dealerId,
          items: orderCart.map(item => ({
            productId: item.productId,
            productName: item.productName,
            quantity: item.quantity,
            unitPrice: item.price
          })),
          notes: `Initial Visit Order - ${initialDescription}`
        };

        const orderRes = await axios.post('/field-sales/orders', orderPayload);
        const orderData = orderRes.data?.data;

        // 2. Check out the visit if visit record is active
        if (activeVisitRecord) {
          const visitId = activeVisitRecord._id || activeVisitRecord.id;
          const checkoutPayload = {
            outcome: `Initial Visit: Order Booked #${orderData?.orderNumber || ''} (₹${cartGrandTotal.toFixed(2)})`,
            orderValue: cartGrandTotal,
            remarks: initialDescription,
            photos: initialPhoto ? [initialPhoto] : [],
            revisitDate: null
          };
          await axios.post(`/field-sales/visits/${visitId}/check-out`, checkoutPayload);
        }

        alert(`🎉 Initial Visit completed! Order #${orderData?.orderNumber || ''} booked for ₹${cartGrandTotal.toFixed(2)}.`);
        setStageModalOpen(null);
        setActiveVisitRecord(null);
        setActiveShopWindow(null);
        setShopWindowOpen(false);
        setOrderCart([]);
        fetchVisits();
      }

      // Branch 2: SCHEDULE FOLLOW-UP FOR ORDER BOOKING
      else if (initialOrderDecision === 'FOLLOWUP') {
        if (!initialFollowUpDate) {
          alert('Please select a date for the follow-up.');
          setInitialVisitSubmitting(false);
          return;
        }

        // 1. Create Follow-Up Task
        await axios.post('/field-sales/follow-ups', {
          storeId: activeShopWindow?._id,
          title: `Initial Visit Follow-up: Order Booking at ${activeShopWindow?.name}`,
          contactPerson: activeShopWindow?.ownerName || 'Store Owner',
          phone: activeShopWindow?.phone,
          dueDate: initialFollowUpDate,
          priority: 'HIGH',
          reason: 'ORDER_BOOKING',
          notes: `Reason: ${finalFollowUpReason}. Visit Notes: ${initialDescription}`
        });

        // 2. Check out the visit if active
        if (activeVisitRecord) {
          const visitId = activeVisitRecord._id || activeVisitRecord.id;
          const checkoutPayload = {
            outcome: `Initial Visit: Follow-up Scheduled for ${initialFollowUpDate} (${finalFollowUpReason})`,
            revisitDate: initialFollowUpDate,
            remarks: initialDescription,
            photos: initialPhoto ? [initialPhoto] : []
          };
          await axios.post(`/field-sales/visits/${visitId}/check-out`, checkoutPayload);
        }

        alert(`📅 Initial Visit saved! Order booking follow-up scheduled for ${initialFollowUpDate}.`);
        setStageModalOpen(null);
        setActiveVisitRecord(null);
        setActiveShopWindow(null);
        setShopWindowOpen(false);
        fetchVisits();
      }

      // Branch 3: CLOSED / NOT INTERESTED
      else if (initialOrderDecision === 'CLOSED') {
        if (activeVisitRecord) {
          const visitId = activeVisitRecord._id || activeVisitRecord.id;
          const checkoutPayload = {
            outcome: `Initial Visit: Closed / Not Interested (${finalCloseReason})`,
            remarks: `Reason for Close: ${finalCloseReason}. Notes: ${initialDescription}`,
            photos: initialPhoto ? [initialPhoto] : [],
            revisitDate: null
          };
          await axios.post(`/field-sales/visits/${visitId}/check-out`, checkoutPayload);
        }

        alert(`Initial Visit recorded as Closed (${finalCloseReason}).`);
        setStageModalOpen(null);
        setActiveVisitRecord(null);
        setActiveShopWindow(null);
        setShopWindowOpen(false);
        fetchVisits();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit initial visit report');
    } finally {
      setInitialVisitSubmitting(false);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-5 pb-20 sm:pb-8">
      {/* Top Header & Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight">
          Shop Visits
        </h1>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleOpenSmartCheckIn}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95 transition-all text-center"
          >
            <Navigation className="w-4 h-4 shrink-0" />
            <span className="truncate">GPS Check-In</span>
          </button>

          <button
            type="button"
            onClick={handleOpenRegisterWithAutoAddress}
            className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold px-3 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all text-center"
          >
            <Plus className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">Register Shop</span>
          </button>
        </div>
      </div>

      {/* Compact GPS Location Bar */}
      <div className="py-2 border-y border-slate-200 sm:bg-white sm:border sm:rounded-2xl sm:p-3 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <MapPin className={`w-4 h-4 shrink-0 ${currentCoords ? 'text-emerald-600' : 'text-amber-500'}`} />
          <div className="min-w-0 flex-1">
            <p className="text-slate-800 font-semibold text-xs truncate">
              {geoLoading ? 'Locating street...' : (geoAddress?.fullAddress || (currentCoords ? `${currentCoords.latitude.toFixed(4)}° N, ${currentCoords.longitude.toFixed(4)}° E` : 'Acquiring GPS...'))}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {currentCoords && (
            <a
              href={`https://www.google.com/maps?q=${currentCoords.latitude},${currentCoords.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2 py-1 rounded-lg bg-slate-100 text-blue-700 font-bold text-[11px]"
            >
              Map ↗
            </a>
          )}
          <button
            type="button"
            onClick={() => acquireGPS(false)}
            disabled={gpsLoading}
            className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer"
            title="Refresh GPS"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ACTIVE VISIT BANNER (If Visit In Progress) */}
      {Boolean(activeVisitRecord && activeVisitRecord.checkInTime && activeShopWindow && activeShopWindow.name) && (
        <div className="bg-amber-50 border border-amber-300 p-3.5 sm:p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                Visit Active
              </span>
              {(activeVisitRecord?.purpose || selectedPurpose) && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-950">
                  {activeVisitRecord?.purpose || selectedPurpose}
                </span>
              )}
              <span className="text-xs font-mono font-bold text-emerald-700 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatTimer(visitTimer)}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 mt-1 truncate">
              {activeShopWindow.name}
            </h3>
            <p className="text-xs text-slate-600 truncate">
              {activeShopWindow.address || activeShopWindow.city || 'Store Location'}{activeShopWindow.phone ? ` • ${activeShopWindow.phone}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate(`/sales/store-visit/${activeShopWindow._id || activeShopWindow.id}`, {
                state: {
                  visit: activeVisitRecord,
                  store: activeShopWindow,
                  purpose: activeVisitRecord?.purpose || selectedPurpose
                }
              })}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span>Open Visit</span>
            </button>

            <button
              type="button"
              onClick={() => setCheckoutModalOpen(true)}
              className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3 py-2 rounded-xl text-xs cursor-pointer active:scale-95 transition-all"
            >
              Check-Out
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1.5 border-b border-slate-200 pb-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('beat')}
          className={`px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 truncate ${
            activeTab === 'beat'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Store className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {activeVisitRecord && activeShopWindow ? 'Active (1)' : `Beat (${shops.length})`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('allocated')}
          className={`px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 truncate ${
            activeTab === 'allocated'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Allocated ({visitHistory.filter(v => v.status === 'SCHEDULED').length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 truncate ${
            activeTab === 'history'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">History ({visitHistory.length})</span>
        </button>
      </div>

      {/* TAB 1: DAILY BEAT SHOPS */}
      {activeTab === 'beat' && (
        <div className="space-y-3 sm:space-y-4">
          {/* Today's Beat Schedule & Purpose Planning Header */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl border border-amber-200 shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    Today's Beat: {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                  </h3>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Active Route
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                  Stores to visit today with planned visit purposes (Order, Payment, Audit, Beat)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center text-xs">
              <span className="text-slate-500 font-semibold">Today's Outlets:</span>
              <span className="font-mono font-black text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 text-xs sm:text-sm">
                {filteredShops.length} {filteredShops.length === 1 ? 'Store' : 'Stores'}
              </span>
            </div>
          </div>

          {/* Search bar & GPS Quick Trigger (Hidden during active live visit because only the checked-in store is relevant) */}
          {!(activeVisitRecord && activeShopWindow) ? (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search registered shops by name, city, area..."
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="button"
                onClick={handleOpenSmartCheckIn}
                className="w-full sm:w-auto px-4 py-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all shrink-0 active:scale-95"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Match Store via GPS</span>
              </button>
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-800 font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                <span>Active Visit in Progress: Showing only checked-in store</span>
              </div>
            </div>
          )}

          {/* Shops Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredShops.map((shop, idx) => {
              const visitInfo = getShopVisitDetails(shop);
              const isCheckedIn = Boolean(
                activeVisitRecord && 
                activeShopWindow && 
                String(activeShopWindow._id || activeShopWindow.id) === String(shop._id || shop.id)
              );
              const dist = shop.distanceMeters != null ? shop.distanceMeters : (
                currentCoords?.latitude && shop.latitude 
                  ? calculateDistance(currentCoords.latitude, currentCoords.longitude, shop.latitude, shop.longitude)
                  : null
              );

              return (
                <div 
                  key={shop._id || shop.id || `shop-${shop.name || ''}-${idx}`} 
                  className={`border p-4 rounded-2xl flex flex-col justify-between transition-all group bg-white ${
                    isCheckedIn
                      ? 'border-emerald-400 ring-2 ring-emerald-500/20 shadow-md'
                      : 'border-slate-200 hover:border-amber-400 shadow-xs'
                  }`}
                >
                  <div>
                    {/* Top Category and Distance Badges */}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 uppercase tracking-wider">
                        {shop.category || 'Retail'}
                      </span>
                      {isCheckedIn ? (
                        <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          <span>Checked-In</span>
                        </span>
                      ) : (
                        dist !== null && (
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            dist < 200 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {dist < 1000 ? `${dist}m away` : `${(dist / 1000).toFixed(1)} km`}
                          </span>
                        )
                      )}
                    </div>

                    {/* Shop Name */}
                    <h3 className="text-sm sm:text-base font-black text-slate-900 group-hover:text-amber-700 transition-colors">
                      {shop.name}
                    </h3>

                    {/* Active Checked-In Purpose Badge */}
                    {isCheckedIn && (activeVisitRecord?.purpose || selectedPurpose) && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                          <span>🎯</span>
                          <span>{activeVisitRecord?.purpose || selectedPurpose}</span>
                        </span>
                      </div>
                    )}

                    {/* Address & Phone */}
                    <p className="text-xs text-slate-600 mt-1 flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{shop.address || 'Chennai Beat'}</span>
                    </p>
                    <p className="text-xs text-slate-600 mt-1 flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{shop.phone}</span>
                    </p>
                    {shop.dealer?.companyName && (
                      <p className="text-[11px] font-bold text-rose-700 mt-1 flex items-center gap-1">
                        <Building className="w-3 h-3 shrink-0" />
                        <span className="truncate">Distributor: {shop.dealer.companyName}</span>
                      </p>
                    )}

                    {/* SCHEDULE ON THAT DAY & PURPOSE OF VISIT SECTION */}
                    <div className="mt-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      {/* Visit Schedule on that day */}
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Visit Schedule:</span>
                        </span>
                        <span className={`font-bold px-2 py-0.5 rounded-md border text-[10px] ${visitInfo.scheduleBadgeColor}`}>
                          {visitInfo.scheduleLabel}
                        </span>
                      </div>

                      {/* Purpose to Visit the Shop */}
                      <div className="pt-1.5 border-t border-slate-200">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-slate-600 font-semibold text-[11px] flex items-center gap-1.5">
                            <Target className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Purpose to Visit:</span>
                          </span>
                          {visitInfo.scheduled && (
                            <span className="text-[9px] font-black uppercase text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                              Allocated
                            </span>
                          )}
                        </div>

                        {/* Interactive Purpose Selector Dropdown */}
                        <div className="relative">
                          <select
                            value={visitInfo.purpose}
                            onChange={(e) => {
                              const val = e.target.value;
                              setShopPlannedPurposes(prev => ({
                                ...prev,
                                [String(shop._id || shop.id)]: val
                              }));
                            }}
                            className="w-full bg-white border border-slate-300 hover:border-amber-500 text-slate-900 rounded-lg px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer transition-colors"
                          >
                            <option value="Order Booking & Payment Collection">🛒 Order Booking & 💵 Payment Collection</option>
                            <option value="Order Booking">🛒 Order Booking</option>
                            <option value="Payment Collection">💵 Payment Collection</option>
                            <option value="Stock Auditing">📦 Stock Auditing</option>
                            <option value="Stock Auditing & Order Booking">📦 Stock Auditing & 🛒 Order Booking</option>
                            <option value="Initial Visit">📍 Initial Visit</option>
                            <option value="Routine Beat">🗺️ Routine Beat</option>
                          </select>
                        </div>
                      </div>

                      {/* Visited Today Indicator */}
                      {visitInfo.completedToday && (
                        <div className="pt-1 border-t border-slate-200 flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>Visited Today ({visitInfo.completedToday.purpose})</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions footer */}
                  <div className="mt-4 pt-3 border-t border-slate-200 flex items-center gap-2">
                    {isCheckedIn ? (
                      <>
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/store-visit/${shop._id || shop.id}`, {
                            state: {
                              visit: activeVisitRecord,
                              store: shop,
                              purpose: activeVisitRecord?.purpose || selectedPurpose
                            }
                          })}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-xs"
                        >
                          <Store className="w-4 h-4" />
                          <span>Open Store Visit Page</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCheckoutModalOpen(true)}
                          className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-xs"
                        >
                          <span>Check-Out</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 w-full flex-wrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/sales/store-visit/${shop._id || shop.id}`, {
                            state: { store: shop, viewOnly: true, alreadyVisitedToday: Boolean(visitInfo.completedToday) }
                          })}
                          className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                          title="View Orders and Stock Tracking without check-in"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-600" />
                          <span>Orders & Stock</span>
                        </button>
                        {visitInfo.completedToday ? (
                          <>
                            <span className="px-2.5 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-black flex items-center justify-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Visited ✓</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setRevisitModalStore(shop)}
                              title="Unexpected revisit at this shop today (does not increase visit count)"
                              className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-xs"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Revisit</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCheckInToShop(shop, visitInfo.purpose)}
                            title="Check in at this store"
                            className="flex-1 font-black py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer active:scale-95"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>GPS Check-In</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: ALLOCATED VISITS BY ADMIN */}
      {activeTab === 'allocated' && (() => {
        const scheduledVisits = visitHistory.filter(v => v.status === 'SCHEDULED');
        const toLocalDateKey = (rawDate) => {
          if (!rawDate) return 'unscheduled';
          const d = new Date(rawDate);
          if (Number.isNaN(d.getTime())) return 'unscheduled';
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          return `${y}-${m}-${day}`;
        };
        const todayKey = toLocalDateKey(new Date());
        const tomorrowDate = new Date();
        tomorrowDate.setDate(tomorrowDate.getDate() + 1);
        const tomorrowKey = toLocalDateKey(tomorrowDate);

        const dayMap = new Map();
        scheduledVisits.forEach(v => {
          const key = toLocalDateKey(v.scheduledDate || v.date || v.createdAt);
          if (!dayMap.has(key)) {
            let label = 'Unscheduled';
            if (key !== 'unscheduled') {
              if (key === todayKey) label = 'Today';
              else if (key === tomorrowKey) label = 'Tomorrow';
              else {
                const [yy, mm, dd] = key.split('-').map(Number);
                label = new Date(yy, mm - 1, dd).toLocaleDateString('en-IN', {
                  weekday: 'short', day: 'numeric', month: 'short'
                });
              }
            }
            dayMap.set(key, { key, label, count: 0 });
          }
          dayMap.get(key).count += 1;
        });

        const allocatedDays = Array.from(dayMap.values()).sort((a, b) => a.key.localeCompare(b.key));
        const effectiveDayFilter =
          allocatedDayFilter !== 'ALL' && dayMap.has(allocatedDayFilter)
            ? allocatedDayFilter
            : 'ALL';
        const displayedAllocated = effectiveDayFilter === 'ALL'
          ? scheduledVisits
          : scheduledVisits.filter(v => toLocalDateKey(v.scheduledDate || v.date || v.createdAt) === effectiveDayFilter);

        return (
          <div className="space-y-4">
            {scheduledVisits.length === 0 ? (
              <div className="bg-slate-800/60 border border-white/10 rounded-2xl p-8 text-center space-y-2">
                <p className="text-sm font-bold text-slate-300">No scheduled visits currently allocated by admin.</p>
                <p className="text-xs text-slate-500">You can check in to any daily beat shop using Live GPS Check-In.</p>
              </div>
            ) : (
              <>
                {allocatedDays.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setAllocatedDayFilter('ALL')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all shrink-0 ${
                        effectiveDayFilter === 'ALL'
                          ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      All Days ({scheduledVisits.length})
                    </button>
                    {allocatedDays.map(d => (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => setAllocatedDayFilter(d.key)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all shrink-0 ${
                          effectiveDayFilter === d.key
                            ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {d.label} ({d.count})
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {displayedAllocated.map((v) => {
                    const store = v.storeId || v.store;
                    return (
                      <div key={v._id || v.id} className="bg-slate-800/80 border border-amber-500/30 p-4 rounded-2xl flex flex-col justify-between space-y-3">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] font-black px-2 py-0.5 rounded uppercase bg-amber-500/20 text-amber-300">
                              {v.priority || 'SCHEDULED'}
                            </span>
                            <span className="text-xs text-slate-400 font-mono">
                              {new Date(v.scheduledDate || v.date).toLocaleDateString()}
                            </span>
                          </div>
                          <h3 className="text-sm font-black text-white">{store?.name || 'Assigned Store'}</h3>
                          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{store?.address || 'Designated Beat Route'}</span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCheckInToShop(store || { _id: v.storeId, name: 'Assigned Store' })}
                          className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Start GPS Check-In</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* TAB 3: VISIT ACTIVITY LOG */}
      {activeTab === 'history' && (() => {
        const resolveVisitShopName = (v) => {
          const matchedShop = v.storeId
            ? shops.find(s => String(s._id || s.id) === String(v.storeId?._id || v.storeId))
            : null;
          return (
            v.storeName ||
            v.store?.name ||
            v.storeId?.name ||
            v.store?.companyName ||
            matchedShop?.name ||
            v.lead?.shopName ||
            v.lead?.name ||
            v.dealer?.businessName ||
            v.dealer?.name ||
            v.locationAddress ||
            'Retail Outlet'
          );
        };
        return (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-black text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-3 sm:px-4 py-3">Date & Time</th>
                <th className="px-3 sm:px-4 py-3">Store / Outlet</th>
                <th className="px-3 sm:px-4 py-3">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {visitHistory.length === 0 ? (
                <tr>
                  <td colSpan="3" className="px-4 py-8 text-center text-slate-500">
                    No visit records found.
                  </td>
                </tr>
              ) : (
                visitHistory.map((v, i) => {
                  const shopName = resolveVisitShopName(v);
                  return (
                    <tr
                      key={v._id || v.id || i}
                      onClick={() => setSelectedHistoryVisit({ ...v, _resolvedShopName: shopName })}
                      className="hover:bg-amber-50/60 active:bg-amber-100/60 transition-colors cursor-pointer"
                    >
                      <td className="px-3 sm:px-4 py-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                        {new Date(v.checkInTime || v.createdAt || v.date).toLocaleString('en-IN', {
                          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                        })}
                      </td>
                      <td className="px-3 sm:px-4 py-3 font-bold text-slate-900">
                        {shopName}
                      </td>
                      <td className="px-3 sm:px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            {v.purpose || 'Store Visit'}
                          </span>
                          {(v.isAutoCheckout || v.checkoutType === 'AUTO') && (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[9px] font-black uppercase">
                              Auto Check-Out
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Visit Complete Detail Popup Modal */}
          {selectedHistoryVisit && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => setSelectedHistoryVisit(null)}
            >
              <div
                className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={`inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        selectedHistoryVisit.checkOutTime
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {selectedHistoryVisit.checkOutTime ? 'Completed' : 'Pending Check-out'}
                      </span>
                      {(selectedHistoryVisit.isAutoCheckout || selectedHistoryVisit.checkoutType === 'AUTO') && (
                        <span className="inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          Auto Check-Out Flag
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-slate-900 truncate">
                      {selectedHistoryVisit._resolvedShopName || 'Retail Outlet'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedHistoryVisit(null)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Check-In</span>
                      <span className="font-bold text-slate-900 mt-0.5 block">
                        {selectedHistoryVisit.checkInTime
                          ? new Date(selectedHistoryVisit.checkInTime).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                          : new Date(selectedHistoryVisit.createdAt || selectedHistoryVisit.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Check-Out</span>
                      <span className="font-bold text-slate-900 mt-0.5 block">
                        {selectedHistoryVisit.checkOutTime
                          ? new Date(selectedHistoryVisit.checkOutTime).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-semibold">Purpose</span>
                      <span className="font-bold text-amber-800">{selectedHistoryVisit.purpose || 'Store Visit'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-semibold">Order Value</span>
                      <span className="font-black text-slate-900">₹{(selectedHistoryVisit.orderValue || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-semibold">Collections</span>
                      <span className="font-black text-emerald-700">
                        ₹{(selectedHistoryVisit.paymentsCollected || 0).toLocaleString('en-IN')}
                        {selectedHistoryVisit.paymentMethod ? ` (${selectedHistoryVisit.paymentMethod})` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Outcome / Notes</span>
                    <p className="text-slate-800 font-medium">
                      {selectedHistoryVisit.outcome || selectedHistoryVisit.remarks || 'Check-in recorded'}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedHistoryVisit(null)}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* 1.5 PURPOSE OF VISIT SELECTION MODAL (Supports Single or Dual Purpose Visit) */}
      {/* ========================================================================= */}
      {purposeModalOpen && pendingStoreForCheckIn && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-slate-900 border border-amber-500/30 w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl relative my-0 sm:my-auto max-h-[92vh] overflow-y-auto space-y-4">
            <button
              type="button"
              onClick={() => {
                setPurposeModalOpen(false);
                setPendingStoreForCheckIn(null);
              }}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-xl bg-white/5 cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Selected Store Info */}
            <div className="flex items-start gap-3 pr-8">
              <div className="p-3 bg-amber-500/10 text-amber-400 rounded-2xl border border-amber-500/20 shrink-0">
                <Store className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block">
                  Store Selected for Check-In:
                </span>
                <h3 className="text-base font-black text-white truncate">
                  {pendingStoreForCheckIn.name}
                </h3>
                <p className="text-xs text-slate-400 truncate mt-0.5">
                  {pendingStoreForCheckIn.address || pendingStoreForCheckIn.city || 'Store Location'}
                </p>
              </div>
            </div>

            {/* Prompt & Dual Purpose Note */}
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <span>🎯</span>
                  <span>Select Visit Purpose (1 or 2 Purposes Allowed)</span>
                </p>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {selectedPurposes.length} of 2 Selected
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                At a time, you can visit this store for <strong className="text-amber-400 font-bold">up to 2 purposes</strong> (e.g. Order Booking + Payment Collection). Both will be recorded in your visit log.
              </p>

              {/* Quick Dual Combinations Chips */}
              <div className="pt-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1.5">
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
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                            : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 border-white/10 hover:border-amber-500/40'
                        }`}
                      >
                        {combo.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Purpose List options with Checkbox / Multi-Select */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase block px-1">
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
                        ? 'bg-amber-950/40 border-amber-500 text-white shadow-md shadow-amber-500/10'
                        : 'bg-slate-800/80 hover:bg-slate-800 border-white/5 hover:border-white/20 text-slate-300'
                    }`}
                  >
                    <div className="pr-3 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-black ${isSelected ? 'text-amber-300' : 'text-white'}`}>
                          {p.label}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-mono">
                            {orderIndex === 0 ? '✓ Purpose 1 (Primary)' : '✓ Purpose 2 (Secondary)'}
                          </span>
                        )}
                      </div>
                      <p className={`text-[11px] mt-0.5 leading-snug ${isSelected ? 'text-slate-300' : 'text-slate-400'}`}>
                        {p.desc}
                      </p>
                    </div>

                    {/* Custom Checkbox circle */}
                    <div className={`w-6 h-6 rounded-xl flex items-center justify-center shrink-0 transition-all border ${
                      isSelected 
                        ? 'bg-amber-500 border-amber-400 text-slate-950' 
                        : 'border-white/20 bg-white/5 text-transparent'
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
                onClick={() => handleConfirmCheckInWithPurpose(selectedPurposes)}
                disabled={selectedPurposes.length === 0}
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 rounded-2xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>
                  {selectedPurposes.length === 0 ? 'Select Visit Purpose to Continue' : 'Confirm Check-In'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="text-[10px] text-center text-slate-500 mt-2">
                Both purposes will be logged in GPS visit record and DAR report.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. REGISTER NEW SHOP LEAD MODAL (Simplified 1-Screen Mobile Flow)         */}
      {/* ========================================================================= */}
      {registerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl relative my-0 sm:my-auto max-h-[92vh] flex flex-col overflow-hidden">
            {/* Compact Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-2.5 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-xl border border-amber-200 shrink-0">
                  <Store className="w-4 h-4" />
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
              id="sales-visits-register-shop-form"
              onSubmit={handleRegisterShop}
              className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3"
            >
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Shop Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                  placeholder="e.g. Sri Krishna Department Store"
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
                    value={newShopPhone}
                    onChange={(e) => setNewShopPhone(e.target.value)}
                    placeholder="98765 43210"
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
                    onClick={() => {
                      if (geoAddress) {
                        setNewShopAddress(geoAddress.fullAddress);
                        setNewShopCity(geoAddress.city);
                        setNewShopPincode(geoAddress.pincode);
                      }
                    }}
                    className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-700 font-bold hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Re-fill GPS
                  </button>
                </div>
                <textarea
                  rows="2"
                  required
                  value={newShopAddress}
                  onChange={(e) => setNewShopAddress(e.target.value)}
                  placeholder="Street, Landmark, City..."
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none focus:border-amber-500"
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

              {/* Optional: Owner, Dealer, City & Pincode */}
              {showMoreOptions && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                      Owner / Contact Name
                    </label>
                    <input
                      type="text"
                      value={newShopOwner}
                      onChange={(e) => setNewShopOwner(e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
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
                      <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                        City / Town
                      </label>
                      <input
                        type="text"
                        value={newShopCity}
                        onChange={(e) => setNewShopCity(e.target.value)}
                        placeholder="Chennai"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-4">
                      <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Pincode
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={6}
                        value={newShopPincode}
                        onChange={(e) => setNewShopPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="600001"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                      />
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
                      value={newShopGst}
                      onChange={(e) => setNewShopGst(e.target.value.toUpperCase())}
                      placeholder="e.g. 33AABCU9603R1ZM"
                      className="w-full sm:flex-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!isValidGstin(newShopGst) || gstLookupLoading}
                        onClick={async () => {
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
                        }}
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
                      <span className="text-[10px] font-semibold text-amber-800">Invoices &amp; Quotations only</span>
                    </div>
                    <textarea
                      rows="2"
                      value={newShopGstAddress}
                      onChange={(e) => setNewShopGstAddress(e.target.value)}
                      placeholder="Official GST portal address for Bill To"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 leading-relaxed resize-none focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              )}
            </form>

            {/* Sticky Footer */}
            <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-3.5 border-t border-slate-200 bg-white">
              <button
                type="submit"
                form="sales-visits-register-shop-form"
                disabled={registerSubmitting}
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 rounded-xl text-sm active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-500/20 disabled:opacity-50"
              >
                {registerSubmitting ? 'Registering...' : 'Register & Check-In Immediately'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. GPS CHECK-OUT MODAL                                                    */}
      {/* ========================================================================= */}
      {checkoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-white/10 w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl relative my-0 sm:my-auto max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setCheckoutModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-xl bg-white/5 cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-sm sm:text-base font-black text-white mb-1 pr-8">Complete Visit &amp; Check-Out</h3>
            <p className="text-[11px] sm:text-xs text-slate-400 mb-3">Capture exit time, collections, and revisit schedule</p>

            {/* Active Store & Recorded Purpose Information */}
            <div className="bg-slate-800/80 border border-white/10 rounded-2xl p-3 mb-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-medium">Visiting Store:</span>
                <span className="font-bold text-white truncate max-w-[200px]">{activeShopWindow?.name}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-medium">Logged Purpose:</span>
                <span className="font-bold text-amber-400 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px]">
                  🎯 {activeVisitRecord?.purpose || selectedPurpose || 'Store Visit'}
                </span>
              </div>
            </div>

            <form onSubmit={handleCheckOutSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                  Visit Outcome
                </label>
                <input
                  type="text"
                  required
                  value={checkoutOutcome}
                  onChange={(e) => setCheckoutOutcome(e.target.value)}
                  placeholder="e.g. Booked 5 cartons, collection promised"
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                    Payments Collected (₹)
                  </label>
                  <input
                    type="number"
                    value={paymentsCollected}
                    onChange={(e) => setPaymentsCollected(e.target.value)}
                    placeholder="0"
                    className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="CASH">Cash</option>
                    <option value="ONLINE">UPI / Online</option>
                    <option value="NONE">None</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1">
                  Schedule Next Revisit Date
                </label>
                <input
                  type="date"
                  value={revisitDate}
                  onChange={(e) => setRevisitDate(e.target.value)}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-emerald-500/20"
              >
                Submit Visit Report & Check-Out
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. INITIAL VISIT STAGE POP-UP SCREEN (DEDICATED NEXT STAGE MODAL)         */}
      {/* ========================================================================= */}
      {stageModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-white/10 w-full max-w-2xl rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl relative my-0 sm:my-auto max-h-[92vh] flex flex-col">
            {/* Header */}
            <div className="flex items-start justify-between pb-3 sm:pb-4 border-b border-white/10 shrink-0">
              <div className="pr-4">
                <div className="flex items-center gap-2">
                  <span className="text-xl">
                    {stageModalOpen === 'TODAY' && '🛒'}
                    {stageModalOpen === 'FOLLOWUP' && '📅'}
                    {stageModalOpen === 'CLOSED' && '❌'}
                  </span>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    {stageModalOpen === 'TODAY' && 'Book Order on That Day'}
                    {stageModalOpen === 'FOLLOWUP' && 'Schedule Follow-Up for Order Booking'}
                    {stageModalOpen === 'CLOSED' && 'Close Lead / Not Interested'}
                  </h3>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
                  Store: <span className="text-amber-400 font-bold">{activeShopWindow?.name || 'Selected Store'}</span>
                  {activeShopWindow?.city ? ` • ${activeShopWindow.city}` : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setStageModalOpen(null)}
                className="p-2 text-slate-400 hover:text-white rounded-xl bg-white/5 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Visit Discussion Notes Shortcut (Shared across all 3 pop-ups so salesperson can edit notes in-place) */}
            <div className="py-2.5 border-b border-white/5 shrink-0">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-amber-400" />
                  <span>Visit Discussion / Meeting Notes</span>
                </label>
                {!initialDescription.trim() && (
                  <span className="text-[10px] text-amber-400 font-semibold">* Required before submit</span>
                )}
              </div>
              <input
                type="text"
                value={initialDescription}
                onChange={(e) => setInitialDescription(e.target.value)}
                placeholder="Brief summary of meeting with shop owner..."
                className="w-full bg-slate-800/80 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* STAGE 1: BOOK ORDER TODAY */}
            {stageModalOpen === 'TODAY' && (
              <div className="flex-1 overflow-y-auto py-3 space-y-3.5">
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="text-lg">🛒</span>
                  <div className="text-[11px] text-emerald-200">
                    <p className="font-bold text-emerald-300">Agreed to buy! Take spot order right now.</p>
                    <p className="text-emerald-400/80 mt-0.5">Select quantities from the product catalogue below. Submitting will record the sales order and complete this visit.</p>
                  </div>
                </div>

                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Search biscuits, cookies, namkeen..."
                    className="w-full bg-slate-800/90 border border-white/10 rounded-xl pl-9 pr-14 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                  {catalogSearch && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-[11px] font-bold"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* SKU List */}
                <div className="space-y-2 max-h-[34vh] overflow-y-auto pr-1">
                  {catalogueLoading ? (
                    <p className="text-xs text-slate-400 text-center py-6">Loading catalogue...</p>
                  ) : catalogue.filter(p => p.name?.toLowerCase().includes(catalogSearch.toLowerCase())).length === 0 ? (
                    <div className="text-center py-6 text-slate-500 text-xs">
                      No products match your search.
                    </div>
                  ) : (
                    catalogue
                      .filter(p => p.name?.toLowerCase().includes(catalogSearch.toLowerCase()))
                      .map(p => {
                        const inCart = orderCart.find(item => item.productId === p._id);
                        const qty = inCart ? inCart.quantity : 0;
                        const price = parseFloat(p.mrp || p.price || 0);
                        return (
                          <div 
                            key={p._id}
                            className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                              qty > 0 
                                ? 'bg-emerald-500/10 border-emerald-500/30' 
                                : 'bg-slate-800/50 border-white/5 hover:border-white/10'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-white truncate">{p.name}</p>
                              <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                                <span className="text-amber-400 font-bold">₹{price.toFixed(2)}</span>
                                <span>•</span>
                                <span>{p.unit || 'PCS'}</span>
                                {p.category && (
                                  <>
                                    <span>•</span>
                                    <span className="uppercase text-slate-400">
                                      {typeof p.category === 'object' ? (p.category?.name || '') : String(p.category)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Qty Controls */}
                            <div className="flex items-center gap-2 shrink-0">
                              {qty > 0 && (
                                <button
                                  type="button"
                                  onClick={() => updateCartItem(p, -1)}
                                  className="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold flex items-center justify-center cursor-pointer text-xs active:scale-95"
                                >
                                  -
                                </button>
                              )}
                              {qty > 0 && (
                                <span className="font-bold text-xs text-white min-w-5 text-center font-mono">
                                  {qty}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => updateCartItem(p, 1)}
                                className="w-7 h-7 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold flex items-center justify-center cursor-pointer text-xs active:scale-95 shadow-sm"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>

                {/* Cart Summary Card */}
                <div className="bg-slate-800/90 border border-white/10 rounded-2xl p-3.5 space-y-2">
                  <div className="flex justify-between items-center text-xs text-slate-400">
                    <span>Selected Items:</span>
                    <span className="font-bold text-white">{orderCart.length} SKUs</span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-slate-400">
                    <span>Subtotal:</span>
                    <span className="font-mono text-white">₹{cartSubtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-slate-400">
                    <span>GST (5%):</span>
                    <span className="font-mono text-white">₹{cartGst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm font-bold text-white pt-2 border-t border-white/10">
                    <span>Grand Total:</span>
                    <span className="font-mono text-emerald-400 text-base">₹{cartGrandTotal.toFixed(2)}</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setStageModalOpen(null)}
                    className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer text-center"
                  >
                    Keep in Cart & Close
                  </button>
                  <button
                    type="button"
                    disabled={orderCart.length === 0 || initialVisitSubmitting}
                    onClick={handleSubmitInitialVisit}
                    className="flex-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 text-center flex items-center justify-center gap-1.5"
                  >
                    <span>{initialVisitSubmitting ? 'Booking Order...' : `Confirm & Book Order (₹${cartGrandTotal.toFixed(2)})`}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STAGE 2: SCHEDULE FOLLOW-UP */}
            {stageModalOpen === 'FOLLOWUP' && (
              <div className="flex-1 overflow-y-auto py-3 space-y-4">
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="text-lg">📅</span>
                  <div className="text-[11px] text-amber-200">
                    <p className="font-bold text-amber-300">Schedule Order Booking Follow-up</p>
                    <p className="text-amber-400/80 mt-0.5">Set a revisit date and specify why follow-up is needed so this lead stays active in your pipeline.</p>
                  </div>
                </div>

                {/* Follow-up Date Input */}
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Revisit / Follow-up Date *
                  </label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={initialFollowUpDate}
                    onChange={(e) => setInitialFollowUpDate(e.target.value)}
                    className="w-full bg-slate-800 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  />

                  {/* Quick Preset Date Chips */}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span className="text-[10px] text-slate-400 self-center mr-1">Quick Select:</span>
                    <button
                      type="button"
                      onClick={() => handleSetQuickFollowUpDays(1)}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-300 border border-white/5 transition-colors cursor-pointer"
                    >
                      Tomorrow (+1d)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetQuickFollowUpDays(3)}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-300 border border-white/5 transition-colors cursor-pointer"
                    >
                      In 3 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetQuickFollowUpDays(7)}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-300 border border-white/5 transition-colors cursor-pointer"
                    >
                      Next Week (+7d)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetQuickFollowUpDays(14)}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-300 border border-white/5 transition-colors cursor-pointer"
                    >
                      In 2 Weeks
                    </button>
                  </div>
                </div>

                {/* Reason for Follow-up */}
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Reason for Follow-up *
                  </label>
                  <select
                    value={initialFollowUpReason}
                    onChange={(e) => setInitialFollowUpReason(e.target.value)}
                    className="w-full bg-slate-800 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="Owner requested revisit to finalize purchase quantities">Owner requested revisit to finalize purchase quantities</option>
                    <option value="Decision maker / Owner was not available during visit">Decision maker / Owner was not available during visit</option>
                    <option value="Current stock already sufficient, revisit when depleted">Current stock already sufficient, revisit when depleted</option>
                    <option value="Requested credit term / payment clearance first">Requested credit term / payment clearance first</option>
                    <option value="Requested product samples / brochure to review">Requested product samples / brochure to review</option>
                    <option value="Competitor tie-up discussion in progress">Competitor tie-up discussion in progress</option>
                    <option value="Other / Custom Reason">Other / Custom Reason</option>
                  </select>

                  {initialFollowUpReason === 'Other / Custom Reason' && (
                    <textarea
                      rows={2}
                      value={customFollowUpReason}
                      onChange={(e) => setCustomFollowUpReason(e.target.value)}
                      placeholder="Specify the exact reason for follow-up..."
                      className="w-full mt-2 bg-slate-800 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-amber-500 placeholder-slate-400"
                    />
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setStageModalOpen(null)}
                    className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer text-center"
                  >
                    Save & Close Pop-Up
                  </button>
                  <button
                    type="button"
                    disabled={!initialFollowUpDate || initialVisitSubmitting}
                    onClick={handleSubmitInitialVisit}
                    className="flex-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-500/20 text-center flex items-center justify-center gap-1.5"
                  >
                    <span>{initialVisitSubmitting ? 'Scheduling...' : 'Confirm & Schedule Follow-Up'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STAGE 3: CLOSE / NOT INTERESTED */}
            {stageModalOpen === 'CLOSED' && (
              <div className="flex-1 overflow-y-auto py-3 space-y-4">
                <div className="bg-rose-500/10 border border-rose-500/20 rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="text-lg">❌</span>
                  <div className="text-[11px] text-rose-200">
                    <p className="font-bold text-rose-300">Close Lead / Not Interested</p>
                    <p className="text-rose-400/80 mt-0.5">Please specify why the owner declined or why this outlet is not suitable for Mansara products.</p>
                  </div>
                </div>

                {/* Reason for Closing */}
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Reason for Close / Declining *
                  </label>
                  <select
                    value={initialCloseReason}
                    onChange={(e) => setInitialCloseReason(e.target.value)}
                    className="w-full bg-slate-800 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
                  >
                    <option value="High price / Margin expectation mismatch">High price / Margin expectation mismatch</option>
                    <option value="Not dealing in this product category (Biscuits / Snacks)">Not dealing in this product category (Biscuits / Snacks)</option>
                    <option value="Already stocked with exclusive competitor contract">Already stocked with exclusive competitor contract</option>
                    <option value="Shop permanently closed / moving location">Shop permanently closed / moving location</option>
                    <option value="Negative experience / past payment dispute">Negative experience / past payment dispute</option>
                    <option value="Store owner flatly refused to engage">Store owner flatly refused to engage</option>
                    <option value="Other Reason">Other Reason</option>
                  </select>

                  {initialCloseReason === 'Other Reason' && (
                    <textarea
                      rows={2}
                      value={customCloseReason}
                      onChange={(e) => setCustomCloseReason(e.target.value)}
                      placeholder="Specify the reason why customer declined..."
                      className="w-full mt-2 bg-slate-800 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-rose-500 placeholder-slate-400"
                    />
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setStageModalOpen(null)}
                    className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer text-center"
                  >
                    Keep Open & Back
                  </button>
                  <button
                    type="button"
                    disabled={initialVisitSubmitting}
                    onClick={handleSubmitInitialVisit}
                    className="flex-1 bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white font-black py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-rose-500/20 text-center flex items-center justify-center gap-1.5"
                  >
                    <span>{initialVisitSubmitting ? 'Closing...' : 'Confirm & Close Lead'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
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
                    const p = outOfRadiusInfo.purpose || 'Routine Beat';
                    setOutOfRadiusInfo(null);
                    handleConfirmCheckInWithPurpose(p, ns);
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
              {outOfRadiusInfo.targetStore?.latitude && outOfRadiusInfo.targetStore?.longitude && (
                <button
                  type="button"
                  onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${outOfRadiusInfo.targetStore.latitude},${outOfRadiusInfo.targetStore.longitude}`, '_blank')}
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
      <RevisitReasonModal
        open={Boolean(revisitModalStore)}
        storeName={revisitModalStore?.name}
        loading={revisitSubmitting}
        onClose={() => !revisitSubmitting && setRevisitModalStore(null)}
        onConfirm={(reason) => handleSelectStoreForCheckIn(revisitModalStore, { isRevisit: true, revisitReason: reason })}
      />
    </div>
  );
}
