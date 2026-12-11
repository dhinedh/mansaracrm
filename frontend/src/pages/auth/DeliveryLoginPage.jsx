// src/pages/auth/DeliveryLoginPage.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import {
  Lock,
  User,
  Loader2,
  ArrowRight,
  Eye,
  EyeOff,
  Truck,
  MapPin
} from 'lucide-react';

export default function DeliveryLoginPage() {
  const navigate = useNavigate();
  const { login, isAuthenticated, user, loading, error, clearError } = useAuthStore();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [gpsReady, setGpsReady] = useState(false);

  useEffect(() => {
    clearError();
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        () => setGpsReady(true),
        () => setGpsReady(false),
        { timeout: 4000 }
      );
    }

    if (isAuthenticated && user) {
      if (user.role === 'DELIVERY_PERSON') {
        navigate('/delivery/dashboard', { replace: true });
      } else if (user.role === 'ADMIN') {
        navigate('/admin/dashboard', { replace: true });
      } else if (user.role === 'SALESPERSON') {
        navigate('/sales/dashboard', { replace: true });
      } else {
        navigate('/dealer/dashboard', { replace: true });
      }
    }
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!userId.trim() || !password) return;

    const res = await login(userId.trim(), password);
    if (res.success) {
      if (res.role === 'DELIVERY_PERSON') {
        navigate('/delivery/dashboard', { replace: true });
      } else if (res.role === 'ADMIN') {
        navigate('/admin/dashboard', { replace: true });
      } else if (res.role === 'SALESPERSON') {
        navigate('/sales/dashboard', { replace: true });
      } else {
        navigate('/dealer/dashboard', { replace: true });
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between px-4 py-6 sm:py-10">
      {/* Header Bar */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between pb-4 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-rose-600 flex items-center justify-center shadow-md shadow-rose-600/20 text-white">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-black tracking-tight text-slate-900">MANSARA FOODS</h1>
            <p className="text-[10px] text-rose-600 font-bold uppercase tracking-wider">Delivery Partner App</p>
          </div>
        </div>
        <div className={`px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1 ${
          gpsReady
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : 'bg-amber-50 border-amber-200 text-amber-700'
        }`}>
          <MapPin className="w-3.5 h-3.5" />
          <span>{gpsReady ? 'GPS Ready' : 'GPS Optional'}</span>
        </div>
      </div>

      {/* Main Card */}
      <div className="max-w-md w-full mx-auto my-auto bg-white border border-slate-200 p-6 sm:p-8 rounded-3xl shadow-xl space-y-5">
        <div className="text-center">
          <img src="/logo.png" alt="Mansara Foods" className="h-12 w-auto mx-auto mb-3 object-contain" />
          <h2 className="text-xl font-black text-slate-900 tracking-tight">Delivery Login</h2>
          <p className="text-xs text-slate-500 mt-1">Sign in using your assigned Employee User ID &amp; Password</p>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-4 py-3 rounded-xl font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
              User ID / Employee ID
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                autoCapitalize="none"
                autoCorrect="off"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="e.g. delivery001 or DEL-001"
                className="w-full pl-10 pr-4 py-3 text-sm bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-3 text-sm bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-rose-600 hover:bg-rose-700 text-white font-black py-3.5 px-4 rounded-xl shadow-lg shadow-rose-600/20 transition-all flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <><span>Sign In to Delivery Portal</span><ArrowRight className="w-4 h-4" /></>}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="text-xs font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            ← Back to Main CRM Login
          </button>
        </div>
      </div>

      <p className="max-w-md w-full mx-auto text-center text-[10px] text-slate-400 font-medium">
        Mansara Foods Logistics • Role-Restricted Employee Portal
      </p>
    </div>
  );
}
