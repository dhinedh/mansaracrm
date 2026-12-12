import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, HelpCircle, Layers, ExternalLink } from 'lucide-react';
import { loadGoogleMapsSdk } from '../utils/googleMapsLoader';

const TAMIL_NADU_DISTRICTS = [
  { name: 'Chennai', coords: [13.0827, 80.2707], isCity: true },
  { name: 'Coimbatore', coords: [11.0168, 76.9558], isCity: true },
  { name: 'Madurai', coords: [9.9252, 78.1198], isCity: true },
  { name: 'Tiruchirappalli', coords: [10.7905, 78.7047], isCity: true },
  { name: 'Salem', coords: [11.6643, 78.1460], isCity: true },
  { name: 'Tirunelveli', coords: [8.7139, 77.7567] },
  { name: 'Vellore', coords: [12.9165, 79.1325] },
  { name: 'Erode', coords: [11.3410, 77.7172] },
  { name: 'Thoothukudi', coords: [8.7642, 78.1348] },
  { name: 'Thanjavur', coords: [10.7870, 79.1378] },
  { name: 'Tiruppur', coords: [11.1085, 77.3411] },
  { name: 'Kanchipuram', coords: [12.8387, 79.7016] },
  { name: 'Tiruvallur', coords: [13.1394, 79.9071] },
  { name: 'Cuddalore', coords: [11.7480, 79.7714] },
  { name: 'Villupuram', coords: [11.9401, 79.4861] },
  { name: 'Dindigul', coords: [10.3673, 77.9803] },
  { name: 'Karur', coords: [10.9601, 78.0766] },
  { name: 'Namakkal', coords: [11.2189, 78.1674] },
  { name: 'Thiruvarur', coords: [10.7722, 79.6361] },
  { name: 'Nagapattinam', coords: [10.7656, 79.8433] },
  { name: 'Pudukkottai', coords: [10.3797, 78.8203] },
  { name: 'Ramanathapuram', coords: [9.3639, 78.8395] },
  { name: 'Sivaganga', coords: [9.8433, 78.4809] },
  { name: 'Virudhunagar', coords: [9.5680, 77.9624] },
  { name: 'Theni', coords: [10.0104, 77.4768] },
  { name: 'Tenkasi', coords: [8.9593, 77.3150] },
  { name: 'Kanniyakumari', coords: [8.0883, 77.5385] },
  { name: 'Dharmapuri', coords: [12.1211, 78.1582] },
  { name: 'Krishnagiri', coords: [12.5266, 78.2145] },
  { name: 'Tirupathur', coords: [12.4934, 78.5678] },
  { name: 'Ranipet', coords: [12.9272, 79.3327] },
  { name: 'Kallakurichi', coords: [11.7380, 78.9634] },
  { name: 'Tiruvannamalai', coords: [12.2272, 79.0700] },
  { name: 'Ariyalur', coords: [11.1401, 79.0786] },
  { name: 'Perambalur', coords: [11.2342, 78.8820] },
  { name: 'Mayiladuthurai', coords: [11.1018, 79.6521] },
  { name: 'The Nilgiris', coords: [11.4167, 76.7000] },
  { name: 'Chengalpattu', coords: [12.6934, 79.9756] },
];

const CHENNAI_ZONES = [
  { name: 'Thiruvottiyur', coords: [13.1600, 80.3000] },
  { name: 'Manali', coords: [13.1670, 80.2600] },
  { name: 'Madhavaram', coords: [13.1500, 80.2300] },
  { name: 'Tondiarpet', coords: [13.1250, 80.2900] },
  { name: 'Royapuram', coords: [13.1100, 80.2900] },
  { name: 'Thiru-Vi-Ka Nagar', coords: [13.1070, 80.2450] },
  { name: 'Ambattur', coords: [13.1143, 80.1548] },
  { name: 'Anna Nagar', coords: [13.0850, 80.2100] },
  { name: 'Teynampet', coords: [13.0450, 80.2500] },
  { name: 'Kodambakkam', coords: [13.0500, 80.2200] },
  { name: 'Valasaravakkam', coords: [13.0400, 80.1700] },
  { name: 'Alandur', coords: [13.0030, 80.2000] },
  { name: 'Adyar', coords: [13.0063, 80.2574] },
  { name: 'Perungudi', coords: [12.9650, 80.2450] },
  { name: 'Sholinganallur', coords: [12.9000, 80.2270] },
];

const COIMBATORE_ZONES = [
  { name: 'Coimbatore North', coords: [11.0300, 76.9600] },
  { name: 'Coimbatore South', coords: [10.9900, 76.9600] },
  { name: 'Pollachi', coords: [10.6590, 77.0078] },
  { name: 'Mettupalayam', coords: [11.3000, 76.9400] },
  { name: 'Sulur', coords: [11.0200, 77.1200] },
  { name: 'Singanallur', coords: [11.0000, 77.0200] },
];

const MADURAI_ZONES = [
  { name: 'Madurai North', coords: [9.9500, 78.1200] },
  { name: 'Madurai South', coords: [9.9000, 78.1200] },
  { name: 'Madurai East', coords: [9.9300, 78.1600] },
  { name: 'Madurai West', coords: [9.9300, 78.0800] },
  { name: 'Thirumangalam', coords: [9.8200, 77.9900] },
  { name: 'Melur', coords: [10.0400, 78.3300] },
];

const TRICHY_ZONES = [
  { name: 'Trichy East', coords: [10.8100, 78.7100] },
  { name: 'Trichy West', coords: [10.8000, 78.6800] },
  { name: 'Srirangam', coords: [10.8600, 78.6900] },
  { name: 'Lalgudi', coords: [10.8700, 78.8300] },
  { name: 'Thiruverumbur', coords: [10.7800, 78.7700] },
  { name: 'Manapparai', coords: [10.6075, 78.4164] },
];

const SALEM_ZONES = [
  { name: 'Salem North', coords: [11.6800, 78.1500] },
  { name: 'Salem South', coords: [11.6400, 78.1500] },
  { name: 'Salem West', coords: [11.6600, 78.1100] },
  { name: 'Salem East', coords: [11.6600, 78.1900] },
  { name: 'Omalur', coords: [11.7400, 78.0400] },
  { name: 'Attur', coords: [11.5900, 78.6000] },
];

const CITY_VIEWS = {
  CHENNAI: { center: { lat: 13.04, lng: 80.22 }, zoom: 11, items: CHENNAI_ZONES },
  COIMBATORE: { center: { lat: 11.0168, lng: 76.9558 }, zoom: 11, items: COIMBATORE_ZONES },
  MADURAI: { center: { lat: 9.9252, lng: 78.1198 }, zoom: 11, items: MADURAI_ZONES },
  TRICHY: { center: { lat: 10.7905, lng: 78.7047 }, zoom: 11, items: TRICHY_ZONES },
  SALEM: { center: { lat: 11.6643, lng: 78.1460 }, zoom: 11, items: SALEM_ZONES },
};

export default function ZoneSelectionMap({
  selectedZones = [],
  onToggleZone,
  zoneConflicts = [],
  isGrowthPartner = false,
  height = '400px',
}) {
  const mapContainerRef = useRef(null);
  const googleMapRef = useRef(null);
  const overlaysRef = useRef([]);
  const [mapEngine, setMapEngine] = useState('loading'); // 'loading' | 'google' | 'grid'
  const [viewState, setViewState] = useState('TN');
  const [filterText, setFilterText] = useState('');

  useEffect(() => {
    let active = true;
    loadGoogleMapsSdk()
      .then(() => { if (active) setMapEngine('google'); })
      .catch(() => { if (active) setMapEngine('grid'); });
    return () => { active = false; };
  }, []);

  // Init Google Map
  useEffect(() => {
    if (mapEngine !== 'google' || !mapContainerRef.current || !window.google?.maps?.Map) return;
    const gMap = new window.google.maps.Map(mapContainerRef.current, {
      center: { lat: 11.1271, lng: 78.6569 },
      zoom: 7,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
    });
    googleMapRef.current = gMap;
    return () => {
      overlaysRef.current.forEach(ov => ov.setMap(null));
      overlaysRef.current = [];
      googleMapRef.current = null;
    };
  }, [mapEngine]);

  const currentItems = viewState === 'TN'
    ? TAMIL_NADU_DISTRICTS
    : (CITY_VIEWS[viewState]?.items || TAMIL_NADU_DISTRICTS);

  const handleItemClick = (item) => {
    if (viewState === 'TN' && item.isCity) {
      const targetKey = item.name === 'Tiruchirappalli' ? 'TRICHY' : item.name.toUpperCase();
      if (CITY_VIEWS[targetKey]) {
        if (mapEngine === 'google' && googleMapRef.current) {
          googleMapRef.current.panTo(CITY_VIEWS[targetKey].center);
          googleMapRef.current.setZoom(CITY_VIEWS[targetKey].zoom);
        }
        setViewState(targetKey);
        return;
      }
    }
    onToggleZone?.(item.name);
  };

  // Render Google Map overlays
  useEffect(() => {
    if (mapEngine !== 'google' || !googleMapRef.current || !window.google?.maps) return;
    const gmaps = window.google.maps;
    overlaysRef.current.forEach(ov => ov.setMap(null));
    overlaysRef.current = [];
    const infoWin = new gmaps.InfoWindow();

    currentItems.forEach((item) => {
      const isSelected = selectedZones.includes(item.name);
      const conflict = zoneConflicts.find((c) => c.zones && c.zones.includes(item.name));

      const strokeColor = conflict ? '#d97706' : isSelected ? '#e11d48' : '#475569';
      const fillColor = conflict ? '#f59e0b' : isSelected ? '#e11d48' : '#94a3b8';
      const fillOpacity = conflict || isSelected ? 0.32 : 0.14;
      const radius = viewState === 'TN' ? (item.isCity ? 12000 : 16000) : (viewState === 'CHENNAI' ? 1200 : 2500);

      const circle = new gmaps.Circle({
        map: googleMapRef.current,
        center: { lat: item.coords[0], lng: item.coords[1] },
        radius,
        strokeColor,
        fillColor,
        fillOpacity,
        strokeWeight: conflict || isSelected ? 2.5 : 1.5,
      });

      const marker = new gmaps.Marker({
        map: googleMapRef.current,
        position: { lat: item.coords[0], lng: item.coords[1] },
        title: item.name,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: isSelected ? 9 : conflict ? 8 : 5,
          fillColor: isSelected ? '#e11d48' : conflict ? '#d97706' : '#ffffff',
          fillOpacity: 1,
          strokeColor: isSelected ? '#9f1239' : conflict ? '#92400e' : '#475569',
          strokeWeight: 2,
        },
        label: {
          text: `${item.name}${isSelected ? ' ✓' : conflict ? ' !' : ''}`,
          color: '#0f172a',
          fontSize: '10px',
          fontWeight: '700',
        },
      });

      const openInfo = () => {
        infoWin.setContent(`
          <div style="font-family:system-ui,sans-serif;font-size:11px;min-width:120px;">
            <strong style="font-size:12px;">${item.name}</strong>
            ${viewState === 'TN' && item.isCity
              ? `<div style="color:#e11d48;font-weight:700;margin-top:3px;">Click to open sub-zones</div>`
              : `<div style="margin-top:3px;color:${isSelected ? '#e11d48' : '#64748b'};font-weight:700;">${isSelected ? '✔ Selected' : 'Available'}</div>`
            }
            ${conflict ? `<div style="color:#d97706;font-weight:700;margin-top:3px;">⚠️ ${conflict.companyName}</div>` : ''}
          </div>
        `);
        infoWin.setPosition({ lat: item.coords[0], lng: item.coords[1] });
        infoWin.open(googleMapRef.current);
      };

      circle.addListener('click', () => handleItemClick(item));
      marker.addListener('click', () => handleItemClick(item));
      marker.addListener('mouseover', openInfo);
      overlaysRef.current.push(circle, marker);
    });
  }, [mapEngine, viewState, selectedZones, zoneConflicts, isGrowthPartner]);

  const handleBackToTN = () => {
    if (mapEngine === 'google' && googleMapRef.current) {
      googleMapRef.current.panTo({ lat: 11.1271, lng: 78.6569 });
      googleMapRef.current.setZoom(7);
    }
    setViewState('TN');
  };

  if (mapEngine === 'loading') {
    return (
      <div className="w-full bg-slate-50 border border-slate-200 rounded-2xl flex flex-col items-center justify-center text-slate-400 space-y-2" style={{ height }}>
        <Loader2 className="w-8 h-8 animate-spin text-rose-600" />
        <span className="text-xs font-semibold">Initializing Google Maps...</span>
      </div>
    );
  }

  const displayedItems = currentItems.filter(it =>
    !filterText.trim() || it.name.toLowerCase().includes(filterText.trim().toLowerCase())
  );

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center space-x-2 text-[10px] uppercase font-black tracking-wider">
          <Layers className="w-3.5 h-3.5 text-rose-600" />
          <span className="text-slate-500">
            {viewState === 'TN' ? `Tamil Nadu — ${TAMIL_NADU_DISTRICTS.length} Districts` :
             viewState === 'CHENNAI' ? `Chennai — ${CHENNAI_ZONES.length} Zones` :
             viewState === 'COIMBATORE' ? `Coimbatore — ${COIMBATORE_ZONES.length} Zones` :
             viewState === 'MADURAI' ? `Madurai — ${MADURAI_ZONES.length} Zones` :
             viewState === 'TRICHY' ? `Trichy — ${TRICHY_ZONES.length} Zones` :
             viewState === 'SALEM' ? `Salem — ${SALEM_ZONES.length} Zones` : ''}
          </span>
        </div>
        {viewState !== 'TN' && (
          <button
            type="button"
            onClick={handleBackToTN}
            className="inline-flex items-center space-x-1 text-slate-600 hover:text-rose-600 text-[10px] font-bold bg-slate-100 hover:bg-rose-50 px-2 py-1 rounded-lg border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Back to Tamil Nadu</span>
          </button>
        )}
      </div>

      {mapEngine === 'google' ? (
        <div className="relative border border-slate-200 rounded-2xl overflow-hidden shadow-inner" style={{ height }}>
          <div ref={mapContainerRef} className="w-full h-full" />
          <div className="absolute bottom-3 left-3 z-10 bg-white/95 backdrop-blur-sm border border-slate-200 p-2.5 rounded-xl text-[9px] font-bold text-slate-600 space-y-1.5 shadow-sm">
            {isGrowthPartner && zoneConflicts.length > 0 && (
              <div className="text-[9px] text-rose-700 bg-rose-50 border border-rose-100 px-2 py-1 rounded-lg font-black uppercase mb-1">
                ⚠️ Growth Partner Conflict!
              </div>
            )}
            <div className="flex items-center space-x-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-400 border-2 border-rose-600 inline-block" />
              <span>Selected ({selectedZones.length})</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="w-3 h-3 rounded-full bg-amber-300 border-2 border-amber-600 inline-block" />
              <span>Active Conflict</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <span className="w-3 h-3 rounded-full bg-slate-200 border-2 border-slate-400 inline-block" />
              <span>Available</span>
            </div>
          </div>
          {selectedZones.length > 0 && (
            <div className="absolute top-3 right-3 z-10 bg-rose-600 text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-lg">
              {selectedZones.length} zone{selectedZones.length > 1 ? 's' : ''} selected
            </div>
          )}
        </div>
      ) : (
        <div className="border border-slate-200 rounded-2xl bg-slate-50/70 p-3 space-y-2.5 overflow-y-auto" style={{ maxHeight: height }}>
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter district or city zone..."
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-400"
            />
            {selectedZones.length > 0 && (
              <span className="bg-rose-600 text-white text-[10px] font-black px-2.5 py-1 rounded-full shrink-0">
                {selectedZones.length} selected
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {displayedItems.map((item) => {
              const isSelected = selectedZones.includes(item.name);
              const conflict = zoneConflicts.find((c) => c.zones && c.zones.includes(item.name));
              return (
                <div
                  key={item.name}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleItemClick(item)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleItemClick(item); } }}
                  className={`p-2 rounded-xl border text-left text-xs transition-all cursor-pointer flex items-center justify-between gap-1 ${
                    isSelected
                      ? 'bg-rose-600 text-white border-rose-600 font-bold'
                      : conflict
                        ? 'bg-amber-50 text-amber-800 border-amber-300 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300 font-semibold'
                  }`}
                >
                  <span className="truncate">{item.name}{item.isCity && viewState === 'TN' ? ' ▸' : ''}</span>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${item.coords[0]},${item.coords[1]}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className={`shrink-0 ${isSelected ? 'text-white/80 hover:text-white' : 'text-slate-400 hover:text-rose-600'}`}
                    title="View on Google Maps"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-[10px] text-slate-400 italic flex items-center gap-1">
        <HelpCircle className="w-3.5 h-3.5 text-slate-350 shrink-0" />
        <span>Click zones to toggle selection. Click Chennai, Coimbatore, Madurai, Trichy, or Salem to drill into sub-zones.</span>
      </p>
    </div>
  );
}
