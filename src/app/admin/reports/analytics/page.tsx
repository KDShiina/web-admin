"use client";

import { useEffect, useMemo, useState } from "react";
import { db } from "@/config/firebase";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { TrendingUp, BarChart3, RefreshCw } from "lucide-react";

type Incident = {
  id: string;
  status: "pending" | "in_progress" | "resolved";
  createdAt: number;
  updatedAt: number;
};

type Feedback = {
  id: string;
  status: "open" | "closed";
  createdAt: number;
  updatedAt: number;
};

const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function ReportsAnalyticsPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const startTs = useMemo(() => Date.now() - rangeDays * 24 * 60 * 60 * 1000, [rangeDays]);
  const [loading, setLoading] = useState(false);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const iq = query(collection(db, "incidents"), orderBy("createdAt", "desc"));
      const isnap = await getDocs(iq);
      setIncidents(isnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));

      const fq = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
      const fsnap = await getDocs(fq);
      setFeedbacks(fsnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, []);

  const keys = useMemo(() => {
    const arr: string[] = [];
    const now = new Date();
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      arr.push(dayKey(d.getTime()));
    }
    return arr;
  }, [rangeDays]);

  const analytics = useMemo(() => {
    const incByDay: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0]));
    const fbByDay: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0]));
    const inRangeInc = incidents.filter(i => i.createdAt >= startTs);
    const inRangeFb = feedbacks.filter(f => f.createdAt >= startTs);
    inRangeInc.forEach(i => { const k = dayKey(i.createdAt); incByDay[k] = (incByDay[k] || 0) + 1; });
    inRangeFb.forEach(f => { const k = dayKey(f.createdAt); fbByDay[k] = (fbByDay[k] || 0) + 1; });

    const incResolved = inRangeInc.filter(i => i.status === 'resolved');
    const resolutionRate = inRangeInc.length ? Math.round((incResolved.length / inRangeInc.length) * 100) : 0;
    const avgResolutionHours = (() => {
      const times = incidents.filter(i => i.status === 'resolved' && i.createdAt >= startTs).map(i => (i.updatedAt - i.createdAt) / 3600000);
      if (!times.length) return 0;
      return Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    })();
    const incMax = Math.max(1, ...Object.values(incByDay));
    const fbMax = Math.max(1, ...Object.values(fbByDay));
    return { incByDay, fbByDay, resolutionRate, avgResolutionHours, incMax, fbMax };
  }, [incidents, feedbacks, startTs, keys]);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Báo cáo & Thống kê</h1>
        <button onClick={fetchAll} className="inline-flex items-center gap-2 px-3 py-2 border rounded-lg text-sm bg-white hover:bg-gray-50"><RefreshCw size={16}/> Tải lại</button>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-600">Khoảng thời gian:</span>
        {[7,30,90].map(d => (
          <button key={d} onClick={() => setRangeDays(d as any)} className={`px-3 py-1 rounded-full border text-xs ${rangeDays===d?"bg-gray-900 text-white":"bg-white text-gray-700"}`}>{d} ngày</button>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border p-3">
          <div className="text-xs text-gray-500">Tổng sự cố</div>
          <div className="text-2xl font-bold">{incidents.filter(i => i.createdAt >= startTs).length}</div>
        </div>
        <div className="bg-white rounded-xl border p-3">
          <div className="text-xs text-gray-500">Tỉ lệ xử lý</div>
          <div className="text-2xl font-bold text-emerald-600">{analytics.resolutionRate}%</div>
        </div>
        <div className="bg-white rounded-xl border p-3">
          <div className="text-xs text-gray-500">TB xử lý</div>
          <div className="text-2xl font-bold text-blue-600">{analytics.avgResolutionHours}h</div>
        </div>
        <div className="bg-white rounded-xl border p-3">
          <div className="text-xs text-gray-500">Góp ý (mới)</div>
          <div className="text-2xl font-bold text-indigo-600">{feedbacks.filter(f => f.createdAt >= startTs).length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><BarChart3 size={16}/> Sự cố theo ngày</div>
          <div className="mt-3 space-y-1 max-h-64 overflow-y-auto pr-1">
            {keys.map(k => {
              const v = analytics.incByDay[k] || 0;
              const w = Math.max(4, Math.round((v / analytics.incMax) * 100));
              return (
                <div key={k} className="flex items-center gap-2">
                  <div className="w-24 text-xs text-gray-500">{k}</div>
                  <div className="flex-1 bg-gray-100 rounded"><div className="bg-indigo-500 h-3 rounded" style={{ width: `${w}%` }} /></div>
                  <div className="w-6 text-xs text-gray-600 text-right">{v}</div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><TrendingUp size={16}/> Góp ý theo ngày</div>
          <div className="mt-3 space-y-1 max-h-64 overflow-y-auto pr-1">
            {keys.map(k => {
              const v = analytics.fbByDay[k] || 0;
              const w = Math.max(4, Math.round((v / analytics.fbMax) * 100));
              return (
                <div key={k} className="flex items-center gap-2">
                  <div className="w-24 text-xs text-gray-500">{k}</div>
                  <div className="flex-1 bg-gray-100 rounded"><div className="bg-emerald-500 h-3 rounded" style={{ width: `${w}%` }} /></div>
                  <div className="w-6 text-xs text-gray-600 text-right">{v}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {loading ? <div className="text-sm text-gray-500">Đang tải dữ liệu...</div> : null}
    </div>
  );
}

