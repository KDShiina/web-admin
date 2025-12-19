"use client";

import { useEffect, useMemo, useState } from "react";
import { getAuth } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc as fsDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Bell, Send, Trash2, Calendar, Users, Building2, UserCog, Eye, ImageIcon } from "lucide-react";
import { uploadToCloudinaryBrowser } from "@/lib/cloudinary";

type Audience = "all" | "block" | "household" | "role";

type NotificationDoc = {
  id: string;
  title: string;
  message: string;
  audience: Audience;
  block?: string;
  householdId?: string;
  role?: number | string;
  imageUrl?: string;
  createdAt: number;
  createdByUid?: string | null;
  published: boolean;
  publishedAt?: number;
  scheduledAt?: number | null;
};

export default function AdminNotificationPage() {
  const auth = getAuth();
  const uid = auth.currentUser?.uid || null;

  // Form state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const [block, setBlock] = useState("");
  const [householdId, setHouseholdId] = useState("");
  const [role, setRole] = useState<string>("3"); // default resident
  const [imageUrl, setImageUrl] = useState("");
  const [scheduledAt, setScheduledAt] = useState<string>(""); // ISO datetime-local
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // Data
  const [items, setItems] = useState<NotificationDoc[]>([]);
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<NotificationDoc | null>(null);

  useEffect(() => {
    const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setItems(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as NotificationDoc[]
      );
    });
    return unsub;
  }, []);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return !s
      ? items
      : items.filter(
          (i) =>
            i.title?.toLowerCase().includes(s) ||
            i.message?.toLowerCase().includes(s) ||
            i.id.includes(s)
        );
  }, [items, search]);

  const resetForm = () => {
    setTitle("");
    setMessage("");
    setAudience("all");
    setBlock("");
    setHouseholdId("");
    setRole("3");
    setImageUrl("");
    setScheduledAt("");
  };

  const createNotification = async (publishNow: boolean) => {
    if (!title.trim() || !message.trim()) {
      alert("Vui lòng nhập tiêu đề và nội dung");
      return;
    }
    if (audience === "block" && !block.trim()) {
      alert("Vui lòng nhập Block");
      return;
    }
    if (audience === "household" && !householdId.trim()) {
      alert("Vui lòng nhập ID hộ gia đình");
      return;
    }
    setCreating(true);
    try {
      const now = Date.now();
      const sched = scheduledAt ? new Date(scheduledAt).getTime() : null;
      const payload: any = {
        title: title.trim(),
        message: message.trim(),
        audience,
        createdAt: now,
        createdByUid: uid,
        published: !!publishNow,
      };
      if (publishNow) payload.publishedAt = now;
      if (imageUrl) payload.imageUrl = imageUrl;
      if (sched) payload.scheduledAt = sched;
      if (audience === "block") payload.block = block.trim();
      if (audience === "household") payload.householdId = householdId.trim();
      if (audience === "role") payload.role = role;
      await addDoc(collection(db, "notifications"), payload);
      resetForm();
      alert(publishNow ? "Đã tạo và phát thông báo." : "Đã lưu thông báo (chưa phát).");
    } catch (e: any) {
      alert(e?.message || "Tạo thông báo thất bại");
    } finally {
      setCreating(false);
    }
  };

  const publish = async (id: string) => {
    try {
      await updateDoc(fsDoc(db, "notifications", id), {
        published: true,
        publishedAt: Date.now(),
      } as any);
    } catch (e: any) {
      alert(e?.message || "Phát thông báo thất bại");
    }
  };

  const unpublish = async (id: string) => {
    try {
      await updateDoc(fsDoc(db, "notifications", id), {
        published: false,
      } as any);
    } catch (e: any) {
      alert(e?.message || "Gỡ thông báo thất bại");
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    try {
      await deleteDoc(fsDoc(db, "notifications", confirmDelete.id));
      setConfirmDelete(null);
    } catch (e: any) {
      alert(e?.message || "Xoá thất bại");
    }
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Thông báo</h1>
          <div className="h-1 w-12 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full mt-1" />
        </div>
        <div className="flex items-center gap-2">
          <input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Tìm theo tiêu đề/nội dung/ID" className="border rounded-md px-3 py-2 text-sm w-64" />
          <Button onClick={()=>setCreateOpen(true)} className="gap-1"><Bell size={16}/> Tạo thông báo</Button>
        </div>
      </div>

      {/* List */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((n) => (
          <div key={n.id} className="bg-white rounded-xl border p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-gray-800 truncate">{n.title}</div>
                <div className="text-xs text-gray-500">#{n.id}</div>
              </div>
              <div className="text-xs text-gray-600">
                {n.published ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">Đã phát</span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 border">Nháp</span>
                )}
              </div>
            </div>
            <p className="text-sm text-gray-700 mt-2 line-clamp-3">{n.message}</p>
            {n.imageUrl ? (
              <img src={n.imageUrl} alt="img" className="w-full h-28 object-cover rounded mt-2" />
            ) : null}
            <div className="text-xs text-gray-500 mt-2">
              Tạo: {new Date(n.createdAt).toLocaleString('vi-VN')}
            </div>
            <div className="flex items-center gap-2 mt-3">
              {!n.published ? (
                <Button size="sm" onClick={()=>publish(n.id)} className="gap-1"><Send size={14}/> Phát</Button>
              ) : (
                <Button size="sm" variant="outline" onClick={()=>unpublish(n.id)}>Gỡ</Button>
              )}
              <Button size="sm" variant="destructive" onClick={()=>setConfirmDelete(n)} className="gap-1"><Trash2 size={14}/> Xoá</Button>
            </div>
          </div>
        ))}
      </div>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Tạo thông báo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-gray-600">Tiêu đề</label>
                <Input value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="Nhập tiêu đề" />
              </div>
              <div>
                <label className="text-sm text-gray-600">Hình ảnh</label>
                <div className="flex items-center gap-2">
                  <Input value={imageUrl} onChange={(e)=>setImageUrl(e.target.value)} placeholder="https://..." />
                  <label className="px-3 py-2 border rounded-md text-sm cursor-pointer bg-gray-50 hover:bg-gray-100">
                    <input type="file" accept="image/*" className="hidden" onChange={async (e)=>{
                      const f = e.target.files?.[0]; if(!f) return;
                      setUploading(true);
                      try {
                        const url = await uploadToCloudinaryBrowser(f);
                        setImageUrl(url);
                      } catch (err:any) { alert(err?.message || 'Upload thất bại'); }
                      finally { setUploading(false); }
                    }} />
                    <span className="inline-flex items-center gap-1"><ImageIcon size={14}/> Tải lên</span>
                  </label>
                </div>
                {uploading ? <div className="text-xs text-gray-500 mt-1">Đang tải ảnh...</div> : null}
              </div>
              <div className="md:col-span-2">
                <label className="text-sm text-gray-600">Nội dung</label>
                <textarea value={message} onChange={(e)=>setMessage(e.target.value)} rows={4} className="w-full border rounded-md px-3 py-2 text-sm" placeholder="Nhập nội dung" />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="text-sm text-gray-600">Đối tượng</label>
                <select value={audience} onChange={(e)=>setAudience(e.target.value as Audience)} className="w-full border rounded-md px-3 py-2 text-sm">
                  <option value="all">Tất cả cư dân</option>
                  <option value="block">Theo Block</option>
                  <option value="household">Theo Hộ</option>
                  <option value="role">Theo vai trò</option>
                </select>
              </div>
              {audience === 'block' && (
                <div>
                  <label className="text-sm text-gray-600">Block</label>
                  <Input value={block} onChange={(e)=>setBlock(e.target.value)} placeholder="VD: A" />
                </div>
              )}
              {audience === 'household' && (
                <div>
                  <label className="text-sm text-gray-600">ID Hộ gia đình</label>
                  <Input value={householdId} onChange={(e)=>setHouseholdId(e.target.value)} placeholder="Nhập document id" />
                </div>
              )}
              {audience === 'role' && (
                <div>
                  <label className="text-sm text-gray-600">Vai trò</label>
                  <select value={role} onChange={(e)=>setRole(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm">
                    <option value="1">Admin</option>
                    <option value="2">Nhân viên</option>
                    <option value="3">Cư dân</option>
                  </select>
                </div>
              )}
              <div>
                <label className="text-sm text-gray-600">Lịch phát (tùy chọn)</label>
                <input type="datetime-local" value={scheduledAt} onChange={(e)=>setScheduledAt(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button disabled={creating || uploading} onClick={()=>createNotification(true)} className="gap-1">
              <Send size={16}/> Tạo & phát
            </Button>
            <Button variant="outline" disabled={creating || uploading} onClick={()=>createNotification(false)}>Lưu (chưa phát)</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmDelete} onOpenChange={()=>setConfirmDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xoá thông báo</DialogTitle>
          </DialogHeader>
          <div className="text-sm text-gray-700">Bạn có chắc muốn xoá “{confirmDelete?.title}”?</div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setConfirmDelete(null)}>Huỷ</Button>
            <Button variant="destructive" onClick={remove}>Xoá</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
