// src/pages/delivery/DeliveryHistoryPage.jsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { History, ArrowRight } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

export default function DeliveryHistoryPage() {
  const { user } = useAuthStore();
  const basePath = user?.role === 'SALESPERSON' ? '/sales' : '/delivery';
  const [dispatches, setDispatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get('/dispatches')
      .then(res => setDispatches((res.data?.data || []).filter(d => ['DELIVERED', 'RETURN_SUBMITTED', 'RECONCILED'].includes(d.status))))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
          <History className="w-4 h-4 text-rose-600" />
          <span>Completed Delivery History</span>
        </h2>
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
        {loading ? (
          <p className="py-6 text-center text-slate-400">Loading history...</p>
        ) : dispatches.length === 0 ? (
          <p className="py-6 text-center text-slate-400 italic">No completed deliveries yet.</p>
        ) : (
          dispatches.map(d => (
            <Link key={d._id || d.id} to={`${basePath}/dispatches/${d._id || d.id}`} className="block p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300">
              <div className="flex items-center justify-between">
                <span className="font-mono font-black text-rose-600">{d.dispatchNo}</span>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">{d.status}</span>
              </div>
              <p className="font-bold text-slate-900 mt-1">{d.shopName || d.customerName}</p>
              <div className="flex justify-between items-center text-[11px] text-slate-500 mt-1">
                <span>Delivered: {d.deliveredAt ? new Date(d.deliveredAt).toLocaleString('en-IN') : '-'}</span>
                <span className="text-rose-600 font-bold inline-flex items-center gap-1">View <ArrowRight className="w-3 h-3" /></span>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
