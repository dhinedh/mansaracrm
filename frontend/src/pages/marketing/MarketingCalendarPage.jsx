// src/pages/marketing/MarketingCalendarPage.jsx
import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  MapPin,
  Users,
  Clock,
  CheckCircle2,
  AlertCircle,
  Camera,
  Image as ImageIcon,
  X,
  Upload,
  Search,
  Filter,
  Eye,
  Trash2,
  Edit3,
  CalendarDays,
  List,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

const MARKETING_EVENT_TYPES = [
  { value: 'Stall', label: 'Stall', color: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500' },
  { value: 'Exhibition', label: 'Exhibition', color: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-500' },
  { value: 'Promotion', label: 'Promotion', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  { value: 'Marketing Campaign', label: 'Marketing Campaign', color: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
  { value: 'Other', label: 'Other', color: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-500' },
];

const WORKFLOW_EVENT_TYPES = [
  { value: 'INVOICE_BILLED', label: 'Invoice Billed', color: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500' },
  { value: 'DISPATCH_ASSIGNED', label: 'Dispatch Assigned', color: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500' },
  { value: 'SCHEDULED_DELIVERY', label: 'Scheduled Delivery', color: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  { value: 'DATE_CHANGED', label: 'Delivery Rescheduled', color: 'bg-orange-50 text-orange-700 border-orange-200', dot: 'bg-orange-500' },
  { value: 'STOCK_TAKEN', label: 'Stock Taken', color: 'bg-violet-50 text-violet-700 border-violet-200', dot: 'bg-violet-500' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', color: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
  { value: 'DELIVERED', label: 'Delivered', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  { value: 'RETURN_SUBMITTED', label: 'Return Submitted', color: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-600' },
  { value: 'RETURN_VERIFIED', label: 'Return Verified', color: 'bg-teal-50 text-teal-700 border-teal-200', dot: 'bg-teal-500' },
  { value: 'FOLLOWUP_REVISIT', label: 'Store Follow-Up', color: 'bg-amber-100 text-amber-900 border-amber-300', dot: 'bg-amber-600' },
  { value: 'STORE_NEXT_VISIT', label: 'Store Next Visit', color: 'bg-rose-100 text-rose-900 border-rose-300', dot: 'bg-rose-600' },
];

const EVENT_TYPES = [...MARKETING_EVENT_TYPES, ...WORKFLOW_EVENT_TYPES];

export default function MarketingCalendarPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin =
    ['ADMIN', 'B2B_MANAGER'].includes(user?.role) ||
    ['ADMIN', 'B2B_MANAGER', 'MARKETING_MANAGER'].includes(user?.staffRole);
  const canManageEvents = user?.role !== 'DELIVERY_PERSON';

  const [events, setEvents] = useState([]);
  const [todayEvents, setTodayEvents] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  // Calendar Date State (Current Month / Year)
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDayDate, setSelectedDayDate] = useState(new Date());
  const [viewMode, setViewMode] = useState('calendar'); // 'calendar' | 'list'

  // Filters
  const [filterType, setFilterType] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterAssignee, setFilterAssignee] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingEventId, setEditingEventId] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  // Create Form State
  const [createForm, setCreateForm] = useState({
    title: '',
    eventType: 'Promotion',
    startDate: '',
    endDate: '',
    location: '',
    assignedUserIds: [],
    assignedTeam: '',
    description: '',
    status: 'UPCOMING'
  });
  const [creating, setCreating] = useState(false);

  // Complete Form State (Photo Upload)
  const [completionNotes, setCompletionNotes] = useState('');
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [filePreviews, setFilePreviews] = useState([]);
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    fetchEvents();
    fetchTodayEvents();
    if (canManageEvents) {
      fetchStaff();
    }
  }, [currentDate.getMonth(), currentDate.getFullYear(), canManageEvents]);

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const month = currentDate.getMonth();
      const year = currentDate.getFullYear();
      const res = await axios.get(`/marketing/events?month=${month}&year=${year}&_t=${Date.now()}`);
      if (res.data?.success) {
        setEvents(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load marketing events', err);
      setMessage({ text: 'Failed to load marketing calendar events', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const fetchTodayEvents = async () => {
    try {
      const params = { today: true, _t: Date.now() };
      if (!isAdmin) params.view = 'MY_EVENTS';
      const res = await axios.get('/marketing/events', { params });
      if (res.data?.success) {
        setTodayEvents(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load today marketing events', err);
    }
  };

  const fetchStaff = async () => {
    try {
      const res = await axios.get('/marketing/staff');
      if (res.data?.success) {
        setStaffList(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load staff list', err);
    }
  };

  // Month Navigation
  const prevMonth = () => {
    const next = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1);
    setCurrentDate(next);
    setSelectedDayDate(next);
  };
  const nextMonth = () => {
    const next = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    setCurrentDate(next);
    setSelectedDayDate(next);
  };
  const resetToToday = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDayDate(now);
  };

  // Status counts for current month (respecting search / type / assignee filters)
  const statusCounts = useMemo(() => {
    const base = events.filter(e => {
      if (filterType !== 'ALL' && e.eventType !== filterType) return false;
      if (filterAssignee !== 'ALL') {
        const hasUser = (e.assignedUserIds || []).some(u => (u._id || u) === filterAssignee);
        if (!hasUser) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !e.title?.toLowerCase().includes(q) &&
          !e.location?.toLowerCase().includes(q) &&
          !e.description?.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
    return {
      ALL: base.length,
      UPCOMING: base.filter(e => e.status === 'UPCOMING').length,
      ONGOING: base.filter(e => e.status === 'ONGOING').length,
      COMPLETED: base.filter(e => e.status === 'COMPLETED').length
    };
  }, [events, filterType, filterAssignee, searchQuery]);

  // Show workflow filter options only when workflow events are present or for Admin / Delivery roles
  const availableFilterTypes = useMemo(() => {
    const hasWorkflow = events.some(e => e.isWorkflowEvent || WORKFLOW_EVENT_TYPES.some(w => w.value === e.eventType));
    if (isAdmin || user?.role === 'DELIVERY_PERSON' || hasWorkflow) return EVENT_TYPES;
    return MARKETING_EVENT_TYPES;
  }, [events, isAdmin, user?.role]);

  // Filtered Events
  const filteredEvents = useMemo(() => {
    return events.filter(e => {
      if (filterType !== 'ALL' && e.eventType !== filterType) return false;
      if (filterStatus !== 'ALL' && e.status !== filterStatus) return false;
      if (filterAssignee !== 'ALL') {
        const hasUser = (e.assignedUserIds || []).some(u => (u._id || u) === filterAssignee);
        if (!hasUser) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = e.title?.toLowerCase().includes(q);
        const matchesLoc = e.location?.toLowerCase().includes(q);
        const matchesDesc = e.description?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesLoc && !matchesDesc) return false;
      }
      return true;
    });
  }, [events, filterType, filterStatus, filterAssignee, searchQuery]);

  // Calendar Days Computation
  const calendarDays = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay(); // 0 = Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days = [];

    // Empty cells for leading days
    for (let i = 0; i < firstDay; i++) {
      days.push({ dayNumber: null, isCurrentMonth: false });
    }

    // Days of current month
    const today = new Date();
    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(year, month, d);
      const isToday =
        today.getDate() === d &&
        today.getMonth() === month &&
        today.getFullYear() === year;

      // Find events spanning this day (supports multi-day events and exact start dates)
      const dayStart = new Date(year, month, d, 0, 0, 0, 0);
      const dayEnd = new Date(year, month, d, 23, 59, 59, 999);
      const dayEvents = filteredEvents.filter(ev => {
        const evStart = new Date(ev.startDate);
        const evEnd = ev.endDate ? new Date(ev.endDate) : evStart;
        return evStart <= dayEnd && evEnd >= dayStart;
      });

      days.push({
        dayNumber: d,
        date: dateObj,
        isCurrentMonth: true,
        isToday,
        events: dayEvents
      });
    }

    return days;
  }, [currentDate, filteredEvents]);

  const selectedDayEvents = useMemo(() => {
    if (!selectedDayDate) return [];
    const dayStart = new Date(
      selectedDayDate.getFullYear(),
      selectedDayDate.getMonth(),
      selectedDayDate.getDate(),
      0, 0, 0, 0
    );
    const dayEnd = new Date(
      selectedDayDate.getFullYear(),
      selectedDayDate.getMonth(),
      selectedDayDate.getDate(),
      23, 59, 59, 999
    );
    return filteredEvents.filter(ev => {
      const evStart = new Date(ev.startDate);
      const evEnd = ev.endDate ? new Date(ev.endDate) : evStart;
      return evStart <= dayEnd && evEnd >= dayStart;
    });
  }, [selectedDayDate, filteredEvents]);

  const toLocalDateTimeInput = (isoVal) => {
    if (!isoVal) return '';
    const d = new Date(isoVal);
    if (isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const formatDateForInput = (dateObj, hour = 10) => {
    if (!dateObj || isNaN(dateObj.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(hour)}:00`;
  };

  const openCreateModal = (prefillDate = null) => {
    const selfId = !isAdmin && (user?._id || user?.id) ? [String(user._id || user.id)] : [];
    const baseDate = prefillDate instanceof Date ? prefillDate : null;
    setEditingEventId(null);
    setCreateForm({
      title: '',
      eventType: 'Promotion',
      startDate: baseDate ? formatDateForInput(baseDate, 10) : '',
      endDate: baseDate ? formatDateForInput(baseDate, 18) : '',
      location: '',
      assignedUserIds: selfId,
      assignedTeam: '',
      description: '',
      status: 'UPCOMING'
    });
    setShowCreateModal(true);
  };

  const openEditModal = (ev) => {
    setEditingEventId(ev._id || ev.id);
    setCreateForm({
      title: ev.title || '',
      eventType: ev.eventType || 'Promotion',
      startDate: toLocalDateTimeInput(ev.startDate),
      endDate: toLocalDateTimeInput(ev.endDate),
      location: ev.location || '',
      assignedUserIds: (ev.assignedUserIds || []).map(u => String(u._id || u.id || u)),
      assignedTeam: ev.assignedTeam || '',
      description: ev.description || '',
      status: ev.status || 'UPCOMING'
    });
    setShowDetailModal(false);
    setShowCreateModal(true);
  };

  // Handle Event Create or Update
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = editingEventId
        ? await axios.put(`/marketing/events/${editingEventId}`, createForm)
        : await axios.post('/marketing/events', createForm);

      if (res.data?.success) {
        setMessage({
          text: editingEventId
            ? 'Marketing event updated successfully!'
            : 'Marketing event created successfully! Notifications dispatched to team.',
          type: 'success'
        });
        setShowCreateModal(false);
        setEditingEventId(null);
        setCreateForm({
          title: '',
          eventType: 'Promotion',
          startDate: '',
          endDate: '',
          location: '',
          assignedUserIds: [],
          assignedTeam: '',
          description: '',
          status: 'UPCOMING'
        });
        await Promise.all([fetchEvents(), fetchTodayEvents()]);
      }
    } catch (err) {
      alert(err.response?.data?.message || `Failed to ${editingEventId ? 'update' : 'create'} marketing event`);
    } finally {
      setCreating(false);
    }
  };

  // Handle File Selection for Event Photos
  const handleFileChange = (e) => {
    const files = Array.from(e.target.files);
    setSelectedFiles(files);
    const previews = files.map(f => URL.createObjectURL(f));
    setFilePreviews(previews);
  };

  // Handle Event Completion & Photo Upload
  const handleCompleteSubmit = async (e) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setCompleting(true);
    try {
      const formData = new FormData();
      formData.append('completionNotes', completionNotes);
      selectedFiles.forEach(file => {
        formData.append('photos', file);
      });

      const res = await axios.post(`/marketing/events/${selectedEvent._id}/complete`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data?.success) {
        setMessage({ text: 'Event marked as completed and photos uploaded successfully!', type: 'success' });
        setShowCompleteModal(false);
        setSelectedEvent(res.data.data);
        await Promise.all([fetchEvents(), fetchTodayEvents()]);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to complete event');
    } finally {
      setCompleting(false);
    }
  };

  const openEventDetails = (ev) => {
    if (ev?.isWorkflowEvent && ev?.dispatchId) {
      if (user?.role === 'DELIVERY_PERSON') {
        navigate(`/delivery/dispatches/${ev.dispatchId}`);
      } else {
        navigate(`/admin/dispatches/${ev.dispatchId}`);
      }
      return;
    }
    setSelectedEvent(ev);
    setShowDetailModal(true);
  };

  const openCompleteModal = (ev) => {
    setSelectedEvent(ev);
    setCompletionNotes(ev.completionNotes || '');
    setSelectedFiles([]);
    setFilePreviews([]);
    setShowCompleteModal(true);
  };

  const openGalleryModal = (ev, initialIndex = 0) => {
    setSelectedEvent(ev);
    setActivePhotoIndex(initialIndex);
    setShowGalleryModal(true);
  };

  return (
    <div className="p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 space-y-3.5 sm:space-y-5 max-w-7xl mx-auto">
      {/* Compact Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <span className="hidden sm:block text-[11px] font-black uppercase tracking-widest text-rose-500">
            Marketing &amp; Activations
          </span>
          <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <CalendarDays className="w-5 h-5 sm:w-6 sm:h-6 text-rose-600 shrink-0" />
            <span className="truncate">Marketing Calendar</span>
          </h1>
          <p className="hidden sm:block text-slate-500 text-xs mt-0.5">
            Schedule exhibitions, promotions, campaigns, stalls, and field activity photos.
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => { fetchEvents(); fetchTodayEvents(); }}
            className="p-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-pointer"
            title="Refresh Calendar"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <div className="inline-flex bg-slate-100 p-0.5 sm:p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>

          {canManageEvents && (
            <button
              type="button"
              onClick={() => openCreateModal(selectedDayDate)}
              className="inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-2 rounded-xl text-xs shadow-sm transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Add</span>
              <span className="hidden sm:inline">Schedule Event</span>
            </button>
          )}
        </div>
      </div>

      {/* Today's Planned Events Spotlight (Compact 1-row when empty) */}
      <div className="bg-gradient-to-r from-rose-50 via-amber-50/50 to-white border border-rose-200 rounded-2xl p-3 sm:p-3.5 shadow-2xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider shrink-0">
              <Sparkles className="w-2.5 h-2.5" />
              Today
            </span>
            <h2 className="text-xs sm:text-sm font-black text-slate-800 truncate">
              {isAdmin ? "Today's Planned Events" : "Today's Plan"} ({todayEvents.length})
            </h2>
          </div>
          <span className="text-[11px] font-bold text-slate-500 shrink-0">
            {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
        </div>

        {todayEvents.length === 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="truncate">
              {isAdmin ? 'No events scheduled today.' : 'No events assigned to you today.'}
            </span>
            {canManageEvents && (
              <button
                type="button"
                onClick={() => openCreateModal(new Date())}
                className="text-[11px] font-bold text-rose-600 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                + Plan for Today
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {todayEvents.map(ev => {
              const typeConfig = EVENT_TYPES.find(t => t.value === ev.eventType) || EVENT_TYPES[4];
              return (
                <div
                  key={ev._id || ev.id}
                  onClick={() => openEventDetails(ev)}
                  className="bg-white border border-rose-150 hover:border-rose-400 rounded-xl p-2.5 shadow-2xs flex flex-col justify-between gap-1.5 cursor-pointer transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className={`inline-block text-[9px] font-black uppercase px-2 py-0.5 rounded-full border mb-1 ${typeConfig.color}`}>
                        {ev.eventType}
                      </span>
                      <h3 className="font-bold text-slate-900 text-xs truncate">{ev.title}</h3>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate mt-0.5">
                        <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </p>
                    </div>
                    <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0">
                      {ev.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[10px]">
                    <span className="text-slate-500 truncate">
                      {(ev.assignedUserIds || []).length > 0
                        ? `Assigned: ${ev.assignedUserIds.map(u => u.name || 'Staff').join(', ')}`
                        : 'Unassigned'}
                    </span>
                    {canManageEvents && !ev.isWorkflowEvent && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openEditModal(ev); }}
                        className="text-rose-600 font-bold hover:underline shrink-0 cursor-pointer"
                      >
                        Update
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Global Alert Notification */}
      {message.text && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            message.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage({ text: '', type: '' })} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Smart Month Bar + 1-Tap Status Filter Strip + Collapsible Filters */}
      <div className="space-y-2.5">
        {/* Month Navigation (Overflow-Safe) */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-black text-slate-900 truncate min-w-0">
            {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </h2>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetToToday}
              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1-Tap Interactive Status Pills (No Scrollbar) */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          {[
            { id: 'ALL', label: `All (${statusCounts.ALL})`, active: 'bg-slate-900 text-white border-slate-900' },
            { id: 'UPCOMING', label: `Upcoming (${statusCounts.UPCOMING})`, active: 'bg-blue-600 text-white border-blue-600' },
            { id: 'ONGOING', label: `Ongoing (${statusCounts.ONGOING})`, active: 'bg-amber-500 text-slate-950 border-amber-500' },
            { id: 'COMPLETED', label: `Completed (${statusCounts.COMPLETED})`, active: 'bg-emerald-600 text-white border-emerald-600' }
          ].map(pill => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilterStatus(pill.id)}
              className={`px-2.5 py-1 rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterStatus === pill.id
                  ? pill.active
                  : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Search + On-Demand Filter Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title or location..."
              className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-rose-400"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters(prev => !prev)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
              showFilters || filterType !== 'ALL' || filterAssignee !== 'ALL'
                ? 'bg-rose-50 border-rose-300 text-rose-700'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filter</span>
            {(filterType !== 'ALL' || filterAssignee !== 'ALL') && (
              <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
            )}
          </button>
        </div>

        {/* Collapsible Secondary Filters */}
        {showFilters && (
          <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-2.5 p-3 bg-white border border-slate-200 rounded-2xl`}>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                Event Type
              </label>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="ALL">All Event Types</option>
                {availableFilterTypes.map(t => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>

            {isAdmin && (
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                  Assigned Personnel
                </label>
                <select
                  value={filterAssignee}
                  onChange={(e) => setFilterAssignee(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value="ALL">All Team Members</option>
                  {staffList.map(st => (
                    <option key={st._id} value={st._id}>
                      {st.name} ({st.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ─── CALENDAR VIEW ─── */}
      {viewMode === 'calendar' ? (
        <>
          {/* MOBILE (< md): Compact Full-Width 7-Column Grid + Selected Day Agenda (Zero Horizontal Scroll) */}
          <div className="md:hidden space-y-3">
            <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[10px] font-black uppercase text-slate-500 py-2">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {calendarDays.map((cell, idx) => {
                  const isSelected =
                    cell.isCurrentMonth &&
                    selectedDayDate &&
                    cell.date.getDate() === selectedDayDate.getDate() &&
                    cell.date.getMonth() === selectedDayDate.getMonth() &&
                    cell.date.getFullYear() === selectedDayDate.getFullYear();

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!cell.isCurrentMonth}
                      onClick={() => cell.isCurrentMonth && setSelectedDayDate(cell.date)}
                      className={`min-h-[48px] p-1 flex flex-col items-center justify-between transition-colors ${
                        !cell.isCurrentMonth
                          ? 'bg-slate-50/50 text-slate-300'
                          : isSelected
                          ? 'bg-rose-50 ring-1 ring-inset ring-rose-500'
                          : cell.isToday
                          ? 'bg-amber-50/50'
                          : 'bg-white active:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-bold w-6 h-6 rounded-full inline-flex items-center justify-center ${
                          isSelected
                            ? 'bg-rose-600 text-white font-black'
                            : cell.isToday
                            ? 'bg-rose-100 text-rose-700 font-black'
                            : cell.isCurrentMonth
                            ? 'text-slate-800'
                            : 'text-slate-300'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>

                      <div className="flex items-center justify-center gap-0.5 min-h-[8px] mt-0.5">
                        {cell.events && cell.events.length > 0 && (
                          <>
                            {cell.events.slice(0, 3).map((ev, eIdx) => {
                              const typeConfig = EVENT_TYPES.find(t => t.value === ev.eventType) || EVENT_TYPES[4];
                              return (
                                <span
                                  key={eIdx}
                                  className={`w-1.5 h-1.5 rounded-full ${typeConfig.dot || 'bg-rose-500'}`}
                                />
                              );
                            })}
                            {cell.events.length > 3 && (
                              <span className="text-[8px] font-black text-slate-500 leading-none">+</span>
                            )}
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Agenda Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase text-slate-400 block">Selected Day</span>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                    {selectedDayDate.toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    })}{' '}
                    ({selectedDayEvents.length})
                  </h3>
                </div>
                {canManageEvents && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDayDate)}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Here</span>
                  </button>
                )}
              </div>

              {selectedDayEvents.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-2">
                  No events scheduled for this date.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedDayEvents.map(ev => {
                    const typeConfig = EVENT_TYPES.find(t => t.value === ev.eventType) || EVENT_TYPES[4];
                    return (
                      <div
                        key={ev._id || ev.id}
                        onClick={() => openEventDetails(ev)}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className={`inline-block text-[9px] font-black uppercase px-2 py-0.5 rounded-full border mb-1 ${typeConfig.color}`}>
                              {ev.eventType}
                            </span>
                            <h4 className="font-bold text-slate-900 text-xs">{ev.title}</h4>
                            <p className="text-[11px] text-slate-600 flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </p>
                          </div>
                          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 shrink-0">
                            {ev.status}
                          </span>
                        </div>
                        {canManageEvents && !ev.isWorkflowEvent && (
                          <div className="flex items-center gap-2 pt-1.5 border-t border-slate-200/70">
                            {ev.status !== 'COMPLETED' && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); openCompleteModal(ev); }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                              >
                                Complete
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); openEditModal(ev); }}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold cursor-pointer"
                            >
                              Edit
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* DESKTOP (md+): Full 7-Column Grid with Click-to-Schedule */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-black uppercase text-slate-500 py-3">
              <span>Sun</span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 min-h-[550px]">
              {calendarDays.map((cell, idx) => (
                <div
                  key={idx}
                  onClick={() => cell.isCurrentMonth && setSelectedDayDate(cell.date)}
                  className={`group p-2 min-h-[105px] flex flex-col justify-between transition-colors ${
                    !cell.isCurrentMonth
                      ? 'bg-slate-50/40 text-slate-300'
                      : cell.isToday
                      ? 'bg-rose-50/25 ring-1 ring-inset ring-rose-300'
                      : 'bg-white hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-xs font-bold inline-flex items-center justify-center w-6 h-6 rounded-full ${
                        cell.isToday
                          ? 'bg-rose-600 text-white font-black'
                          : cell.isCurrentMonth
                          ? 'text-slate-700'
                          : 'text-slate-300'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    <div className="flex items-center gap-1">
                      {cell.events && cell.events.length > 0 && (
                        <span className="text-[10px] font-bold text-slate-400 font-mono">
                          {cell.events.length} ev
                        </span>
                      )}
                      {canManageEvents && cell.isCurrentMonth && (
                        <button
                          type="button"
                          title={`Schedule on ${cell.date.toLocaleDateString()}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreateModal(cell.date);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 transition-opacity cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 overflow-y-auto max-h-[85px] flex-1">
                    {cell.events?.map(ev => {
                      const typeConfig = EVENT_TYPES.find(t => t.value === ev.eventType) || EVENT_TYPES[4];
                      return (
                        <button
                          key={ev._id}
                          onClick={(e) => { e.stopPropagation(); openEventDetails(ev); }}
                          className={`w-full text-left p-1.5 rounded-lg border text-[10px] font-bold truncate block transition-transform hover:scale-[1.02] cursor-pointer shadow-2xs ${typeConfig.color}`}
                        >
                          <span className="truncate block font-black">{ev.title}</span>
                          <span className="text-[9px] opacity-80 flex items-center gap-1 mt-0.5 truncate">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            {ev.location}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        /* ─── LIST VIEW ─── */
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          {filteredEvents.length === 0 ? (
            <div className="p-16 text-center text-slate-400 space-y-2">
              <CalendarDays className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-sm text-slate-700">No marketing events scheduled</p>
              <p className="text-xs">Click "Schedule Event" above to create exhibitions, promotions, or stalls.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredEvents.map(ev => {
                const typeConfig = EVENT_TYPES.find(t => t.value === ev.eventType) || EVENT_TYPES[4];
                return (
                  <div key={ev._id} className="p-4 sm:p-5 hover:bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${typeConfig.color}`}>
                          {ev.eventType}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          ev.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' :
                          ev.status === 'ONGOING' ? 'bg-amber-100 text-amber-800' :
                          ev.status === 'CANCELLED' ? 'bg-slate-100 text-slate-600' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {ev.status}
                        </span>
                        <span className="text-xs text-slate-500 font-medium">
                          {new Date(ev.startDate).toLocaleDateString('en-IN', {
                            weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
                          })}
                        </span>
                      </div>

                      <h3 className="font-bold text-slate-900 text-sm">{ev.title}</h3>

                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{ev.location}</span>
                        {ev.assignedTeam && <span className="text-slate-400 font-medium">· Team: {ev.assignedTeam}</span>}
                      </p>

                      {ev.assignedUserIds && ev.assignedUserIds.length > 0 && (
                        <p className="text-xs text-slate-500 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Assigned: {ev.assignedUserIds.map(u => u.name || 'Member').join(', ')}</span>
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {ev.photos && ev.photos.length > 0 && (
                        <button
                          onClick={() => openGalleryModal(ev)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 rounded-xl border border-rose-100 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{ev.photos.length} Photos</span>
                        </button>
                      )}

                      {canManageEvents && !ev.isWorkflowEvent && ev.status !== 'COMPLETED' && (
                        <button
                          onClick={() => openCompleteModal(ev)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-xl border border-emerald-200 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Complete &amp; Upload</span>
                        </button>
                      )}

                      {canManageEvents && !ev.isWorkflowEvent && (
                        <button
                          onClick={() => openEditModal(ev)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl border border-indigo-200 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}

                      <button
                        onClick={() => openEventDetails(ev)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── Create Marketing Event Modal ─── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-sm p-0 sm:p-4">
          <div className="bg-white max-w-lg w-full rounded-t-3xl sm:rounded-2xl shadow-xl overflow-y-auto max-h-[90vh] p-5 sm:p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {editingEventId ? 'Update Marketing Event' : 'Schedule Marketing Event'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Assigned personnel receive instant updates for planned events.</p>
              </div>
              <button onClick={() => { setShowCreateModal(false); setEditingEventId(null); }} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Event Name / Campaign Title*</label>
                <input
                  type="text"
                  required
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  placeholder="e.g. Coimbatore Trade Fair Stall #24"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Event Type*</label>
                  <select
                    value={createForm.eventType}
                    onChange={(e) => setCreateForm({ ...createForm, eventType: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  >
                    {MARKETING_EVENT_TYPES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Status</label>
                  <select
                    value={createForm.status}
                    onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  >
                    <option value="UPCOMING">Upcoming</option>
                    <option value="ONGOING">Ongoing</option>
                    <option value="COMPLETED">Completed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Start Date &amp; Time*</label>
                  <input
                    type="datetime-local"
                    required
                    value={createForm.startDate}
                    onChange={(e) => setCreateForm({ ...createForm, startDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">End Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    value={createForm.endDate}
                    onChange={(e) => setCreateForm({ ...createForm, endDate: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Location / Venue*</label>
                <input
                  type="text"
                  required
                  value={createForm.location}
                  onChange={(e) => setCreateForm({ ...createForm, location: e.target.value })}
                  placeholder="e.g. CODISSIA Trade Fair Complex, Hall B"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Assigned Personnel ({createForm.assignedUserIds.length} selected)
                </label>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 max-h-32 overflow-y-auto flex flex-wrap gap-1.5">
                  {staffList.map(st => {
                    const stId = String(st._id || st.id);
                    const isSelected = createForm.assignedUserIds.includes(stId);
                    return (
                      <button
                        key={stId}
                        type="button"
                        onClick={() => {
                          setCreateForm(prev => ({
                            ...prev,
                            assignedUserIds: isSelected
                              ? prev.assignedUserIds.filter(id => id !== stId)
                              : [...prev.assignedUserIds, stId]
                          }));
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300'
                        }`}
                      >
                        {isSelected ? '✓ ' : ''}{st.name} ({st.role})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Description / Goals / Notes</label>
                <textarea
                  rows="3"
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  placeholder="Event objectives, target samples to distribute, stall requirements..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {creating ? (editingEventId ? 'Updating...' : 'Scheduling...') : (editingEventId ? 'Update Event' : 'Schedule Event')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Complete Event & Upload Photos Modal ─── */}
      {showCompleteModal && selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-lg w-full rounded-2xl shadow-xl overflow-hidden p-6 space-y-4 my-8">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Complete Event &amp; Upload Photos</h3>
                <p className="text-xs text-slate-500 mt-0.5">{selectedEvent.title} · {selectedEvent.location}</p>
              </div>
              <button onClick={() => setShowCompleteModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCompleteSubmit} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Completion Summary / Activity Notes*</label>
                <textarea
                  rows="3"
                  required
                  value={completionNotes}
                  onChange={(e) => setCompletionNotes(e.target.value)}
                  placeholder="Summarize visitor footfall, customer inquiries, product samples distributed, stall outcomes..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Upload Event Photos (Stall, Banner, Crowd)</label>
                <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center bg-slate-50 hover:bg-slate-100 transition-colors">
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleFileChange}
                    id="event-photos-input"
                    className="hidden"
                  />
                  <label htmlFor="event-photos-input" className="cursor-pointer flex flex-col items-center">
                    <Camera className="w-8 h-8 text-rose-500 mb-1" />
                    <span className="font-bold text-slate-700 text-xs">Click to browse or take photos</span>
                    <span className="text-[10px] text-slate-400 mt-0.5">JPEG, PNG, WEBP up to 5MB</span>
                  </label>
                </div>

                {/* Previews */}
                {filePreviews.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {filePreviews.map((src, i) => (
                      <div key={i} className="relative aspect-square rounded-lg overflow-hidden border border-slate-200">
                        <img src={src} alt="Preview" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCompleteModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={completing}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {completing ? 'Uploading & Saving...' : 'Mark Completed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Event Details Modal ─── */}
      {showDetailModal && selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-xl w-full rounded-2xl shadow-xl overflow-hidden p-6 space-y-4 my-8">
            <div className="flex justify-between items-start border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-rose-500 block mb-0.5">Marketing Event Details</span>
                <h3 className="font-black text-slate-900 text-lg">{selectedEvent.title}</h3>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {selectedEvent.eventType}
                  </span>
                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                    selectedEvent.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                  }`}>
                    {selectedEvent.status}
                  </span>
                </div>
              </div>
              <button onClick={() => setShowDetailModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Date &amp; Time</span>
                  <span className="font-bold text-slate-900">
                    {new Date(selectedEvent.startDate).toLocaleDateString('en-IN', {
                      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Location</span>
                  <span className="font-bold text-slate-900">{selectedEvent.location}</span>
                </div>
              </div>

              {selectedEvent.assignedUserIds && selectedEvent.assignedUserIds.length > 0 && (
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Assigned Marketing Team</span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEvent.assignedUserIds.map((u, i) => (
                      <span key={i} className="bg-slate-100 text-slate-800 px-2 py-1 rounded-lg text-xs font-semibold">
                        👤 {u.name || 'Member'} ({u.role})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedEvent.description && (
                <div>
                  <span className="text-[10px] text-slate-400 font-bold block uppercase mb-0.5">Event Description</span>
                  <p className="bg-slate-50 p-2.5 rounded-xl text-slate-600">{selectedEvent.description}</p>
                </div>
              )}

              {selectedEvent.completionNotes && (
                <div>
                  <span className="text-[10px] text-emerald-600 font-bold block uppercase mb-0.5">Completion Notes</span>
                  <p className="bg-emerald-50 border border-emerald-100 p-2.5 rounded-xl text-emerald-800 font-medium">
                    {selectedEvent.completionNotes}
                  </p>
                </div>
              )}

              {/* Photos Gallery preview */}
              {selectedEvent.photos && selectedEvent.photos.length > 0 && (
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">
                      Event Photos ({selectedEvent.photos.length})
                    </span>
                    <button
                      onClick={() => openGalleryModal(selectedEvent)}
                      className="text-xs text-rose-600 font-bold hover:underline cursor-pointer"
                    >
                      View Full Gallery
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {selectedEvent.photos.map((src, idx) => (
                      <button
                        key={idx}
                        onClick={() => openGalleryModal(selectedEvent, idx)}
                        className="aspect-square rounded-xl overflow-hidden border border-slate-200 hover:opacity-90 cursor-pointer"
                      >
                        <img src={src} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2">
                {selectedEvent.isFollowUpEvent && selectedEvent.storeId && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDetailModal(false);
                      if (isAdmin) {
                        navigate('/admin/retail-stores', { state: { storeId: selectedEvent.storeId } });
                      } else {
                        navigate('/sales/follow-ups');
                      }
                    }}
                    className="bg-amber-500 hover:bg-amber-600 text-white font-bold px-3.5 py-2 rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <span>{isAdmin ? 'Open Store 360°' : 'Open Follow-Ups'}</span>
                  </button>
                )}
                {canManageEvents && !selectedEvent.isWorkflowEvent && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedEvent)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Event</span>
                  </button>
                )}
                {canManageEvents && !selectedEvent.isWorkflowEvent && selectedEvent.status !== 'COMPLETED' && (
                  <button
                    onClick={() => {
                      setShowDetailModal(false);
                      openCompleteModal(selectedEvent);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs cursor-pointer"
                  >
                    Mark Completed
                  </button>
                )}
              </div>

              <button
                onClick={() => setShowDetailModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Photo Gallery Lightbox Modal ─── */}
      {showGalleryModal && selectedEvent && selectedEvent.photos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-4 flex items-center justify-between text-white border-b border-slate-800">
              <span className="font-bold text-sm">
                📷 {selectedEvent.title} · Photo {activePhotoIndex + 1} of {selectedEvent.photos.length}
              </span>
              <button onClick={() => setShowGalleryModal(false)} className="text-white hover:text-slate-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 flex items-center justify-center p-4 bg-black/40 overflow-hidden relative">
              <img
                src={selectedEvent.photos[activePhotoIndex]}
                alt="Event Photo"
                className="max-h-[65vh] w-auto max-w-full rounded-lg object-contain"
              />

              {selectedEvent.photos.length > 1 && (
                <>
                  <button
                    onClick={() => setActivePhotoIndex((activePhotoIndex - 1 + selectedEvent.photos.length) % selectedEvent.photos.length)}
                    className="absolute left-4 top-1/2 -translate-y-1/2 p-2 bg-white/20 hover:bg-white/40 text-white rounded-full cursor-pointer"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    onClick={() => setActivePhotoIndex((activePhotoIndex + 1) % selectedEvent.photos.length)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 p-2 bg-white/20 hover:bg-white/40 text-white rounded-full cursor-pointer"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </>
              )}
            </div>

            {/* Thumbnail Strip */}
            {selectedEvent.photos.length > 1 && (
              <div className="p-3 bg-slate-950 flex gap-2 overflow-x-auto justify-center">
                {selectedEvent.photos.map((src, i) => (
                  <button
                    key={i}
                    onClick={() => setActivePhotoIndex(i)}
                    className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                      i === activePhotoIndex ? 'border-rose-500 scale-105' : 'border-transparent opacity-60'
                    }`}
                  >
                    <img src={src} alt="Thumb" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
