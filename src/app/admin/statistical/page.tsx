"use client";

import { useEffect, useMemo, useState } from "react";
import { db } from "@/config/firebase";
import { collection, getDocs, orderBy, query, onSnapshot } from "firebase/firestore";
import { RefreshCw, Users, Home, PieChart, FileText, ClipboardList, Car } from "lucide-react";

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

const BRAND_TONES = {
  base: "#f0fff8",   // nền nhạt
  tint: "#d1f1e0",   // mint sáng
  gentle: "#a0d9ba", // mint trung bình
  vivid: "#5aa67d",  // xanh đậm vừa
  deep: "#1f6f49",   // xanh đậm
};

export default function StatisticalPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [households, setHouseholds] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [parking, setParking] = useState<any[]>([]);
  // Date range (calendar inputs)
  const [from, setFrom] = useState<string>(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0,10));
  const [to, setTo] = useState<string>(new Date().toISOString().slice(0,10));
  const startTs = useMemo(() => {
    const d = new Date(from);
    if (isNaN(d.getTime())) return Date.now() - 30 * 24 * 60 * 60 * 1000;
    d.setHours(0,0,0,0);
    return d.getTime();
  }, [from]);
  const endTs = useMemo(() => {
    const d = new Date(to);
    if (isNaN(d.getTime())) return Date.now();
    d.setHours(23,59,59,999);
    return d.getTime();
  }, [to]);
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

      // Users & Households for overview KPIs
      const usnap = await getDocs(collection(db, "users"));
      setUsers(usnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      const hsnap = await getDocs(collection(db, "households"));
      setHouseholds(hsnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      // Invoices, Tasks, Parking Cards overview
      const invsnap = await getDocs(collection(db, "invoices"));
      setInvoices(invsnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      const tssnap = await getDocs(collection(db, "tasks"));
      setTasks(tssnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      const pcsnap = await getDocs(collection(db, "parkingCards"));
      setParking(pcsnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
    const iq = query(collection(db, "incidents"), orderBy("createdAt", "desc"));
    const unsubInc = onSnapshot(iq, (snap) => {
      setIncidents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    const fq = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
    const unsubFb = onSnapshot(fq, (snap) => {
      setFeedbacks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    const unsubUsers = onSnapshot(collection(db, "users"), (snap) => {
      setUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    const unsubHs = onSnapshot(collection(db, "households"), (snap) => {
      setHouseholds(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    const unsubInv = onSnapshot(collection(db, "invoices"), (snap) => {
      setInvoices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    const unsubTs = onSnapshot(collection(db, "tasks"), (snap) => {
      setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    const unsubPc = onSnapshot(collection(db, "parkingCards"), (snap) => {
      setParking(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    });
    return () => {
      unsubInc();
      unsubFb();
      unsubUsers();
      unsubHs();
      unsubInv();
      unsubTs();
      unsubPc();
    };
  }, []);

  const keys = useMemo(() => {
    // Build list of calendar days between from..to (inclusive)
    const arr: string[] = [];
    const s = new Date(from);
    const e = new Date(to);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return arr;
    s.setHours(0,0,0,0); e.setHours(0,0,0,0);
    for (let d = new Date(s); d.getTime() <= e.getTime(); d.setDate(d.getDate()+1)) {
      arr.push(dayKey(d.getTime()));
    }
    return arr;
  }, [from, to]);

  const analytics = useMemo(() => {
    const incByDay: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0]));
    const fbByDay: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0]));
    const inRangeInc = incidents.filter(i => i.createdAt >= startTs && i.createdAt <= endTs);
    const inRangeFb = feedbacks.filter(f => f.createdAt >= startTs && f.createdAt <= endTs);
    inRangeInc.forEach(i => { const k = dayKey(i.createdAt); incByDay[k] = (incByDay[k] || 0) + 1; });
    inRangeFb.forEach(f => { const k = dayKey(f.createdAt); fbByDay[k] = (fbByDay[k] || 0) + 1; });

    const incResolved = inRangeInc.filter(i => i.status === 'resolved');
    const resolutionRate = inRangeInc.length ? Math.round((incResolved.length / inRangeInc.length) * 100) : 0;
    const avgResolutionHours = (() => {
      const times = incidents.filter(i => i.status === 'resolved' && i.createdAt >= startTs && i.createdAt <= endTs).map(i => (i.updatedAt - i.createdAt) / 3600000);
      if (!times.length) return 0;
      return Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    })();
    const incMax = Math.max(1, ...Object.values(incByDay));
    const fbMax = Math.max(1, ...Object.values(fbByDay));
    return { incByDay, fbByDay, resolutionRate, avgResolutionHours, incMax, fbMax };
  }, [incidents, feedbacks, startTs, keys]);

  // Extra distributions (invoices, tasks, parking)
  const invDist = useMemo(() => {
    const draft = invoices.filter((i:any) => i.status === 'DRAFT').length;
    const sent = invoices.filter((i:any) => i.status === 'SENT').length;
    const partial = invoices.filter((i:any) => i.status === 'PARTIAL').length;
    const paid = invoices.filter((i:any) => i.status === 'PAID').length;
    const total = Math.max(1, draft + sent + partial + paid);
    return { draft, sent, partial, paid, total };
  }, [invoices]);

  const taskDist = useMemo(() => {
    const todo = tasks.filter((t:any) => t.status === 'todo').length;
    const doing = tasks.filter((t:any) => t.status === 'doing').length;
    const done = tasks.filter((t:any) => t.status === 'done').length;
    const blocked = tasks.filter((t:any) => t.status === 'blocked').length;
    const total = Math.max(1, todo + doing + done + blocked);
    return { todo, doing, done, blocked, total };
  }, [tasks]);

  const parkingDist = useMemo(() => {
    const active = parking.filter((p:any) => (p.status || 'active') === 'active').length;
    const inactive = parking.filter((p:any) => (p.status || 'active') !== 'active').length;
    const total = Math.max(1, active + inactive);
    return { active, inactive, total };
  }, [parking]);

  // Derived counts
  const residentsCount = useMemo(() =>
    users.filter(u => u?.role === 3 || u?.role === "resident" || u?.role === "head").length
  , [users]);
  const staffCount = useMemo(() =>
    users.filter(u => u?.role === 2 || u?.role === "staff").length
  , [users]);
  const householdsCount = households.length;

  // Status distributions for donut charts
  const incDist = useMemo(() => {
    const pending = incidents.filter(i => i.status === 'pending').length;
    const in_progress = incidents.filter(i => i.status === 'in_progress').length;
    const resolved = incidents.filter(i => i.status === 'resolved').length;
    const total = Math.max(1, pending + in_progress + resolved);
    return { pending, in_progress, resolved, total };
  }, [incidents]);
  const fbDist = useMemo(() => {
    const open = feedbacks.filter(f => f.status === 'open').length;
    const closed = feedbacks.filter(f => f.status === 'closed').length;
    const total = Math.max(1, open + closed);
    return { open, closed, total };
  }, [feedbacks]);

  const Donut = ({ segments, colors, size = 140, label }: { segments: number[]; colors: string[]; size?: number; label?: string }) => {
    const total = Math.max(1, segments.reduce((a,b)=>a+b,0));
    let start = 0;
    const stops = segments.map((v,i) => {
      const end = start + (v/total)*360;
      const css = `${colors[i]} ${start}deg ${end}deg`;
      start = end;
      return css;
    }).join(', ');
    const style: any = { backgroundImage: `conic-gradient(${stops})`, width: size, height: size };
    return (
      <div className="relative" style={{ width: size, height: size }}>
        <div className="rounded-full" style={style} />
        <div className="absolute inset-3 rounded-full bg-white flex items-center justify-center">
          <div className="text-center">
            <div className="text-lg font-bold">{segments.reduce((a,b)=>a+b,0)}</div>
            {label ? <div className="text-xs text-gray-500 mt-0.5">{label}</div> : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Báo cáo & Thống kê</h1>
        <button onClick={fetchAll} className="inline-flex items-center gap-2 px-3 py-2 border rounded-lg text-sm bg-white hover:bg-gray-50"><RefreshCw size={16}/> Tải lại</button>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-sm text-gray-600">Khoảng thời gian:</span>
        <label className="text-sm text-gray-600">Từ
          <input type="date" value={from} onChange={(e)=> setFrom(e.target.value)} className="ml-2 border rounded px-2 py-1 text-sm" />
        </label>
        <label className="text-sm text-gray-600">Đến
          <input type="date" value={to} onChange={(e)=> setTo(e.target.value)} className="ml-2 border rounded px-2 py-1 text-sm" />
        </label>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border p-3">
          <div className="text-xs text-gray-500">Tổng sự cố</div>
          <div className="text-2xl font-bold">{incidents.filter(i => i.createdAt >= startTs && i.createdAt <= endTs).length}</div>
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
          <div className="text-2xl font-bold text-indigo-600">{feedbacks.filter(f => f.createdAt >= startTs && f.createdAt <= endTs).length}</div>
        </div>
        <div className="bg-white rounded-xl border p-3">
          <div className="flex items-center gap-2 text-xs text-gray-500"><Users size={14}/> Cư dân</div>
          <div className="text-2xl font-bold">{residentsCount}</div>
        </div>
        <div className="bg-white rounded-xl border p-3">
          <div className="flex items-center gap-2 text-xs text-gray-500"><Home size={14}/> Hộ gia đình</div>
          <div className="text-2xl font-bold">{householdsCount}</div>
        </div>
      </div>

      {/* Đã lược bỏ biểu đồ theo ngày theo yêu cầu */}

      {/* Donut distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><PieChart size={16}/> Phân bố trạng thái sự cố</div>
          <div className="mt-3 flex items-center gap-6">
            <Donut
              segments={[incDist.pending, incDist.in_progress, incDist.resolved]}
              colors={[BRAND_TONES.base, BRAND_TONES.gentle, BRAND_TONES.vivid]}
              label="Tổng"
            />
            <div className="text-sm text-gray-700 space-y-1">
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.base }}></span>Chờ xử lý: <b>{incDist.pending}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.gentle }}></span>Đang xử lý: <b>{incDist.in_progress}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.vivid }}></span>Đã xử lý: <b>{incDist.resolved}</b></div>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><PieChart size={16}/> Phân bố trạng thái góp ý</div>
          <div className="mt-3 flex items-center gap-6">
            <Donut
              segments={[fbDist.open, fbDist.closed]}
              colors={[BRAND_TONES.gentle, BRAND_TONES.deep]}
              label="Tổng"
            />
            <div className="text-sm text-gray-700 space-y-1">
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.gentle }}></span>Đang mở: <b>{fbDist.open}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.deep }}></span>Đã đóng: <b>{fbDist.closed}</b></div>
            </div>
          </div>
        </div>
      </div>

      {/* Donut distributions for Hoá đơn / Nhiệm vụ / Thẻ xe */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><FileText size={16}/> Hóa đơn theo trạng thái</div>
          <div className="mt-3 flex items-center gap-6">
            <Donut
              segments={[invDist.draft, invDist.sent, invDist.partial, invDist.paid]}
              colors={[BRAND_TONES.tint, BRAND_TONES.gentle, BRAND_TONES.vivid, BRAND_TONES.deep]}
              label="Tổng"
            />
            <div className="text-sm text-gray-700 space-y-1">
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.tint }}></span> Nháp: <b>{invDist.draft}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.gentle }}></span> Đã gửi: <b>{invDist.sent}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.vivid }}></span> Một phần: <b>{invDist.partial}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.deep }}></span> Đã thanh toán: <b>{invDist.paid}</b></div>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><ClipboardList size={16}/> Nhiệm vụ theo trạng thái</div>
          <div className="mt-3 flex items-center gap-6">
            <Donut
              segments={[taskDist.todo, taskDist.doing, taskDist.done, taskDist.blocked]}
              colors={[BRAND_TONES.base, BRAND_TONES.tint, BRAND_TONES.vivid, BRAND_TONES.deep]}
              label="Tổng"
            />
            <div className="text-sm text-gray-700 space-y-1">
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.base }}></span> Chưa làm: <b>{taskDist.todo}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.tint }}></span> Đang làm: <b>{taskDist.doing}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.vivid }}></span> Hoàn thành: <b>{taskDist.done}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.deep }}></span> Tắc nghẽn: <b>{taskDist.blocked}</b></div>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border p-4">
          <div className="flex items-center gap-2 text-gray-800 font-semibold"><Car size={16}/> Thẻ gửi xe</div>
          <div className="mt-3 flex items-center gap-6">
            <Donut
              segments={[parkingDist.active, parkingDist.inactive]}
              colors={[BRAND_TONES.vivid, BRAND_TONES.tint]}
              label="Tổng"
            />
            <div className="text-sm text-gray-700 space-y-1">
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.vivid }}></span> Hoạt động: <b>{parkingDist.active}</b></div>
              <div><span className="inline-block w-3 h-3 rounded-sm mr-2" style={{ background: BRAND_TONES.tint }}></span> Không hoạt động: <b>{parkingDist.inactive}</b></div>
            </div>
          </div>
        </div>
      </div>

      {loading ? <div className="text-sm text-gray-500">Đang tải dữ liệu...</div> : null}
    </div>
  );
}




