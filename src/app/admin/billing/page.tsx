"use client";

import React, { useEffect, useMemo, useState } from "react";
import { initializeApp, getApps } from "firebase/app";
import {
  getFirestore, collection, query, where, orderBy, limit as fsLimit,
  getDocs, addDoc, doc, getDoc, setDoc, deleteDoc, documentId
} from "firebase/firestore";
import { getAuth, onAuthStateChanged, User } from "firebase/auth";

/** =========================
 *  Firebase config
 *  ========================= */
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY!,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET!,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID!,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID!,
};
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

/** =========================
 *  Types
 *  ========================= */
type InvoiceStatus = "DRAFT" | "SENT" | "PARTIAL" | "PAID" | "OVERDUE" | "CANCELED";
type InvoiceItem = {
  type: "MANAGEMENT_FEE" | "PARKING" | "UTILITY" | "TRASH" | "AMENITY" | "OTHER";
  sku?: string; unit?: string; description: string; quantity: number; unitPrice: number; amount?: number;
};
type PaymentMethod = "VNPay" | "MoMo" | "Cash" | "BankTransfer";
type Payment = { id: string; date: string; method: PaymentMethod; amount: number; note?: string; by?: string; ref?: string };
type Invoice = {
  id?: string; residentUid: string; householdId: string; apartment: string; month: string; dueDate: string; items: InvoiceItem[];
  discount?: number; lateFee?: number; subtotal: number; total: number; currency: "VND"; status: InvoiceStatus; issuedAt?: string;
  paidAt?: string; paymentMethod?: PaymentMethod; paymentRef?: string; notes?: string; payments?: Payment[]; createdBy: string; createdAt: string; updatedAt: string;
  utilitiesPending?: boolean;
};
type Household = { id: string; apartment: string; headId: string; block?: string; floor?: string; area?: number; status?: string; ownerName?: string; ownerEmail?: string; ownerPhone?: string };
type InvoiceRow = Pick<Invoice, "apartment" | "month" | "total" | "dueDate" | "status"> & { id: string };

/** ====== Billing settings (flat rate) ====== */
type BillingSettings = {
  effectiveFrom: string;     // "YYYY-MM"
  // Quản lý & rác (cố định theo căn)
  mgmtRate: number;          // VND/m²
  trashFee: number;          // VND/tháng theo căn
  // Rác theo người (mặc định, có thể áp dụng nếu chọn)
  // trashPerPerson deprecated (luôn theo căn)
  // Gửi xe (đơn giá cố định)
  parking?: { car?: number; moto?: number; bike?: number };
  // An ninh / vệ sinh (mặc định)
  security?: { mode?: 'apartment'|'area'; rate?: number };
  // Bảo trì / bảo dưỡng (mặc định)
  maintenance?: { mode?: 'monthly'|'once'; amount?: number };
  // Tiện ích chung (mặc định)
  amenity?: { amount?: number };
  // Giữ tương thích cũ (không còn dùng)
  electric?: { flatRate?: number };
  water?: { flatRate?: number };
};

/** =========================
 *  Utils
 *  ========================= */
const fmtVND = (n: number) => { try { return n.toLocaleString("vi-VN"); } catch { return String(n); } };
const fmtDate = (d: string) => { const dt = new Date(d); return isNaN(dt.getTime()) ? d : dt.toLocaleDateString("vi-VN"); };
const newId = () => Math.random().toString(36).slice(2, 10);
const sumPayments = (pays?: Payment[]) => (pays || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
const toYYYYMM = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;

// recalc: nếu item đã có amount thì dùng amount; nếu không thì quantity*unitPrice
function recalc(items: InvoiceItem[], discount = 0, lateFee = 0) {
  const mapped = (items || []).map((it) => {
    const computed = typeof it.amount === "number"
      ? Math.max(0, Math.round(it.amount))
      : Math.max(0, Math.round((Number(it.quantity)||0) * (Number(it.unitPrice)||0)));
    return { ...it, amount: computed };
  });
  const subtotal = mapped.reduce((s, it) => s + (it.amount || 0), 0);
  const total = Math.max(0, Math.round(subtotal - (Number(discount) || 0) + (Number(lateFee) || 0)));
  return { mapped, subtotal, total };
}

// Gộp dòng trùng (type + sku + description)
function mergeItems(base: InvoiceItem[], added: InvoiceItem[]) {
  const key = (it: InvoiceItem) =>
    [it.type, (it.sku||"").toUpperCase(), (it.description||"").trim()].join("|");
  const map = new Map<string, InvoiceItem>();
  for (const it of [...base, ...added]) {
    const k = key(it);
    const prev = map.get(k);
    if (!prev) { map.set(k, { ...it }); continue; }
    const quantity = (Number(prev.quantity)||0) + (Number(it.quantity)||0);
    const unitPrice = Number(it.unitPrice)||Number(prev.unitPrice)||0;
    const amount = (typeof prev.amount === "number" || typeof it.amount === "number")
      ? (Number(prev.amount)||0) + (Number(it.amount)||0)
      : undefined;
    map.set(k, { ...prev, ...it, quantity, unitPrice, amount });
  }
  return Array.from(map.values());
}

/** =========================
 *  Data helpers
 *  ========================= */
async function getUserByUid(uid: string) {
  try {
    const s = await getDoc(doc(db, "users", uid));
    if (s.exists()) {
      const u = s.data() as any;
      return { uid, name: u.name || u.displayName || u.fullName || "", email: u.email || "", phone: u.phone || u.phoneNumber || "" };
    }
    return null;
  } catch { return null; }
}

async function batchOwnerLookup(headIds: string[], households?: { id: string; headId: string }[]) {
  const result = new Map<string, { name: string; email: string; phone: string }>();
  const uniq = Array.from(new Set(headIds.filter(Boolean)));
  for (let i = 0; i < uniq.length; i += 10) {
    const chunk = uniq.slice(i, i + 10);
    try {
      const qRef = query(collection(db, "users"), where(documentId(), "in", chunk));
      const snap = await getDocs(qRef);
      snap.forEach((d) => {
        const u = d.data() as any;
        result.set(d.id, { name: u.name || u.displayName || u.fullName || "", email: u.email || "", phone: u.phone || u.phoneNumber || "" });
      });
    } catch {}
  }
  const missing = uniq.filter((id) => !result.has(id));
  for (const id of missing) {
    try {
      const s = await getDoc(doc(db, "users", id));
      if (s.exists()) {
        const u = s.data() as any;
        result.set(id, { name: u.name || u.displayName || u.fullName || "", email: u.email || "", phone: u.phone || u.phoneNumber || "" });
      }
    } catch {}
  }
  if (households?.length) {
    for (const h of households) {
      if (h.headId && result.has(h.headId)) continue;
      try {
        const qRef = query(collection(db, "users"), where("householdId", "==", h.id), where("role", "==", "head"), fsLimit(1));
        const s = await getDocs(qRef);
        if (!s.empty) {
          const d = s.docs[0];
          const u = d.data() as any;
          result.set(h.headId || d.id, { name: u.name || u.displayName || u.fullName || "", email: u.email || "", phone: u.phone || u.phoneNumber || "" });
        }
      } catch {}
    }
  }
  return result;
}

/** ====== Billing settings helpers ====== */
async function getActiveBillingSettings(monthYYYYMM: string): Promise<BillingSettings | null> {
  try {
    const snap = await getDocs(
      query(collection(db, "billingSettings"), orderBy("effectiveFrom", "desc"), fsLimit(20))
    );
    const target = snap.docs
      .map(d => d.data() as BillingSettings)
      .find(s => s.effectiveFrom <= monthYYYYMM);
    return target || null;
  } catch {
    return null;
  }
}

/** =========================
 *  UI: SlideOver
 *  ========================= */
function SlideOver({
  open, onClose, title, children, footer
}: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; }) {
  return (
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`}>
      <div className={`absolute inset-0 transition ${open ? 'bg-black/40' : 'bg-transparent'} `} onClick={onClose} />
      <div className={`absolute inset-y-0 right-0 w-full sm:w-[720px] max-w-[90vw] bg-white border-l shadow-xl transform transition-transform ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="h-full flex flex-col">
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <h3 className="font-semibold truncate">{title}</h3>
            <button onClick={onClose} className="px-2 py-1 text-gray-500 hover:text-gray-700 rounded-lg">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{children}</div>
          {footer && <div className="px-4 py-3 border-t bg-gray-50">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/** =========================
 *  UI atoms
 *  ========================= */
function StatusBadge({ status }: { status: InvoiceStatus }) {
  const map: Record<InvoiceStatus, string> = {
    DRAFT: "bg-gray-100 text-gray-700",
    SENT: "bg-blue-100 text-blue-700",
    PARTIAL: "bg-amber-100 text-amber-700",
    PAID: "bg-green-100 text-green-700",
    OVERDUE: "bg-red-100 text-red-700",
    CANCELED: "bg-zinc-100 text-zinc-600"
  };
  return <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${map[status]}`}>{status}</span>;
}

/** =========================
 *  Config panel (fixed fees)
 *  ========================= */
function ConfigPanel({
  month,
  cfg,
  onChangeCfg,
  values,
}: {
  month: string;
  cfg: BillingSettings;
  onChangeCfg: (next: BillingSettings) => void;
  values: {
    parkingCarRate: number; setParkingCarRate: (v: number)=>void;
    parkingMotoRate: number; setParkingMotoRate: (v: number)=>void;
    parkingBikeRate: number; setParkingBikeRate: (v: number)=>void;
    securityMode: 'apartment'|'area'; setSecurityMode: (v: 'apartment'|'area')=>void;
    securityRate: number; setSecurityRate: (v: number)=>void;
    maintenanceMode: 'monthly'|'once'; setMaintenanceMode: (v: 'monthly'|'once')=>void;
    maintenanceAmount: number; setMaintenanceAmount: (v: number)=>void;
    amenityAmount: number; setAmenityAmount: (v: number)=>void;
  };
}) {
  const [open, setOpen] = React.useState(false);
  const [eff, setEff] = React.useState<string>(month || new Date().toISOString().slice(0,7));
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    try {
      setSaving(true);
      const now = new Date().toISOString();
      const payload: BillingSettings = {
        effectiveFrom: eff,
        mgmtRate: Number(cfg.mgmtRate)||0,
        trashFee: Number(cfg.trashFee)||0,
        parking: { car: Number(values.parkingCarRate)||0, moto: Number(values.parkingMotoRate)||0, bike: Number(values.parkingBikeRate)||0 },
        security: { mode: values.securityMode, rate: Number(values.securityRate)||0 },
        maintenance: { mode: values.maintenanceMode, amount: Number(values.maintenanceAmount)||0 },
        amenity: { amount: Number(values.amenityAmount)||0 },
      };
      await setDoc(doc(db, 'billingSettings', eff), { ...payload, updatedAt: now, createdAt: now });
      onChangeCfg(payload);
      alert('Đã lưu cấu hình phí cố định');
    } catch (e: any) {
      alert(e?.message || 'Lưu cấu hình thất bại');
    } finally { setSaving(false); }
  };

  return (
    <div className="rounded-xl border bg-white p-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold">Cấu hình phí cố định</h4>
        <button type="button" onClick={()=>setOpen(o=>!o)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-sm">
          {open ? 'Ẩn' : 'Mở'}
        </button>
      </div>
      {open && (
        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">Hiệu lực từ (YYYY-MM)</div>
            <input value={eff} onChange={(e)=>setEff(e.target.value)} className="w-full border rounded-lg px-2 py-2" placeholder="2025-11" />
          </div>
          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">Phí quản lý (VND/m²)</div>
            <input type="number" value={cfg.mgmtRate} onChange={(e)=>onChangeCfg({ ...cfg, mgmtRate: Number(e.target.value)||0 })} className="w-full border rounded-lg px-2 py-2" />
          </div>
          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">Phí rác theo căn (VND/tháng)</div>
            <input type="number" value={cfg.trashFee} onChange={(e)=>onChangeCfg({ ...cfg, trashFee: Number(e.target.value)||0 })} className="w-full border rounded-lg px-2 py-2" />
          </div>

          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">An ninh/Vệ sinh — Cách tính</div>
            <select value={values.securityMode} onChange={(e)=>values.setSecurityMode(e.target.value as any)} className="w-full border rounded-lg px-2 py-2">
              <option value="apartment">Theo căn</option>
              <option value="area">Theo m²</option>
            </select>
          </div>
          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">An ninh/Vệ sinh — Đơn giá</div>
            <input type="number" value={values.securityRate} onChange={(e)=>values.setSecurityRate(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" />
          </div>

          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">Bảo trì/Bảo dưỡng — Hình thức</div>
            <select value={values.maintenanceMode} onChange={(e)=>values.setMaintenanceMode(e.target.value as any)} className="w-full border rounded-lg px-2 py-2">
              <option value="monthly">Thu hàng tháng</option>
              <option value="once">Thu một lần</option>
            </select>
          </div>
          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">Bảo trì/Bảo dưỡng — Số tiền</div>
            <input type="number" value={values.maintenanceAmount} onChange={(e)=>values.setMaintenanceAmount(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" />
          </div>

          <div className="bg-gray-50 p-3 rounded-lg border">
            <div className="text-gray-700 mb-1">Tiện ích — Số tiền (VND)</div>
            <input type="number" value={values.amenityAmount} onChange={(e)=>values.setAmenityAmount(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" />
          </div>

          <div className="bg-gray-50 p-3 rounded-lg border md:col-span-3">
            <div className="text-gray-700 mb-2">Gửi xe — Đơn giá (VND/xe)</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input type="number" value={values.parkingCarRate} onChange={(e)=>values.setParkingCarRate(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" placeholder="Ô tô" />
              <input type="number" value={values.parkingMotoRate} onChange={(e)=>values.setParkingMotoRate(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" placeholder="Xe máy" />
              <input type="number" value={values.parkingBikeRate} onChange={(e)=>values.setParkingBikeRate(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" placeholder="Xe đạp/xe điện" />
            </div>
          </div>

          <div className="md:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={save} disabled={saving} className={`px-3 py-2 rounded-lg text-sm ${saving? 'bg-gray-300 text-gray-600' : 'bg-indigo-600 text-white'}`}>
              {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function OwnerInfoCard({ household, onResolvedUid }: { household: Household; onResolvedUid?: (uid: string) => void }) {
  const [loading, setLoading] = useState(false);
  const [owner, setOwner] = useState<{ uid: string; name: string; email: string; phone: string }>({
    uid: household.headId || "", name: household.ownerName || "", email: household.ownerEmail || "", phone: household.ownerPhone || ""
  });
  useEffect(() => {
    let mounted = true; (async () => {
      setLoading(true);
      let info = { uid: household.headId || "", name: household.ownerName || "", email: household.ownerEmail || "", phone: household.ownerPhone || "" };
      if (household.headId) {
        const u = await getUserByUid(household.headId);
        if (u) info = { uid: u.uid, name: u.name, email: u.email, phone: u.phone };
      } else if (!household.headId && household.id) {
        const qRef = query(collection(db, "users"), where("householdId", "==", household.id), where("role", "==", "head"), fsLimit(1));
        const s = await getDocs(qRef);
        if (!s.empty) {
          const d = s.docs[0];
          const u = d.data() as any;
          info = { uid: d.id, name: u.name || u.displayName || u.fullName || "", email: u.email || "", phone: u.phone || u.phoneNumber || "" };
        }
      }
      if (!mounted) return;
      setOwner(info);
      onResolvedUid?.(info.uid);
      setLoading(false);
    })(); return () => { mounted = false; };
  }, [household.headId, household.id]);
  return (
    <div className="rounded-xl border bg-white shadow-sm p-4 mb-4">
      <div className="flex items-center justify-between">
        <div><div className="text-sm text-gray-500">Căn hộ</div><div className="text-base font-semibold">{household.apartment}</div></div>
        <div className="hidden sm:block w-px h-10 bg-gray-200" />
        <div><div className="text-sm text-gray-500">Chủ hộ</div><div className="text-base font-semibold">{loading ? "Đang tải…" : (owner.name || "—")}</div></div>
        <div className="hidden sm:block w-px h-10 bg-gray-200" />
        <div><div className="text-sm text-gray-500">Cư dân UID</div><div className="text-base font-medium">{owner.uid || "—"}</div></div>
      </div>
      {(owner.email || owner.phone) && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="flex items-center gap-2"><span className="text-gray-500 w-16">Email</span><span className="font-medium">{owner.email}</span></div>
          <div className="flex items-center gap-2"><span className="text-gray-500 w-16">Điện thoại</span><span className="font-medium">{owner.phone}</span></div>
        </div>
      )}
    </div>
  );
}

/** =========================
 *  GuidedServiceBuilder (không bậc thang)
 *  ========================= */
function GuidedServiceBuilder({
  household, month, onBuild
}: { household: Household; month: string; onBuild: (items: InvoiceItem[]) => void }) {
  const [loadingCfg, setLoadingCfg] = useState(false);
  const [manual, setManual] = useState(false);
  const [cfg, setCfg] = useState<BillingSettings>({
    effectiveFrom: "1970-01",
    mgmtRate: 10000,
    trashFee: 30000,
    parking: { car: 1500000, moto: 120000, bike: 50000 },
    security: { mode: 'apartment', rate: 50000 },
    maintenance: { mode: 'monthly', amount: 0 },
    amenity: { amount: 0 }
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!month) return;
      setLoadingCfg(true);
      const active = await getActiveBillingSettings(month);
      if (mounted && active) setCfg(active);
      setLoadingCfg(false);
      // Auto sync parking counts when open (best-effort)
      try { if (household?.id && mounted) {
        // reuse button logic via inline normalize/classify
        const normalizeStr = (s: string) => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
        const classify = (raw: string) => {
          const t = normalizeStr(raw);
          if (t.includes('motorbike') || t.includes('motor') || t.includes('moto') || t.includes('xe may') || t.includes('xemay')) return 'moto';
          if (t.includes('car') || t.includes('oto') || t.includes('o to') || t.includes('xe hoi') || t.includes('xe oto')) return 'car';
          if (t.includes('bicycle') || t.includes('e-bike') || t.includes('ebike') || t.includes('bike') || t.includes('xe dap') || t.includes('xedap') || t.includes('xe dien')) return 'bike';
          return 'moto';
        };
        const snap = await getDocs(query(collection(db,'parkingCards'), where('householdId','==', household.id), where('status','==','active')));
        let car=0, moto=0, bike=0;
        snap.forEach(d => {
          const data:any = d.data();
          const vehicles = Array.isArray(data?.vehicles) ? data.vehicles : [];
          vehicles.forEach((v:any) => {
            if (String((v?.status||'registered')).toLowerCase() !== 'registered') return;
            const cls = classify(String(v?.vehicleType||''));
            if (cls === 'car') car++; else if (cls === 'bike') bike++; else moto++;
          });
        });
        setParkingCarCount(car); setParkingMotoCount(moto); setParkingBikeCount(bike);
      } } catch { /* ignore */ }
    })();
    return () => { mounted = false; };
  }, [month, household?.id]);

  // Khi cấu hình tải xong, nạp các đơn giá mặc định vào state điều khiển nếu có
  useEffect(() => {
    if (cfg?.parking) {
      if (typeof cfg.parking.car === 'number') setParkingCarRate(Number(cfg.parking.car) || 0);
      if (typeof cfg.parking.moto === 'number') setParkingMotoRate(Number(cfg.parking.moto) || 0);
      if (typeof cfg.parking.bike === 'number') setParkingBikeRate(Number(cfg.parking.bike) || 0);
    }
    if (cfg?.security) {
      if (cfg.security.mode) setSecurityMode(cfg.security.mode);
      if (typeof cfg.security.rate === 'number') setSecurityRate(Number(cfg.security.rate) || 0);
    }
    if (cfg?.maintenance) {
      if (cfg.maintenance.mode) setMaintenanceMode(cfg.maintenance.mode);
      if (typeof cfg.maintenance.amount === 'number') setMaintenanceAmount(Number(cfg.maintenance.amount) || 0);
    }
    if (cfg?.amenity && typeof cfg.amenity.amount === 'number') setAmenityAmount(Number(cfg.amenity.amount) || 0);
  }, [cfg.effectiveFrom]);

  // toggles (cố định)
  // Trash (theo căn)

  // Parking
  const [parkingCarCount, setParkingCarCount] = useState<number>(0);
  const [parkingCarRate, setParkingCarRate] = useState<number>(1500000);
  const [parkingMotoCount, setParkingMotoCount] = useState<number>(0);
  const [parkingMotoRate, setParkingMotoRate] = useState<number>(120000);
  const [parkingBikeCount, setParkingBikeCount] = useState<number>(0);
  const [parkingBikeRate, setParkingBikeRate] = useState<number>(50000);
  const [parkingSyncing, setParkingSyncing] = useState<boolean>(false);

  // Security & cleaning
  const [securityMode, setSecurityMode] = useState<'apartment'|'area'>('apartment');
  const [securityRate, setSecurityRate] = useState<number>(50000);

  // Maintenance
  const [maintenanceMode, setMaintenanceMode] = useState<'monthly'|'once'>('monthly');
  const [maintenanceAmount, setMaintenanceAmount] = useState<number>(0);

  // Amenities
  const [amenityAmount, setAmenityAmount] = useState<number>(0);
  

  // (đã bỏ phần Điện/Nước – không cần tiền xử lý chỉ số)

  const setCfgField = <K extends keyof BillingSettings>(k: K, v: BillingSettings[K]) => {
    if (!manual) return;
    setCfg(s => ({ ...s, [k]: v }));
  };

  const area = Number(household.area || 0);

  const previewItems: InvoiceItem[] = useMemo(() => {
    const items: InvoiceItem[] = [];
    if (area > 0 && Number(cfg.mgmtRate||0) > 0) {
      items.push({
        type: "MANAGEMENT_FEE",
        sku: "MGMT",
        unit: "m²",
        description: `Phí quản lý (${area}m² × ${fmtVND(cfg.mgmtRate)})`,
        quantity: area,
        unitPrice: cfg.mgmtRate
      });
    }
    // Parking (không cần checkbox — nhập số lượng/đơn giá, 0 thì bỏ qua)
    if (parkingCarCount > 0 && parkingCarRate > 0) items.push({ type: "PARKING", sku: "CAR", unit: "xe", description: `Gửi xe ô tô (${parkingCarCount} × ${fmtVND(parkingCarRate)})`, quantity: parkingCarCount, unitPrice: parkingCarRate });
    if (parkingMotoCount > 0 && parkingMotoRate > 0) items.push({ type: "PARKING", sku: "MOTO", unit: "xe", description: `Gửi xe máy (${parkingMotoCount} × ${fmtVND(parkingMotoRate)})`, quantity: parkingMotoCount, unitPrice: parkingMotoRate });
    if (parkingBikeCount > 0 && parkingBikeRate > 0) items.push({ type: "PARKING", sku: "BIKE", unit: "xe", description: `Gửi xe đạp/xe điện (${parkingBikeCount} × ${fmtVND(parkingBikeRate)})`, quantity: parkingBikeCount, unitPrice: parkingBikeRate });
    // Trash theo căn (dùng đơn giá ở phần Cơ bản)
    if (Number(cfg.trashFee||0) > 0) {
      items.push({ type: "TRASH", sku: "TRASH", unit: "tháng", description: "Phí rác thải", quantity: 1, unitPrice: Number(cfg.trashFee||0) });
    }
    // Security & cleaning
    if (securityRate > 0) {
      if (securityMode === 'area' && area > 0) items.push({ type: "OTHER", sku: "SECURITY", unit: "m²", description: `An ninh/Vệ sinh (${area}m² × ${fmtVND(securityRate)})`, quantity: area, unitPrice: securityRate });
      else items.push({ type: "OTHER", sku: "SECURITY", unit: "tháng", description: `An ninh/Vệ sinh (căn)`, quantity: 1, unitPrice: securityRate });
    }
    // Maintenance
    if (maintenanceAmount > 0) {
      const desc = maintenanceMode === 'once' ? 'Phí bảo trì (một lần)' : 'Phí bảo trì (tháng)';
      items.push({ type: "OTHER", sku: "MAINTENANCE", unit: maintenanceMode === 'once' ? 'lần' : 'tháng', description: desc, quantity: 1, unitPrice: maintenanceAmount });
    }
    // Amenities
    if (amenityAmount > 0) {
      items.push({ type: "AMENITY", sku: "AMENITY", unit: "tháng", description: 'Gói tiện ích', quantity: 1, unitPrice: amenityAmount });
    }
    return items;
  }, [
    cfg, area,
    parkingCarCount, parkingCarRate, parkingMotoCount, parkingMotoRate, parkingBikeCount, parkingBikeRate,
    securityMode, securityRate,
    maintenanceMode, maintenanceAmount,
    amenityAmount
  ]);

  const previewTotal = previewItems.reduce(
    (sum, it) => sum + (typeof it.amount === "number" ? it.amount : it.quantity * it.unitPrice), 0
  );
  //

  return (
    <div className="space-y-4 rounded-xl border bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-semibold text-lg">
            Trợ lý tạo phí tự động {loadingCfg ? "(đang tải…)" : ""}
          </h4>
          <p className="text-sm text-gray-600 mt-1">
            Tháng <b>{month || "—"}</b>
            {cfg.effectiveFrom ? <> • giá hiệu lực từ <b>{cfg.effectiveFrom}</b></> : null}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="text-sm flex items-center gap-2">
            <input type="checkbox" checked={manual} onChange={(e)=>setManual(e.target.checked)} />
            Chỉnh tay đơn giá
          </label>
          <button
            type="button"
            onClick={() => onBuild(previewItems)}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-medium"
          >
            Áp dụng ({fmtVND(previewTotal)} VND)
          </button>
        </div>
      </div>

      {/* Cấu hình phí cố định */}
      <ConfigPanel
        month={month}
        cfg={cfg}
        onChangeCfg={setCfg}
        values={{
          parkingCarRate, setParkingCarRate,
          parkingMotoRate, setParkingMotoRate,
          parkingBikeRate, setParkingBikeRate,
          securityMode, setSecurityMode,
          securityRate, setSecurityRate,
          maintenanceMode, setMaintenanceMode,
          maintenanceAmount, setMaintenanceAmount,
          amenityAmount, setAmenityAmount,
        }}
      />

      {/* */}

      {/* Cơ bản */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="border rounded-lg p-3 bg-blue-50">
          <div className="text-sm text-blue-900 font-medium mb-1">Phí quản lý (VND/m²)</div>
          <input
            type="number"
            disabled={!manual}
            value={cfg.mgmtRate}
            onChange={(e)=>setCfgField("mgmtRate", Number(e.target.value)||0)}
            className={`w-full border rounded-lg px-3 py-2 ${manual ? "bg-white" : "bg-blue-100/50"}`}
          />
          <div className="text-xs text-blue-700 mt-1">
            {(household.area || 0)} m² → {fmtVND((household.area || 0) * (cfg.mgmtRate || 0))} VND
          </div>
        </div>

        <div className="border rounded-lg p-3 bg-green-50">
          <div className="text-sm text-green-900 font-medium mb-1">Phí rác (VND/tháng)</div>
          <input
            type="number"
            disabled={!manual}
            value={cfg.trashFee}
            onChange={(e)=>setCfgField("trashFee", Number(e.target.value)||0)}
            className={`w-full border rounded-lg px-3 py-2 ${manual ? "bg-white" : "bg-green-100/50"}`}
          />
        </div>

        <div className="border rounded-lg p-3 bg-white">
          <div className="text-sm text-gray-700">
            Bật các mục phí bên dưới (Gửi xe, Rác theo người, An ninh/Vệ sinh, Bảo trì, Tiện ích) để thêm nhanh các khoản cố định. Có thể bật “Chỉnh tay” để sửa đơn giá mặc định.
          </div>
        </div>
      </div>

      {/* Phí rác: đã cấu hình ở mục Cơ bản (theo căn) */}

      {/* Gửi xe (không cần checkbox) */}
      <div className="border rounded-lg p-4 bg-orange-50">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <label className="font-medium text-orange-900">Phí gửi xe</label>
              <button
                type="button"
                onClick={async () => {
                  if (!household?.id) return;
                  try {
                    setParkingSyncing(true);
                    const snap = await getDocs(
                      query(
                        collection(db, 'parkingCards'),
                        where('householdId','==', household.id),
                        where('status','==','active')
                      )
                    );
                    let car=0, moto=0, bike=0;
                    snap.forEach(d => {
                      const data:any = d.data();
                      const vehicles = Array.isArray(data?.vehicles) ? data.vehicles : [];
                      vehicles.forEach((v:any) => {
                        if ((v?.status||'registered').toLowerCase() !== 'registered') return;
                        const t = String(v?.vehicleType||'').toLowerCase();
                        if (t.includes('car') || t.includes('ô tô') || t.includes('oto')) car++;
                        else if (t.includes('motor') || t.includes('moto') || t.includes('xe m')) moto++;
                        else if (t.includes('bike') || t.includes('bicycle') || t.includes('xe đ')) bike++;
                        else moto++;
                      });
                    });
                    setParkingCarCount(car);
                    setParkingMotoCount(moto);
                    setParkingBikeCount(bike);
                  } catch (e) { /* silent */ }
                  finally { setParkingSyncing(false); }
                }}
                className={`px-2 py-1 rounded-md text-xs ${parkingSyncing? 'bg-gray-300 text-gray-600' : 'bg-white text-orange-700 border border-orange-200 hover:bg-orange-100'}`}
                title="Lấy số lượng từ thẻ gửi xe (parkingCards)"
                disabled={parkingSyncing}
              >
                {parkingSyncing ? 'Đang lấy…' : 'Đếm từ thẻ gửi xe'}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-white p-3 rounded-lg border">
                <div className="text-sm text-gray-600 mb-2">Ô tô</div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Số xe" value={parkingCarCount} onChange={(e)=>setParkingCarCount(Number(e.target.value)||0)} className="border rounded-lg px-2 py-2" />
                  <input type="number" placeholder="Đơn giá" value={parkingCarRate} onChange={(e)=>setParkingCarRate(Number(e.target.value)||0)} className="border rounded-lg px-2 py-2" />
                </div>
              </div>
              <div className="bg-white p-3 rounded-lg border">
                <div className="text-sm text-gray-600 mb-2">Xe máy</div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Số xe" value={parkingMotoCount} onChange={(e)=>setParkingMotoCount(Number(e.target.value)||0)} className="border rounded-lg px-2 py-2" />
                  <input type="number" placeholder="Đơn giá" value={parkingMotoRate} onChange={(e)=>setParkingMotoRate(Number(e.target.value)||0)} className="border rounded-lg px-2 py-2" />
                </div>
              </div>
              <div className="bg-white p-3 rounded-lg border">
                <div className="text-sm text-gray-600 mb-2">Xe đạp / xe điện nhỏ</div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Số xe" value={parkingBikeCount} onChange={(e)=>setParkingBikeCount(Number(e.target.value)||0)} className="border rounded-lg px-2 py-2" />
                  <input type="number" placeholder="Đơn giá" value={parkingBikeRate} onChange={(e)=>setParkingBikeRate(Number(e.target.value)||0)} className="border rounded-lg px-2 py-2" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* An ninh / vệ sinh (không cần checkbox) */}
      <div className="border rounded-lg p-4 bg-blue-50">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <label className="font-medium text-blue-900">Phí an ninh / vệ sinh</label>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-white p-3 rounded-lg border">
                <div className="text-sm text-gray-600 mb-2">Cách tính</div>
                <select value={securityMode} onChange={(e)=>setSecurityMode(e.target.value as any)} className="w-full border rounded-lg px-2 py-2">
                  <option value="apartment">Theo căn</option>
                  <option value="area">Theo m²</option>
                </select>
              </div>
              <div className="bg-white p-3 rounded-lg border md:col-span-2">
                <div className="text-sm text-gray-600 mb-2">Đơn giá</div>
                <input type="number" value={securityRate} onChange={(e)=>setSecurityRate(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Phí bảo trì / bảo dưỡng (không cần checkbox) */}
      <div className="border rounded-lg p-4 bg-purple-50">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <label className="font-medium text-purple-900">Phí bảo trì / bảo dưỡng</label>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-white p-3 rounded-lg border">
                <div className="text-sm text-gray-600 mb-2">Hình thức</div>
                <select value={maintenanceMode} onChange={(e)=>setMaintenanceMode(e.target.value as any)} className="w-full border rounded-lg px-2 py-2">
                  <option value="monthly">Thu hàng tháng</option>
                  <option value="once">Thu một lần</option>
                </select>
              </div>
              <div className="bg-white p-3 rounded-lg border md:col-span-2">
                <div className="text-sm text-gray-600 mb-2">Số tiền (VND)</div>
                <input type="number" value={maintenanceAmount} onChange={(e)=>setMaintenanceAmount(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tiện ích chung (không cần checkbox) */}
      <div className="border rounded-lg p-4 bg-teal-50">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <label className="font-medium text-teal-900">Phí sử dụng tiện ích</label>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-white p-3 rounded-lg border md:col-span-2">
                <div className="text-sm text-gray-600 mb-2">Số tiền (VND)</div>
                <input type="number" value={amenityAmount} onChange={(e)=>setAmenityAmount(Number(e.target.value)||0)} className="w-full border rounded-lg px-2 py-2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Xem trước */}
      {previewItems.length > 0 && (
        <div className="bg-gradient-to-r from-emerald-50 to-blue-50 border border-emerald-200 rounded-lg p-4">
          <h5 className="font-medium text-gray-900 mb-3">Xem trước</h5>
          <div className="space-y-2">
            {previewItems.map((item, idx) => {
              const line = typeof item.amount === "number" ? item.amount : item.quantity * item.unitPrice;
              return (
                <div key={idx} className="flex justify-between items-center text-sm">
                  <div className="text-gray-700"><span className="font-medium">{item.description}</span></div>
                  <div className="font-medium text-gray-900">{fmtVND(line)} VND</div>
                </div>
              );
            })}
            <div className="border-t pt-2 mt-3">
              <div className="flex justify-between items-center font-bold text-lg">
                <span className="text-gray-900">Tổng cộng</span>
                <span className="text-emerald-600">{fmtVND(previewTotal)} VND</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="text-xs text-gray-500 bg-gray-100 p-3 rounded-lg">
        <div className="font-medium mb-1">💡 Lưu ý:</div>
        <div>1) Các mục phí cố định có thể bật/tắt linh hoạt (QL, Gửi xe, Rác, An ninh/Vệ sinh, Bảo trì, Tiện ích).</div>
        <div>2) Có thể sửa đơn giá mặc định bằng cách bật “Chỉnh tay”.</div>
        <div>3) “Áp dụng” sẽ đổ các dòng xuống bảng chi tiết và tự gộp nếu trùng.</div>
      </div>
    </div>
  );
}

function LineItemsTable({ items, setItems }: { items: InvoiceItem[]; setItems: (next: InvoiceItem[]) => void }) {
  const update = (idx: number, k: keyof InvoiceItem, v: any) => {
    const next = [...items];
    if (k === "quantity" || k === "unitPrice") v = Number(v) || 0;
    next[idx] = { ...next[idx], [k]: v } as InvoiceItem; setItems(next);
  };
  const add = () => setItems([...items, { type: "OTHER", description: "", quantity: 1, unitPrice: 0 }]);
  const remove = (i: number) => setItems(items.filter((_, idx) => idx !== i));
  const { mapped, subtotal } = useMemo(() => recalc(items, 0, 0), [items]);
  return (
    <div className="rounded-xl border bg-white p-4">
      <div className="flex items-center justify-between mb-2">
        <h4 className="font-semibold">Dòng phí chi tiết</h4>
        <button type="button" onClick={add} className="px-3 py-1.5 text-sm rounded-md bg-gray-100 hover:bg-gray-200">+ Thêm dòng</button>
      </div>
      <div className="hidden md:grid md:grid-cols-12 text-xs text-gray-500 px-2 mb-1">
        <div className="col-span-2">Loại</div><div className="col-span-4">Mô tả</div>
        <div className="col-span-2">SL</div><div className="col-span-2">Đơn giá</div><div className="col-span-2 text-right">Thành tiền</div>
      </div>
      <div className="space-y-2">
        {mapped.map((it, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 bg-gray-50 p-2 rounded-lg">
            <select className="col-span-12 md:col-span-2 border border-gray-200 rounded-lg px-2 py-2" value={it.type} onChange={(e) => update(i, "type", e.target.value as any)}>
              <option value="MANAGEMENT_FEE">Phí QL</option>
              <option value="TRASH">Rác</option>
              <option value="AMENITY">Tiện ích</option>
              <option value="PARKING">Gửi xe</option>
              <option value="OTHER">Khác</option>
            </select>
            <input className="col-span-12 md:col-span-4 border border-gray-200 rounded-lg px-2 py-2" placeholder="Mô tả" value={it.description} onChange={(e) => update(i, "description", e.target.value)} />
            <input className="col-span-6 md:col-span-2 border border-gray-200 rounded-lg px-2 py-2" type="number" placeholder="SL" value={it.quantity} onChange={(e) => update(i, "quantity", Number(e.target.value))} />
            <input className="col-span-6 md:col-span-2 border border-gray-200 rounded-lg px-2 py-2" type="number" placeholder="Đơn giá" value={it.unitPrice} onChange={(e) => update(i, "unitPrice", Number(e.target.value))} />
            <div className="col-span-10 md:col-span-1 self-center text-right font-medium">{fmtVND((it.amount ?? (it.quantity||0)*(it.unitPrice||0)))}</div>
            <button type="button" className="col-span-2 md:col-span-1 px-2 text-red-600 hover:text-red-800" onClick={() => remove(i)}>Xóa</button>
          </div>
        ))}
      </div>
      {items.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          <div className="text-lg mb-2">📋</div>
          <div>Chưa có dòng phí nào</div>
          <div className="text-sm">Sử dụng “Trợ lý tạo phí tự động” hoặc thêm thủ công</div>
        </div>
      )}
      <div className="mt-3 text-right text-sm">Tạm tính: <b>{fmtVND(subtotal)}</b> VND</div>
    </div>
  );
}

/** =========================
 *  InvoiceForm
 *  ========================= */
function InvoiceForm({
  household, initial, onSubmit
}: { household: Household; initial?: Partial<Invoice>; onSubmit: (payload: any) => Promise<void> | void; }) {
  const [form, setForm] = useState<any>(() => ({
    residentUid: initial?.residentUid || household.headId || "",
    householdId: household.id,
    apartment: initial?.apartment || household.apartment,
    month: initial?.month || toYYYYMM(new Date()),
    dueDate: (initial?.dueDate || new Date().toISOString().slice(0, 10)).slice(0,10),
    items: initial?.items?.length ? initial.items : [],
    discount: initial?.discount ?? 0,
    lateFee: initial?.lateFee ?? 0,
    notes: initial?.notes || ""
  }));
  const setItems = (next: InvoiceItem[]) => setForm((s: any) => ({ ...s, items: next }));
  const { subtotal, total } = useMemo(
    () => recalc(form.items || [], Number(form.discount||0), Number(form.lateFee||0)),
    [form.items, form.discount, form.lateFee]
  );
  const update = (k: string, v: any) => setForm((s: any) => ({ ...s, [k]: v }));

  return (
    <form onSubmit={async (e) => { e.preventDefault(); await onSubmit(form); }} className="space-y-4">
      <OwnerInfoCard household={household} onResolvedUid={(uid) => {
        if (!form.residentUid && uid) setForm((s: any) => ({ ...s, residentUid: uid }));
      }} />

      <div className="rounded-xl border bg-white p-4">
        <h4 className="font-semibold mb-3">Thông tin hóa đơn</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-sm text-gray-600">Tháng (YYYY-MM)</label>
            <input value={form.month} onChange={(e) => update("month", e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2" placeholder="2025-09" required />
          </div>
          <div>
            <label className="block text-sm text-gray-600">Đến hạn</label>
            <input type="date" value={form.dueDate} onChange={(e) => update("dueDate", e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2" required />
          </div>
          <div>
            <label className="block text-sm text-gray-600">Ghi chú</label>
            <input value={form.notes} onChange={(e) => update("notes", e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2" />
          </div>
        </div>
      </div>

      {/* Guided builder */}
      <GuidedServiceBuilder
        household={household}
        month={form.month}
        onBuild={(built) => setItems(mergeItems(form.items || [], built))}
      />

      <LineItemsTable items={form.items || []} setItems={setItems} />

      {/* Điều chỉnh tổng tiền: Giảm trừ & Phí trễ hạn */}
      <div className="rounded-xl border bg-white p-4">
        <h4 className="font-semibold mb-3">Điều chỉnh tổng tiền</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Giảm trừ */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">
              Giảm trừ <span className="text-gray-400">(VND)</span>
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              value={form.discount}
              onChange={(e) => update("discount", Math.max(0, Number(e.target.value) || 0))}
              onBlur={(e) => update("discount", Math.max(0, Number(e.target.value) || 0))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2"
              placeholder="0"
            />
            <p className="text-xs text-gray-500 mt-1">
              Khoản trừ trực tiếp khỏi <b>tạm tính</b> (ví dụ: ưu đãi, điều chỉnh). Để <b>0</b> nếu không áp dụng.
            </p>
          </div>

          {/* Phí trễ hạn */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">
              Phí trễ hạn <span className="text-gray-400">(VND)</span>
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              value={form.lateFee}
              onChange={(e) => update("lateFee", Math.max(0, Number(e.target.value) || 0))}
              onBlur={(e) => update("lateFee", Math.max(0, Number(e.target.value) || 0))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2"
              placeholder="0"
            />
            <p className="text-xs text-gray-500 mt-1">
              Khoản cộng thêm khi thanh toán quá hạn theo quy định. Để <b>0</b> nếu không áp dụng trong kỳ này.
            </p>
          </div>

          {/* Tổng hợp nhanh */}
          <div className="self-end">
            <div className="rounded-lg border bg-gray-50 p-3 text-sm">
              <div className="flex justify-between mb-1">
                <span className="text-gray-600">Tạm tính dịch vụ</span>
                <span className="font-medium">{fmtVND(subtotal)} VND</span>
              </div>
              <div className="flex justify-between mb-1">
                <span className="text-gray-600">− Giảm trừ</span>
                <span className="font-medium text-rose-700">{fmtVND(form.discount || 0)} VND</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">+ Phí trễ hạn</span>
                <span className="font-medium text-amber-700">{fmtVND(form.lateFee || 0)} VND</span>
              </div>
              <div className="border-t mt-2 pt-2 flex justify-between">
                <span className="font-semibold">= Tổng phải thu</span>
                <span className="font-bold text-emerald-700">{fmtVND(total)} VND</span>
              </div>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              Công thức: <code className="font-mono">Tổng = Tạm tính − Giảm trừ + Phí trễ hạn</code>
            </p>
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700">Lưu</button>
      </div>
    </form>
  );
}

/** =========================
 *  PAGE
 *  ========================= */
export default function BillingByHouseholdPage() {
  const [me, setMe] = useState<User | null>(null);
  useEffect(() => onAuthStateChanged(auth, setMe), []);

  const [hhKeyword, setHhKeyword] = useState("");
  const [hhLimit, setHhLimit] = useState(50);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [loadingHH, setLoadingHH] = useState(false);
  const [hhError, setHhError] = useState<string | null>(null);

  const [invRows, setInvRows] = useState<InvoiceRow[]>([]);
  const [loadingInv, setLoadingInv] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);

  // Single overlay state
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [view, setView] = useState<"list" | "create" | "detail">("list");
  const [activeHH, setActiveHH] = useState<Household | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);

  // Bulk auto-create invoices state
  const monthNow = new Date().toISOString().slice(0,7); // YYYY-MM
  const defaultDue = (() => { const d = new Date(); d.setDate(d.getDate()+10); return d.toISOString().slice(0,10); })();
  const [bulkMonth, setBulkMonth] = useState<string>(monthNow);
  const [bulkDueDate, setBulkDueDate] = useState<string>(defaultDue);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [bulkSendBusy, setBulkSendBusy] = useState<boolean>(false);

  const listHouseholds = async () => {
    setLoadingHH(true); setHhError(null);
    try {
      const qRef = query(collection(db, "households"), orderBy("apartment", "asc"), fsLimit(hhLimit));
      const snap = await getDocs(qRef);
      let data = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as Household[];
      const headIds = data.map((h) => h.headId).filter(Boolean) as string[];
      const nameMap = await batchOwnerLookup(headIds, data.map((h) => ({ id: h.id, headId: h.headId })));
      data = data.map((h) => ({
        ...h,
        ownerName: nameMap.get(h.headId)?.name || h.ownerName || "",
        ownerEmail: nameMap.get(h.headId)?.email || h.ownerEmail || "",
        ownerPhone: nameMap.get(h.headId)?.phone || h.ownerPhone || ""
      }));
      const kw = hhKeyword.trim().toLowerCase();
      if (kw) data = data.filter((h) =>
        h.apartment?.toLowerCase().includes(kw) ||
        h.ownerName?.toLowerCase().includes(kw) ||
        h.id.toLowerCase().includes(kw)
      );
      setHouseholds(data);
    } catch (e: any) { setHhError(e.message || String(e)); }
    finally { setLoadingHH(false); }
  };
  useEffect(() => { listHouseholds(); /* eslint-disable-line */ }, [hhLimit]);

  // Count parking vehicles per household from parkingCards (active + registered)
  async function countParking(hhId: string): Promise<{ car: number; moto: number; bike: number }>{
    let car = 0, moto = 0, bike = 0;
    try{
      const snap = await getDocs(query(collection(db, 'parkingCards'), where('householdId','==', hhId), where('status','==','active')));
      const normalize = (s: string) => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
      const classify = (raw: string) => {
        const t = normalize(raw);
        if (t.includes('motorbike') || t.includes('motor') || t.includes('moto') || t.includes('xe may') || t.includes('xemay')) return 'moto';
        if (t.includes('car') || t.includes('oto') || t.includes('o to') || t.includes('xe hoi') || t.includes('xe oto')) return 'car';
        if (t.includes('bicycle') || t.includes('e-bike') || t.includes('ebike') || t.includes('bike') || t.includes('xe dap') || t.includes('xedap') || t.includes('xe dien')) return 'bike';
        return 'moto';
      };
      snap.forEach(d => {
        const vehicles = Array.isArray((d.data() as any)?.vehicles) ? (d.data() as any).vehicles : [];
        vehicles.forEach((v:any) => {
          if (String(v?.status||'registered').toLowerCase() !== 'registered') return;
          const cls = classify(String(v?.vehicleType||''));
          if (cls === 'car') car++; else if (cls === 'bike') bike++; else moto++;
        });
      });
    }catch{}
    return { car, moto, bike };
  }

  // Build fixed items (mgmt, trash, parking, security, maintenance, amenity) for a household
  function buildFixedItemsForBulk(cfg: BillingSettings, hh: Household, parking: { car: number; moto: number; bike: number }): InvoiceItem[] {
    const items: InvoiceItem[] = [];
    const area = Number(hh.area || 0);
    if (Number(cfg.mgmtRate||0) > 0 && area > 0) {
      items.push({ type: 'MANAGEMENT_FEE', sku: 'MGMT', unit: 'm²', description: `Phí quản lý (${area}m² × ${fmtVND(Number(cfg.mgmtRate||0))})`, quantity: area, unitPrice: Number(cfg.mgmtRate||0) });
    }
    if (Number(cfg.trashFee||0) > 0) {
      items.push({ type: 'TRASH', sku: 'TRASH', unit: 'tháng', description: 'Phí rác', quantity: 1, unitPrice: Number(cfg.trashFee||0) });
    }
    // Parking
    const carRate = Number(cfg.parking?.car||0), motoRate = Number(cfg.parking?.moto||0), bikeRate = Number(cfg.parking?.bike||0);
    if (parking.car > 0 && carRate > 0) items.push({ type: 'PARKING', sku: 'CAR', unit: 'xe', description: `Gửi xe ô tô (${parking.car} × ${fmtVND(carRate)})`, quantity: parking.car, unitPrice: carRate });
    if (parking.moto > 0 && motoRate > 0) items.push({ type: 'PARKING', sku: 'MOTO', unit: 'xe', description: `Gửi xe máy (${parking.moto} × ${fmtVND(motoRate)})`, quantity: parking.moto, unitPrice: motoRate });
    if (parking.bike > 0 && bikeRate > 0) items.push({ type: 'PARKING', sku: 'BIKE', unit: 'xe', description: `Gửi xe đạp/xe điện (${parking.bike} × ${fmtVND(bikeRate)})`, quantity: parking.bike, unitPrice: bikeRate });
    // Security & cleaning
    const secRate = Number(cfg.security?.rate||0);
    const secMode = (cfg.security?.mode||'apartment') as 'apartment'|'area';
    if (secRate > 0) {
      if (secMode === 'area' && area > 0) items.push({ type: 'OTHER', sku: 'SECURITY', unit: 'm²', description: `An ninh/Vệ sinh (${area}m² × ${fmtVND(secRate)})`, quantity: area, unitPrice: secRate });
      else items.push({ type: 'OTHER', sku: 'SECURITY', unit: 'tháng', description: 'An ninh/Vệ sinh (căn)', quantity: 1, unitPrice: secRate });
    }
    // Maintenance (only monthly in bulk)
    const mAmt = Number(cfg.maintenance?.amount||0);
    const mMode = (cfg.maintenance?.mode||'monthly') as 'monthly'|'once';
    if (mMode === 'monthly' && mAmt > 0) items.push({ type: 'OTHER', sku: 'MAINTENANCE', unit: 'tháng', description: 'Phí bảo trì (tháng)', quantity: 1, unitPrice: mAmt });
    // Amenity
    const amenAmt = Number(cfg.amenity?.amount||0);
    if (amenAmt > 0) items.push({ type: 'AMENITY', sku: 'AMENITY', unit: 'tháng', description: 'Gói tiện ích', quantity: 1, unitPrice: amenAmt });
    return items;
  }

  // Bulk create monthly draft invoices (fixed charges only)
  const bulkCreateMonthlyDrafts = async (targets: Household[], month: string, dueDate: string) => {
    if (!month || !/^[0-9]{4}-[0-9]{2}$/.test(month)) throw new Error("Tháng không hợp lệ (YYYY-MM)");
    const settings = (await getActiveBillingSettings(month)) || { effectiveFrom: month, mgmtRate: 0, trashFee: 0 } as BillingSettings;
    let created = 0;
    for (const hh of targets) {
      try {
        // Skip if already has invoice for this month
        const qRef = query(collection(db, "invoices"), where("householdId", "==", hh.id), fsLimit(50));
        const snap = await getDocs(qRef);
        const exists = snap.docs.some((d) => (d.data() as any).month === month);
        if (exists) continue;

        // Compose items from config + parking counts
        const parking = await countParking(hh.id);
        const items = buildFixedItemsForBulk(settings, hh, parking);
        const { mapped, subtotal, total } = recalc(items, 0, 0);
        const nowIso = new Date().toISOString();
        const data: Invoice = {
          residentUid: hh.headId || "",
          householdId: hh.id,
          apartment: hh.apartment,
          month,
          dueDate,
          items: mapped,
          discount: 0,
          lateFee: 0,
          subtotal,
          total,
          currency: "VND",
          status: "DRAFT",
          notes: "Auto monthly draft (fixed fees)",
          payments: [],
          createdBy: me?.uid || "system",
          createdAt: nowIso,
          updatedAt: nowIso,
          utilitiesPending: false,
        };
        await addDoc(collection(db, "invoices"), data as any);
        created++;
      } catch (e) {
        // continue
      }
    }
    return created;
  };

  // Bulk mark SENT for selected month (visible households)
  const bulkMarkSentForMonth = async (targets: Household[], month: string) => {
    if (!month || !/^[0-9]{4}-[0-9]{2}$/.test(month)) throw new Error("Tháng không hợp lệ (YYYY-MM)");
    let updated = 0;
    const nowIso = new Date().toISOString();
    for (const hh of targets) {
      try {
        const qRef = query(collection(db, "invoices"), where("householdId", "==", hh.id), fsLimit(100));
        const snap = await getDocs(qRef);
        const drafts = snap.docs.filter((d) => {
          const x = d.data() as any;
          return x.month === month && String(x.status || '').toUpperCase() === 'DRAFT';
        });
        for (const d of drafts) {
          await setDoc(doc(db, "invoices", d.id), { status: "SENT", issuedAt: nowIso, updatedAt: nowIso }, { merge: true });
          updated++;
        }
      } catch (e) { /* continue */ }
    }
    return updated;
  };

  const openHousehold = async (hh: Household) => {
    let merged = { ...hh };
    if (!merged.ownerName && merged.headId) {
      const u = await getUserByUid(merged.headId);
      if (u) merged = { ...merged, ownerName: u.name, ownerEmail: u.email, ownerPhone: u.phone };
    }
    setActiveHH(merged); setOverlayOpen(true); setView("list");
    await listInvoicesByHousehold(merged.id);
  };

  const listInvoicesByHousehold = async (householdId: string) => {
    setLoadingInv(true); setInvError(null);
    try {
      const qRef = query(collection(db, "invoices"), where("householdId", "==", householdId), orderBy("dueDate", "desc"), fsLimit(100));
      const snap = await getDocs(qRef);
      const data = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as any[];
      setInvRows(data);
    } catch (e: any) { setInvError(e.message || String(e)); }
    finally { setLoadingInv(false); }
  };

  const openCreate = () => { setView("create"); setActiveInvoice(null); };
  const openDetail = async (id: string) => {
    setView("detail");
    const snap = await getDoc(doc(db, "invoices", id));
    setActiveInvoice(snap.exists() ? ({ id: snap.id, ...(snap.data() as any) } as Invoice) : null);
  };

  const createInvoice = async (payload: any) => {
    if (!me || !activeHH) { alert("Thiếu đăng nhập hoặc hộ gia đình"); return; }
    try {
      const now = new Date().toISOString();
      const { mapped, subtotal, total } = recalc(payload.items || [], payload.discount || 0, payload.lateFee || 0);
      const data: Invoice = {
        residentUid: payload.residentUid || activeHH.headId || "",
        householdId: activeHH.id,
        apartment: payload.apartment || activeHH.apartment,
        month: payload.month,
        dueDate: payload.dueDate,
        items: mapped,
        discount: payload.discount || 0,
        lateFee: payload.lateFee || 0,
        subtotal, total, currency: "VND", status: "DRAFT",
        notes: payload.notes || "", payments: [],
        createdBy: me.uid, createdAt: now, updatedAt: now
      };
      await addDoc(collection(db, "invoices"), data);
      setView("list");
      await listInvoicesByHousehold(activeHH.id);
    } catch (e: any) { alert(e.message || String(e)); }
  };

  const patchInvoice = async (patch: any) => {
    if (!activeInvoice?.id) return;
    try {
      const ref = doc(db, "invoices", activeInvoice.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error("Not found");
      const prev = snap.data() as any;
      let next: any = { ...prev, ...patch, updatedAt: new Date().toISOString() };
      if ("items" in patch || "discount" in patch || "lateFee" in patch) {
        const { mapped, subtotal, total } = recalc(next.items || [], next.discount || 0, next.lateFee || 0);
        next.items = mapped; next.subtotal = subtotal; next.total = total;
      }
      const paid = sumPayments(next.payments);
      if (paid <= 0) { if (next.status === "PAID" || next.status === "PARTIAL") next.status = "SENT"; }
      else if (paid < next.total) { next.status = "PARTIAL"; }
      else { next.status = "PAID"; next.paidAt = new Date().toISOString(); }
      await setDoc(ref, next, { merge: true });
      setActiveInvoice({ id: activeInvoice.id, ...(next as Invoice) });
      if (activeHH) await listInvoicesByHousehold(activeHH.id);
    } catch (e: any) { alert(e.message || String(e)); }
  };

  const deleteInvoice = async () => {
    if (!activeInvoice?.id || !activeHH) return; if (!confirm("Xóa hóa đơn này?")) return;
    try {
      await deleteDoc(doc(db, "invoices", activeInvoice.id));
      setView("list"); setActiveInvoice(null);
      await listInvoicesByHousehold(activeHH.id);
    } catch (e: any) { alert(e.message || String(e)); }
  };

  const markSent = async () => {
    if (!activeInvoice?.id || !activeHH) return;
    try {
      const now = new Date().toISOString();
      await setDoc(doc(db, "invoices", activeInvoice.id), { status: "SENT", issuedAt: now, updatedAt: now }, { merge: true });
      await openDetail(activeInvoice.id);
      await listInvoicesByHousehold(activeHH.id);
    } catch (e: any) { alert(e.message || String(e)); }
  };

  // Quick mark as SENT from list without opening detail
  const quickMarkSent = async (id: string) => {
    try {
      const now = new Date().toISOString();
      await setDoc(doc(db, "invoices", id), { status: "SENT", issuedAt: now, updatedAt: now }, { merge: true });
      if (activeHH) await listInvoicesByHousehold(activeHH.id);
    } catch (e: any) { alert(e.message || String(e)); }
  };

  const addPayment = async (pay: Omit<Payment, "id" | "by">) => {
    if (!activeInvoice?.id || !me || !activeHH) return;
    const payment: Payment = { id: newId(), by: me.uid, ...pay } as Payment;
    const nextPays = [...(activeInvoice.payments || []), payment];
    let next: any = { ...activeInvoice, payments: nextPays, updatedAt: new Date().toISOString() };
    const paid = sumPayments(nextPays);
    if (paid <= 0) next.status = activeInvoice.status === "DRAFT" ? "DRAFT" : "SENT";
    else if (paid < (activeInvoice.total || 0)) next.status = "PARTIAL";
    else { next.status = "PAID"; next.paidAt = new Date().toISOString(); }
    await setDoc(doc(db, "invoices", activeInvoice.id), next, { merge: true });
    setActiveInvoice({ ...(next as Invoice) });
    await listInvoicesByHousehold(activeHH.id);
  };

  // Payment inline form
  const [payForm, setPayForm] = useState<{ date: string; amount: number; method: PaymentMethod; note?: string; ref?: string }>({
    date: new Date().toISOString().slice(0,10), amount: 0, method: "Cash", note: "", ref: ""
  });
  useEffect(() => {
    if (view === "detail" && activeInvoice) {
      setPayForm({
        date: new Date().toISOString().slice(0,10),
        amount: Math.max(0, (activeInvoice.total||0) - sumPayments(activeInvoice.payments)),
        method: "Cash", note: "", ref: ""
      });
    }
  }, [view, activeInvoice?.id]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-gray-800 mb-1">Hóa đơn cư dân theo hộ gia đình</h2>
        <div className="h-1 w-12 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full"></div>
      </div>

      {/* Households filter */}
      <div className="bg-white rounded-xl shadow-sm border p-4">
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-sm text-gray-600 mb-1">Tìm hộ gia đình (căn hộ / tên / id)</label>
            <input value={hhKeyword} onChange={(e) => setHhKeyword(e.target.value)} placeholder="Ví dụ: A101, Nguyen..." className="w-full border border-gray-200 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">Số lượng</label>
            <select value={hhLimit} onChange={(e) => setHhLimit(Number(e.target.value))} className="w-full border border-gray-200 rounded-lg px-3 py-2">
              {[20,50,100].map((n)=>(<option key={n} value={n}>{n}</option>))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button onClick={() => listHouseholds()} className="px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-sm w-full">Tải lại</button>
          </div>
        </div>
        {/* Bulk create monthly invoices (fixed items) */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3 border-t pt-4">
          <div>
            <label className="block text-sm text-gray-600">Tháng cần tạo (YYYY-MM)</label>
            <input value={bulkMonth} onChange={(e)=>setBulkMonth(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-sm text-gray-600">Đến hạn</label>
            <input type="date" value={bulkDueDate} onChange={(e)=>setBulkDueDate(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2" />
          </div>
          <div className="sm:col-span-3 flex items-end gap-2">
            <button
              disabled={bulkBusy}
              onClick={async () => {
                try {
                  setBulkBusy(true);
                  const target = households.filter((h)=>{
                    const kw = hhKeyword.trim().toLowerCase(); if (!kw) return true;
                    return h.apartment?.toLowerCase().includes(kw) || h.ownerName?.toLowerCase().includes(kw) || h.id?.toLowerCase().includes(kw);
                  });
                  const created = await bulkCreateMonthlyDrafts(target, bulkMonth, bulkDueDate);
                  alert(`Đã xử lý ${target.length} hộ. Tạo mới: ${created}`);
                } catch (e:any) {
                  alert(e?.message || String(e));
                } finally { setBulkBusy(false); }
              }}
              className={`px-3 py-2 rounded-lg text-sm ${bulkBusy? 'bg-gray-300 text-gray-600' : 'bg-emerald-600 text-white'}`}
            >
              {bulkBusy ? 'Đang tạo…' : 'Tạo hóa đơn nhanh'}
            </button>
            <button
              disabled={bulkSendBusy}
              onClick={async () => {
                try {
                  setBulkSendBusy(true);
                  const target = households.filter((h)=>{
                    const kw = hhKeyword.trim().toLowerCase(); if (!kw) return true;
                    return h.apartment?.toLowerCase().includes(kw) || h.ownerName?.toLowerCase().includes(kw) || h.id?.toLowerCase().includes(kw);
                  });
                  const updated = await bulkMarkSentForMonth(target, bulkMonth);
                  alert(`Đã đánh dấu gửi nhanh ${updated} hóa đơn (tháng ${bulkMonth}).`);
                } catch (e:any) {
                  alert(e?.message || String(e));
                } finally { setBulkSendBusy(false); }
              }}
              className={`px-3 py-2 rounded-lg text-sm ${bulkSendBusy? 'bg-gray-300 text-gray-600' : 'bg-indigo-600 text-white'}`}
              title="Đánh dấu đã gửi cho các hóa đơn DRAFT của tháng đã chọn"
            >
              {bulkSendBusy ? 'Đang gửi…' : 'Gửi hóa đơn nhanh'}
            </button>
          </div>
        </div>
        {hhError && <div className="mt-3 text-sm text-red-600">{hhError}</div>}
      </div>

      {/* Households list */}
      <div className="bg-white rounded-xl shadow-sm border p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold">Danh sách hộ gia đình</h3>
          <div className="text-sm text-gray-500">{loadingHH ? "Đang tải…" : `${households.length} hộ`}</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-gray-600">
              <tr className="border-b"><th className="py-2 pr-4">Căn hộ</th><th className="py-2 pr-4">Chủ hộ</th><th className="py-2 pr-4">UID chủ hộ</th><th className="py-2 pr-4">#</th></tr>
            </thead>
            <tbody>
              {loadingHH && <tr><td className="py-3" colSpan={4}>Đang tải…</td></tr>}
              {!loadingHH && households.length===0 && <tr><td className="py-3" colSpan={4}>Không có hộ phù hợp</td></tr>}
              {households.filter((h)=>{
                const kw=hhKeyword.trim().toLowerCase(); if(!kw) return true;
                return h.apartment?.toLowerCase().includes(kw)||h.ownerName?.toLowerCase().includes(kw)||h.id?.toLowerCase().includes(kw);
              }).map((h)=> (
                <tr key={h.id} className="border-b hover:bg-gray-50">
                  <td className="py-2 pr-4 font-medium">{h.apartment}</td>
                  <td className="py-2 pr-4">{h.ownerName||"-"}</td>
                  <td className="py-2 pr-4">{h.headId||"-"}</td>
                  <td className="py-2 pr-4">
                    <button className="text-blue-600 hover:underline" onClick={() => openHousehold(h)}>Quản lý hóa đơn</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SINGLE OVERLAY */}
      <SlideOver
        open={overlayOpen}
        onClose={() => { setOverlayOpen(false); setActiveInvoice(null); setView("list"); }}
        title={activeHH ? `Hộ ${activeHH.ownerName || activeHH.id} (${activeHH.apartment})` : "Quản lý hóa đơn"}
        footer={activeHH && view === 'list' && (
          <div className="flex items-center justify-between w-full">
            <div className="text-sm text-gray-500">Hộ ID: {activeHH.id}</div>
            <div className="flex items-center gap-2">
              <button onClick={openCreate} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm">Tạo hóa đơn</button>
              <button onClick={() => listInvoicesByHousehold(activeHH.id)} className="px-3 py-1.5 rounded-lg bg-gray-100 text-sm">Làm mới</button>
            </div>
          </div>
        )}
      >
        {/* LIST VIEW */}
        {activeHH && view === "list" && (
          <div className="space-y-4">
            <OwnerInfoCard household={activeHH} />
            {invError && <div className="text-sm text-red-600">{invError}</div>}
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-left text-gray-600">
                  <tr className="border-b"><th className="py-2 pr-4">Tháng</th><th className="py-2 pr-4">Tổng (VND)</th><th className="py-2 pr-4">Đến hạn</th><th className="py-2 pr-4">Trạng thái</th><th className="py-2 pr-4">#</th></tr>
                </thead>
                <tbody>
                  {loadingInv && <tr><td className="py-3" colSpan={5}>Đang tải…</td></tr>}
                  {!loadingInv && invRows.length===0 && <tr><td className="py-3" colSpan={5}>Chưa có hóa đơn</td></tr>}
                  {invRows.map((r)=> (
                    <tr key={r.id} className="border-b hover:bg-gray-50">
                      <td className="py-2 pr-4 font-medium">{r.month}</td>
                      <td className="py-2 pr-4">{fmtVND(r.total)}</td>
                      <td className="py-2 pr-4">{fmtDate(r.dueDate)}</td>
                      <td className="py-2 pr-4"><StatusBadge status={r.status as InvoiceStatus} /></td>
                      <td className="py-2 pr-4 flex items-center gap-3">
                        <button className="text-blue-600 hover:underline" onClick={() => openDetail(r.id)}>Chi tiết / Sửa</button>
                        {String(r.status).toUpperCase() === 'DRAFT' && (
                          <button className="text-indigo-600 hover:underline" title="Đánh dấu đã gửi" onClick={() => quickMarkSent(r.id)}>
                            Gửi hóa đơn
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CREATE VIEW */}
        {activeHH && view === "create" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold">Tạo hóa đơn – {activeHH.apartment}</h4>
              <div className="flex items-center gap-2">
                <button onClick={() => setView("list")} className="px-3 py-1.5 rounded-lg bg-gray-100 text-sm">Hủy</button>
              </div>
            </div>
            <InvoiceForm household={activeHH} onSubmit={async (payload) => { await createInvoice(payload); }} />
          </div>
        )}

        {/* DETAIL VIEW */}
        {activeHH && view === "detail" && activeInvoice && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h4 className="font-semibold">Hóa đơn {activeInvoice.apartment} – {activeInvoice.month}</h4>
                <StatusBadge status={activeInvoice.status} />
              </div>
              <div className="flex items-center gap-2">
                <button onClick={markSent} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm">Đánh dấu đã gửi</button>
                <button onClick={deleteInvoice} className="px-3 py-1.5 rounded-lg bg-gray-200 text-sm">Xóa</button>
                <button onClick={() => { setView("list"); setActiveInvoice(null); }} className="px-3 py-1.5 rounded-lg bg-gray-100 text-sm">Đóng</button>
              </div>
            </div>

            <InvoiceForm household={activeHH} initial={activeInvoice} onSubmit={async (payload) => { await patchInvoice(payload); }} />

            {/* Payment (INLINE) */}
            <div className="rounded-xl border bg-white p-4">
              <h4 className="font-semibold mb-2">Lịch sử & Thu tiền</h4>
              <div className="text-sm text-gray-600 mb-3">
                Tổng: <b>{fmtVND(activeInvoice.total)}</b> — Đã thu: <b>{fmtVND(sumPayments(activeInvoice.payments))}</b> — Còn nợ: <b>{fmtVND(Math.max(0, activeInvoice.total - sumPayments(activeInvoice.payments)))}</b>
              </div>
              {Math.max(0, activeInvoice.total - sumPayments(activeInvoice.payments)) > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-2 items-end">
                  <div>
                    <label className="block text-sm text-gray-600">Ngày thu</label>
                    <input type="date" value={payForm.date} onChange={(e) => setPayForm((s)=>({ ...s, date: e.target.value }))} className="w-full border border-gray-200 rounded-lg px-3 py-2" />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-600">Số tiền</label>
                    <input type="number" value={payForm.amount} onChange={(e) => setPayForm((s)=>({ ...s, amount: Number(e.target.value) }))} className="w-full border border-gray-200 rounded-lg px-3 py-2" />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-600">Phương thức</label>
                    <select value={payForm.method} onChange={(e) => setPayForm((s)=>({ ...s, method: e.target.value as PaymentMethod }))} className="w-full border border-gray-200 rounded-lg px-3 py-2">
                      <option value="Cash">Tiền mặt</option>
                      <option value="BankTransfer">Chuyển khoản</option>
                      <option value="VNPay">VNPay</option>
                      <option value="MoMo">MoMo</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm text-gray-600">Mã tham chiếu</label>
                    <input value={payForm.ref} onChange={(e) => setPayForm((s)=>({ ...s, ref: e.target.value }))} className="w-full border border-gray-200 rounded-lg px-3 py-2" placeholder="Số phiếu / Mã GD" />
                  </div>
                  <div className="flex md:block">
                    <button
                      onClick={() => addPayment({ date: payForm.date, amount: Number(payForm.amount)||0, method: payForm.method, note: payForm.note, ref: payForm.ref })}
                      className="w-full md:w-auto px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm"
                    >
                      Xác nhận thu
                    </button>
                  </div>
                  <div className="md:col-span-5">
                    <label className="block text-sm text-gray-600">Ghi chú</label>
                    <input value={payForm.note} onChange={(e) => setPayForm((s)=>({ ...s, note: e.target.value }))} className="w-full border border-gray-200 rounded-lg px-3 py-2" />
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg p-3">
                  <div className="text-sm text-green-700">Hóa đơn đã thanh toán đủ. Không còn nợ.</div>
                  <button
                    onClick={() => {
                      try {
                        const w = window.open('', 'PRINT', 'height=700,width=600');
                        if (!w) return;
                        const title = `Hóa đơn ${activeInvoice.apartment} – ${activeInvoice.month}`;
                        const rows = (activeInvoice.items||[]).map(it => `<tr><td style="padding:6px 8px;border-bottom:1px solid #f0fff8">${it.description||it.sku||it.type}</td><td style="padding:6px 8px;border-bottom:1px solid #f0fff8;text-align:right">${fmtVND(typeof it.amount==='number'?it.amount:(Number(it.quantity||0)*Number(it.unitPrice||0)))}</td></tr>`).join('');
                        w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body style="font-family:Arial,sans-serif;padding:16px;background:#f0fff8;color:#0d3b24">
                          <h2 style="margin:0 0 8px 0">${title}</h2>
                          <div style="color:#0d3b24;margin-bottom:8px">Đến hạn: ${fmtDate(activeInvoice.dueDate||'')}</div>
                          <table style="width:100%;border-collapse:collapse;margin-top:8px">${rows}</table>
                          <div style="text-align:right;margin-top:12px;font-weight:bold">Tổng: ${fmtVND(activeInvoice.total||0)} VND</div>
                          <div style="text-align:right;margin-top:4px;color:#0d3b24">Đã thu: ${fmtVND(sumPayments(activeInvoice.payments))} VND</div>
                        </body></html>`);
                        w.document.close();
                        w.focus();
                      } catch {}
                    }}
                    className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm"
                  >
                    In hóa đơn
                  </button>
                </div>
              )}

              {(activeInvoice.payments || []).length === 0 ? (
                <div className="text-sm text-gray-600 mt-3">Chưa có thanh toán</div>
              ) : (
                <div className="overflow-x-auto mt-3">
                  <table className="min-w-full text-sm">
                    <thead className="text-left text-gray-600">
                      <tr className="border-b"><th className="py-2 pr-4">Ngày</th><th className="py-2 pr-4">Phương thức</th><th className="py-2 pr-4">Số tiền</th><th className="py-2 pr-4">Ref</th><th className="py-2 pr-4">Ghi chú</th></tr>
                    </thead>
                    <tbody>
                      {(activeInvoice.payments || []).map((p) => (
                        <tr key={p.id} className="border-b">
                          <td className="py-2 pr-4">{fmtDate(p.date)}</td>
                          <td className="py-2 pr-4">{p.method}</td>
                          <td className="py-2 pr-4">{fmtVND(p.amount)}</td>
                          <td className="py-2 pr-4">{p.ref || "-"}</td>
                          <td className="py-2 pr-4">{p.note || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOver>
    </div>
  );
}
