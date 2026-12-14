// src/pages/delivery/DeliveryReturnsPage.jsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { RotateCcw, ArrowRight } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

export default function DeliveryReturnsPage() {
  const { user } = useAuthStore();
  const dispatchBasePath = user?.role === 'SALESPERSON' ? '/sales/dispatches' : '/delivery/dispatches';
  const [returnsList, setReturnsList] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      axios.get('/returns', { params: { type: 'DELIVERY_RETURN' } }).catch(() => ({ data: { data: [] } })),
      axios.get('/dispatches').catch(() => ({ data: { data: [] } }))
    ]).then(([rRes, dRes]) => {
      setReturnsList(rRes.data?.data || []);
      setDispatches(dRes.data?.data || []);
    }).finally(() => setLoading(false));
  }, []);

  const returnableDispatches = dispatches.filter(d => ['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED'].includes(d.status));

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
          <RotateCcw className="w-4 h-4 text-amber-600" />
          <span>My Stock Returns</span>
        </h2>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Open a dispatch below to log returned cartons manually, or inspect verification statuses.
        </p>
      </div>

      {returnableDispatches.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <h3 className="text-[10px] font-black uppercase text-slate-400">Open Dispatch to Submit Return</h3>
          {returnableDispatches.map(d => (
            <Link key={d._id || d.id} to={`${dispatchBasePath}/${d._id || d.id}`} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300">
              <div>
                <span className="font-mono font-bold text-rose-600">{d.dispatchNo}</span>
                <p className="font-bold text-slate-800">{d.shopName || d.customerName}</p>
              </div>
              <span className="text-rose-600 font-bold inline-flex items-center gap-1">Return <ArrowRight className="w-3.5 h-3.5" /></span>
            </Link>
          ))}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
        <h3 className="text-[10px] font-black uppercase text-slate-400">Submitted Return Logs</h3>
        {loading ? (
          <p className="py-6 text-center text-slate-400">Loading returns...</p>
        ) : returnsList.length === 0 ? (
          <p className="py-6 text-center text-slate-400 italic">No stock returns submitted yet.</p>
        ) : (
          returnsList.map(r => (
            <div key={r.id || r._id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <span className="font-mono font-black text-slate-800">{r.returnNo}</span>
                <p className="text-[11px] text-slate-600">{(r.items || []).map(i => `${i.productName || 'Item'} x ${i.quantity} (${i.condition || 'SALEABLE'})`).join(', ')}</p>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-200">
                {r.verificationStatus || r.status}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
