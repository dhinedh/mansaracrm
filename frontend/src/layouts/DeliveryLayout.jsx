// src/layouts/DeliveryLayout.jsx
import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Home,
  Truck,
  CalendarDays,
  RotateCcw,
  Bell,
  LogOut,
  History
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';

export default function DeliveryLayout() {
  const { user, logout, fetchCurrentUser } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetchCurrentUser();
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 30000);
    return () => clearInterval(timer);
  }, []);

  const fetchNotifications = async () => {
    try {
      const res = await axios.get('/notifications');
      const unread = (res.data?.data || []).filter(n => !n.isRead).length;
      setUnreadCount(unread);
    } catch (_) {}
  };

  const handleLogout = () => {
    logout();
    navigate('/delivery/login');
  };

  const navItems = [
    { label: 'Home', path: '/delivery/dashboard', icon: Home },
    { label: 'Dispatches', path: '/delivery/dispatches', icon: Truck },
    { label: 'Calendar', path: '/delivery/calendar', icon: CalendarDays },
    { label: 'Returns', path: '/delivery/returns', icon: RotateCcw },
    { label: 'History', path: '/delivery/history', icon: History }
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Mobile-First Header */}
      <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between sticky top-0 z-30">
        <Link to="/delivery/dashboard" className="flex items-center gap-2.5 min-w-0">
          <img src="/logo.png" alt="Mansara Foods" className="h-8 w-auto object-contain shrink-0" />
          <div className="min-w-0">
            <span className="font-black text-slate-900 text-xs sm:text-sm block truncate">
              {user?.name || 'Delivery Partner'}
            </span>
            <span className="text-[10px] font-bold text-rose-600 block truncate">
              {user?.employeeId || 'DELIVERY'} {user?.username ? `• ${user.username}` : ''}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/delivery/notifications"
            className="relative p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-rose-600"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4.5 h-4.5 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center border border-white">
                {unreadCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-3.5 sm:p-6 pb-24">
        <Outlet />
      </main>

      {/* Mobile Bottom Bar */}
      <nav
        aria-label="Delivery Mobile Navigation"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200 px-1.5 py-1.5 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.path || (item.path !== '/delivery/dashboard' && location.pathname.startsWith(item.path));
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl transition-all ${
                active ? 'text-rose-600 font-bold' : 'text-slate-500 font-medium'
              }`}
            >
              <div className={`p-1 rounded-lg ${active ? 'bg-rose-50 text-rose-600' : ''}`}>
                <Icon className="w-4.5 h-4.5" />
              </div>
              <span className="text-[10px] leading-tight mt-0.5 truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
