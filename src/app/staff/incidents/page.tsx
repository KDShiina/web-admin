"use client";

import { useEffect, useMemo, useState } from "react";
import { db } from "@/config/firebase";
import { collection, getDocs, query, orderBy, updateDoc, doc as fsDoc, onSnapshot } from "firebase/firestore";
import { AlertTriangle, MessageCircle, Filter, Search, ChevronRight, RefreshCw, User, Calendar, ImageIcon, Activity, Clock } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Incident = {
  id: string;
  createdByUid: string;
  title: string;
  description: string;
  status: "pending" | "in_progress" | "resolved";
  images?: string[];
  createdAt: number;
  updatedAt: number;
  adminNotes?: string; // dùng chung field với admin để đồng bộ
};

type Feedback = {
  id: string;
  createdByUid: string;
  message: string;
  anonymous: boolean;
  status: "open" | "closed";
  images?: string[];
  createdAt: number;
  updatedAt: number;
  adminNotes?: string; // dùng chung field với admin để đồng bộ
};

const toDate = (v?: number) => (v ? new Date(v).toLocaleString("vi-VN") : "-");

export default function StaffReportsLikeAdmin() {
  const [tab, setTab] = useState<"INCIDENT" | "FEEDBACK">("INCIDENT");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [search, setSearch] = useState("");
  const [incidentFilter, setIncidentFilter] = useState<"ALL" | Incident["status"]>("ALL");
  const [feedbackFilter, setFeedbackFilter] = useState<"ALL" | Feedback["status"]>("ALL");
  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<
    | { kind: "INCIDENT"; data: Incident }
    | { kind: "FEEDBACK"; data: Feedback }
    | null
  >(null);
  const [notes, setNotes] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [imageModal, setImageModal] = useState<string | null>(null);

  const fetchAll = async () => {
    setIsRefreshing(true);
    try {
      const iq = query(collection(db, "incidents"), orderBy("createdAt", "desc"));
      const isnap = await getDocs(iq);
      setIncidents(isnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));

      const fq = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
      const fsnap = await getDocs(fq);
      setFeedbacks(fsnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    } catch (error) {
      console.error("Fetch error:", error);
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  useEffect(() => {
    const iq = query(collection(db, "incidents"), orderBy("createdAt", "desc"));
    const unsubIncidents = onSnapshot(
      iq,
      (snapshot) => setIncidents(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
      (error) => console.error("Incidents listener error:", error)
    );

    const fq = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
    const unsubFeedback = onSnapshot(
      fq,
      (snapshot) => setFeedbacks(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
      (error) => console.error("Feedback listener error:", error)
    );

    return () => { unsubIncidents(); unsubFeedback(); };
  }, []);

  const incidentView = useMemo(() => {
    let list = incidents;
    if (incidentFilter !== "ALL") list = list.filter((x) => x.status === incidentFilter);
    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter((x) => x.title?.toLowerCase().includes(s) || x.description?.toLowerCase().includes(s) || x.id.includes(s));
    }
    return list;
  }, [incidents, incidentFilter, search]);

  const feedbackView = useMemo(() => {
    let list = feedbacks;
    if (feedbackFilter !== "ALL") list = list.filter((x) => x.status === feedbackFilter);
    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter((x) => x.message?.toLowerCase().includes(s) || x.id.includes(s));
    }
    return list;
  }, [feedbacks, feedbackFilter, search]);

  const incidentCounts = useMemo(() => {
    const c = { total: incidents.length, pending: 0, in_progress: 0, resolved: 0 } as any;
    incidents.forEach((x) => { if (x.status in c) c[x.status]++; });
    return c as { total: number; pending: number; in_progress: number; resolved: number };
  }, [incidents]);

  const feedbackCounts = useMemo(() => {
    const c = { total: feedbacks.length, open: 0, closed: 0 } as any;
    feedbacks.forEach((x) => { if (x.status in c) c[x.status]++; });
    return c as { total: number; open: number; closed: number };
  }, [feedbacks]);

  const setIncidentStatus = async (id: string, status: Incident["status"]) => {
    try { await updateDoc(fsDoc(db, "incidents", id), { status, updatedAt: Date.now() }); }
    catch (e) { console.error(e); alert("Cập nhật trạng thái thất bại."); }
  };
  const setFeedbackStatus = async (id: string, status: Feedback["status"]) => {
    try { await updateDoc(fsDoc(db, "feedback", id), { status, updatedAt: Date.now() }); }
    catch (e) { console.error(e); alert("Cập nhật trạng thái thất bại."); }
  };

  const openDetailIncident = (it: Incident) => {
    setSelected({ kind: "INCIDENT", data: it });
    setNotes(it.adminNotes || "");
    setDetailOpen(true);
  };
  const openDetailFeedback = (fb: Feedback) => {
    setSelected({ kind: "FEEDBACK", data: fb });
    setNotes(fb.adminNotes || "");
    setDetailOpen(true);
  };
  const saveNotes = async () => {
    if (!selected) return;
    try {
      if (selected.kind === "INCIDENT") {
        await updateDoc(fsDoc(db, "incidents", selected.data.id), { adminNotes: notes, updatedAt: Date.now() });
      } else {
        await updateDoc(fsDoc(db, "feedback", selected.data.id), { adminNotes: notes, updatedAt: Date.now() });
      }
      setDetailOpen(false);
    } catch (e) {
      console.error(e); alert("Lưu ghi chú thất bại.");
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Báo cáo & Sự cố (Nhân viên)</h1>
          <p className="text-sm text-gray-500">Theo dõi, xử lý sự cố và góp ý cư dân</p>
        </div>
        <button onClick={fetchAll} className="px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 flex items-center gap-2">
          <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""}/> Tải lại
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => setTab("INCIDENT")} className={`px-3 py-1.5 rounded-lg border ${tab==='INCIDENT'?'bg-blue-600 text-white border-blue-600':'border-gray-200'}`}>Sự cố</button>
        <button onClick={() => setTab("FEEDBACK")} className={`px-3 py-1.5 rounded-lg border ${tab==='FEEDBACK'?'bg-purple-600 text-white border-purple-600':'border-gray-200'}`}>Góp ý</button>
        <div className="relative ml-auto w-full max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
          <input className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-200" placeholder={tab==='INCIDENT'?"Tìm kiếm sự cố...":"Tìm kiếm góp ý..."} value={search} onChange={(e)=>setSearch(e.target.value)} />
        </div>
      </div>

      {tab === "INCIDENT" ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm flex-wrap">
            <span className="text-gray-600 inline-flex items-center gap-2 font-medium"><Filter size={14}/> Lọc:</span>
            {(["ALL","pending","in_progress","resolved"] as const).map((s) => {
              const count = s === "ALL" ? incidentCounts.total : s === "pending" ? incidentCounts.pending : s === "in_progress" ? incidentCounts.in_progress : incidentCounts.resolved;
              return (
                <button key={s} onClick={() => setIncidentFilter(s as any)} className={`px-4 py-2 rounded-xl border text-xs font-semibold ${incidentFilter===s?"bg-blue-600 text-white border-blue-600":"bg-white text-gray-700 border-gray-200"}`}>
                  {s === "ALL" ? "Tất cả" : s === "pending" ? "Chờ" : s === "in_progress" ? "Xử lý" : "Xong"} ({count})
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incidentView.map((it) => (
              <div key={it.id} className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex-1">
                    <div className="font-bold text-gray-800 text-lg mb-1">{it.title || "(Không tiêu đề)"}</div>
                    <Badge variant={it.status==='resolved'?"default":"secondary"}>{it.status==='pending'?"Chờ xử lý":it.status==='in_progress'?"Đang xử lý":"Đã xử lý"}</Badge>
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <span className="inline-flex items-center gap-1"><User size={12}/> #{it.id}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1"><Calendar size={12}/> {toDate(it.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-gray-600 line-clamp-3 mb-3">{it.description}</p>
                {!!it.images?.length && (
                  <>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
                      <ImageIcon size={14}/> {it.images.length} ảnh
                    </div>
                    <div className="flex items-center gap-2 mb-3">
                      {it.images.slice(0,3).map((u, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={i}
                          src={u}
                          alt={`img-${i}`}
                          className="w-16 h-16 rounded object-cover border cursor-pointer"
                          onClick={() => setImageModal(u)}
                        />
                      ))}
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between">
                  <button onClick={() => openDetailIncident(it)} className="text-indigo-600 text-sm font-semibold inline-flex items-center gap-1">Chi tiết <ChevronRight size={16}/></button>
                  <div className="inline-flex rounded-xl border border-gray-200 overflow-hidden">
                    <button onClick={() => setIncidentStatus(it.id, 'pending')} className={`px-3 py-1.5 text-xs ${it.status==='pending'?'bg-amber-100 text-amber-800':'hover:bg-white'}`}>Chờ</button>
                    <button onClick={() => setIncidentStatus(it.id, 'in_progress')} className={`px-3 py-1.5 text-xs ${it.status==='in_progress'?'bg-blue-100 text-blue-800':'hover:bg-white'}`}>Xử lý</button>
                    <button onClick={() => setIncidentStatus(it.id, 'resolved')} className={`px-3 py-1.5 text-xs ${it.status==='resolved'?'bg-green-100 text-green-800':'hover:bg-white'}`}>Xong</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {incidentView.length === 0 && (
            <div className="text-center py-16 bg-white/50 rounded-2xl border border-gray-200">
              <AlertTriangle size={48} className="mx-auto text-gray-300 mb-4"/>
              <p className="text-gray-500 font-medium">Không tìm thấy sự cố nào</p>
              <p className="text-sm text-gray-400 mt-1">Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm</p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm flex-wrap">
            <span className="text-gray-600 inline-flex items-center gap-2 font-medium"><Filter size={14}/> Lọc:</span>
            {(["ALL","open","closed"] as const).map((s) => {
              const count = s === "ALL" ? feedbackCounts.total : s === "open" ? feedbackCounts.open : feedbackCounts.closed;
              return (
                <button key={s} onClick={() => setFeedbackFilter(s as any)} className={`px-4 py-2 rounded-xl border text-xs font-semibold ${feedbackFilter===s?"bg-purple-600 text-white border-purple-600":"bg-white text-gray-700 border-gray-200"}`}>
                  {s === "ALL" ? "Tất cả" : s === "open" ? "Đang mở" : "Đã đóng"} ({count})
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {feedbackView.map((fb) => (
              <div key={fb.id} className="bg-white rounded-2xl border border-gray-200 p-6 hover:shadow-md transition">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex-1">
                    <div className="font-bold text-gray-800 text-lg mb-1">{fb.anonymous ? "Góp ý ẩn danh" : "Góp ý"}</div>
                    <Badge variant={fb.status==='closed'?"default":"secondary"}>{fb.status==='open'?"Đang mở":"Đã đóng"}</Badge>
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <span className="inline-flex items-center gap-1"><User size={12}/> #{fb.id}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1"><Calendar size={12}/> {toDate(fb.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-gray-600 line-clamp-4 mb-4">{fb.message}</p>
                {!!fb.images?.length && (
                  <>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
                      <ImageIcon size={14}/> {fb.images.length} ảnh
                    </div>
                    <div className="flex items-center gap-2 mb-3">
                      {fb.images.slice(0,3).map((u, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={i}
                          src={u}
                          alt={`img-${i}`}
                          className="w-16 h-16 rounded object-cover border cursor-pointer"
                          onClick={() => setImageModal(u)}
                        />
                      ))}
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between">
                  <button onClick={() => openDetailFeedback(fb)} className="text-indigo-600 text-sm font-semibold inline-flex items-center gap-1">Chi tiết <ChevronRight size={16}/></button>
                  <div className="inline-flex rounded-xl border border-gray-200 overflow-hidden">
                    <button onClick={() => setFeedbackStatus(fb.id, 'open')} className={`px-3 py-1.5 text-xs ${fb.status==='open'?'bg-blue-100 text-blue-800':'hover:bg-white'}`}>Mở</button>
                    <button onClick={() => setFeedbackStatus(fb.id, 'closed')} className={`px-3 py-1.5 text-xs ${fb.status==='closed'?'bg-green-100 text-green-800':'hover:bg-white'}`}>Đóng</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {feedbackView.length === 0 && (
            <div className="text-center py-16 bg-white/50 rounded-2xl border border-gray-200">
              <MessageCircle size={48} className="mx-auto text-gray-300 mb-4"/>
              <p className="text-gray-500 font-medium">Không có góp ý phù hợp</p>
            </div>
          )}
        </div>
      )}

      {/* Detail dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chi tiết</DialogTitle>
            <DialogDescription>Xem nội dung và cập nhật ghi chú</DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-3">
              {selected.kind === 'INCIDENT' ? (
                <>
                  <div>
                    <div className="font-semibold text-gray-800">{selected.data.title}</div>
                    <div className="text-sm text-gray-600">{selected.data.description}</div>
                    <div className="text-xs text-gray-500 mt-1">Tạo lúc: {toDate(selected.data.createdAt)}</div>
                  </div>
                  {!!selected.data.images?.length && (
                    <div className="grid grid-cols-3 gap-2">
                      {selected.data.images.map((u, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={u} alt="img" className="w-full h-24 object-cover rounded cursor-pointer" onClick={() => setImageModal(u)} />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <div className="font-semibold text-gray-800">{selected.data.anonymous ? 'Góp ý ẩn danh' : 'Góp ý'}</div>
                    <div className="text-sm text-gray-600">{selected.data.message}</div>
                    <div className="text-xs text-gray-500 mt-1">Tạo lúc: {toDate(selected.data.createdAt)}</div>
                  </div>
                  {!!selected.data.images?.length && (
                    <div className="grid grid-cols-3 gap-2">
                      {selected.data.images.map((u, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={u} alt="img" className="w-full h-24 object-cover rounded cursor-pointer" onClick={() => setImageModal(u)} />
                      ))}
                    </div>
                  )}
                </>
              )}
              <div>
                <label className="text-sm font-medium text-gray-700">Ghi chú</label>
                <textarea className="w-full mt-1 p-2 rounded border border-gray-200 focus:ring-2 focus:ring-blue-200" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDetailOpen(false)}>Đóng</Button>
            <Button onClick={saveNotes}>Lưu ghi chú</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Image dialog */}
      <Dialog open={!!imageModal} onOpenChange={(v) => !v && setImageModal(null)}>
        <DialogContent className="max-w-3xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {imageModal && <img src={imageModal} alt="preview" className="w-full h-auto rounded" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
