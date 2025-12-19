"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { db } from "@/config/firebase";
import {
  collection,
  getDocs,
  query,
  where,
  deleteDoc,
  doc as fsDoc,
  updateDoc,
} from "firebase/firestore";
import { 
  Search, 
  Filter, 
  Users, 
  Mail, 
  Phone, 
  MapPin, 
  Calendar,
  Building,
  UserCheck,
  Plus,
  Edit,
  Trash2,
  Eye,
  Download,
  Upload
} from "lucide-react";

type Staff = {
  id: string;
  uid?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  cccd?: string;
  dob?: string;
  address?: string;
  role?: number;
  department?: string;
  position?: string;
};

export default function StaffPage() {
  const DEPARTMENT_OPTIONS = [
    "Quản lý – Hành chính",
    "Kỹ thuật – Bảo trì",
    "An ninh – Giữ xe",
    "Vệ sinh – Cảnh quan",
    "Chăm sóc cư dân (CSKH)",
    "IT / Quản trị hệ thống",
  ];
  const POSITION_OPTIONS = ["Trưởng phòng", "Nhân viên"];
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(false);

  // Search & Filter states
  const [search, setSearch] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState<string>("all");
  const [selectedPosition, setSelectedPosition] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"card" | "table">("card");
  
  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Dialog states
  const [open, setOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [viewingStaff, setViewingStaff] = useState<Staff | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    phone: "",
    cccd: "",
    dob: "",
    address: "",
    department: "",
    position: "",
  });

  const safeParseJSON = (text: string) => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  const fetchJSON = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, init);
    const text = await res.text();
    const isJSON = (res.headers.get("content-type") || "").includes("application/json");
    const data = isJSON ? safeParseJSON(text) : null;
    return { res, data, raw: text };
  };

  // ===== Load danh sách nhân viên =====
  const fetchStaff = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "users"), where("role", "==", 2));
      const snap = await getDocs(q);
      const data: Staff[] = snap.docs.map((d) => {
        const payload = d.data() as any;
        return {
          id: d.id,
          uid: payload?.uid,
          fullName: payload?.fullName || "",
          email: payload?.email || "",
          phone: payload?.phone || "",
          cccd: payload?.cccd || "",
          dob: payload?.dob || "",
          address: payload?.address || "",
          role: payload?.role,
          department: payload?.department || "",
          position: payload?.position || "",
        };
      });
      data.sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""));
      setStaffList(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaff();
  }, []);

  // ===== Get unique departments & positions =====
  const departments = useMemo(() => {
    const depts = [...new Set(staffList.map(s => s.department).filter(Boolean))];
    return depts.sort();
  }, [staffList]);

  const positions = useMemo(() => {
    const pos = [...new Set(staffList.map(s => s.position).filter(Boolean))];
    return pos.sort();
  }, [staffList]);

  // ===== Statistics =====
  const statistics = useMemo(() => {
    const totalStaff = staffList.length;
    const departmentCount = departments.length;
    const positionCount = positions.length;
    const recentJoins = staffList.filter(s => {
      if (!s.dob) return false;
      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
      return new Date(s.dob) > sixMonthsAgo;
    }).length;

    return { totalStaff, departmentCount, positionCount, recentJoins };
  }, [staffList, departments, positions]);

  // ===== Thêm nhân viên =====
  const handleAddStaff = async () => {
    if (!form.fullName.trim()) {
      alert("Vui lòng nhập họ tên");
      return;
    }
    if (!form.email.trim()) {
      alert("Vui lòng nhập email");
      return;
    }
    if (!form.department.trim()) {
      alert("Vui lòng chọn phòng ban");
      return;
    }
    if (!form.position.trim()) {
      alert("Vui lòng chọn chức vụ");
      return;
    }

    try {
      const { res, data, raw } = await fetchJSON("/api/createStaff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      if (!res.ok) {
        const msg = data?.error || `API createStaff lỗi ${res.status}. ${raw.slice(0, 200)}`;
        throw new Error(msg);
      }

      alert("Tạo nhân viên thành công! Thông tin đăng nhập đã gửi qua email.");
      setOpen(false);
      resetForm();
      fetchStaff();
    } catch (err: any) {
      alert("Lỗi: " + err.message);
    }
  };

  // ===== Cập nhật nhân viên =====
  const handleUpdateStaff = async () => {
    if (!editingStaff) return;
    if (!form.fullName.trim()) {
      alert("Vui lòng nhập họ tên");
      return;
    }
    if (!form.department.trim()) { alert("Vui lòng chọn phòng ban"); return; }
    if (!form.position.trim()) { alert("Vui lòng chọn chức vụ"); return; }

    try {
      await updateDoc(fsDoc(db, "users", editingStaff.id), {
        fullName: form.fullName,
        phone: form.phone,
        cccd: form.cccd,
        dob: form.dob,
        address: form.address,
        department: form.department,
        position: form.position,
      });

      alert("Cập nhật nhân viên thành công!");
      setOpen(false);
      setEditingStaff(null);
      resetForm();
      fetchStaff();
    } catch (err: any) {
      alert("Lỗi khi cập nhật: " + err.message);
    }
  };

  // ===== Xóa nhân viên =====
  const handleDelete = async (staff: Staff) => {
    if (!confirm(`Bạn chắc chắn muốn xóa nhân viên "${staff.fullName || ""}"?`)) return;
    try {
      if (staff.uid) {
        const { res, data, raw } = await fetchJSON("/api/deleteStaff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid: staff.uid }),
        });
        if (!res.ok) {
          const msg =
            data?.error ||
            (res.status === 404
              ? "API /api/deleteStaff chưa tồn tại (404)."
              : `API deleteStaff lỗi ${res.status}. ${raw.slice(0, 200)}`);
          console.warn("[deleteStaff] Warning:", msg);
        }
      }
      await deleteDoc(fsDoc(db, "users", staff.id));
      alert("Xóa nhân viên thành công!");
      fetchStaff();
    } catch (err: any) {
      alert("Lỗi khi xóa: " + err.message);
    }
  };

  // ===== Utility functions =====
  const resetForm = () => {
    setForm({
      fullName: "",
      email: "",
      password: "",
      phone: "",
      cccd: "",
      dob: "",
      address: "",
      department: "",
      position: "",
    });
  };

  const handleEdit = (staff: Staff) => {
    setEditingStaff(staff);
    setForm({
      fullName: staff.fullName || "",
      email: staff.email || "",
      password: "",
      phone: staff.phone || "",
      cccd: staff.cccd || "",
      dob: staff.dob || "",
      address: staff.address || "",
      department: staff.department || "",
      position: staff.position || "",
    });
    setOpen(true);
  };

  const handleViewDetail = (staff: Staff) => {
    setViewingStaff(staff);
    setDetailOpen(true);
  };

  // ===== Filtering & Search =====
  const filteredStaff = useMemo(() => {
    let result = staffList;

    // Search by name, email, phone
    if (search.trim()) {
      const keyword = search.trim().toLowerCase();
      result = result.filter(s => 
        (s.fullName || "").toLowerCase().includes(keyword) ||
        (s.email || "").toLowerCase().includes(keyword) ||
        (s.phone || "").toLowerCase().includes(keyword) ||
        (s.cccd || "").toLowerCase().includes(keyword)
      );
    }

    // Filter by department
    if (selectedDepartment !== "all") {
      result = result.filter(s => s.department === selectedDepartment);
    }

    // Filter by position
    if (selectedPosition !== "all") {
      result = result.filter(s => s.position === selectedPosition);
    }

    return result;
  }, [staffList, search, selectedDepartment, selectedPosition]);

  // ===== Pagination =====
  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / pageSize));
  const pageClamped = Math.min(page, totalPages);
  const currentData = filteredStaff.slice((pageClamped - 1) * pageSize, pageClamped * pageSize);

  useEffect(() => {
    setPage(1);
  }, [search, selectedDepartment, selectedPosition]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "-";
    try {
      return new Date(dateStr).toLocaleDateString("vi-VN");
    } catch {
      return dateStr;
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return "?";
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Quản lý nhân viên</h1>
        <div className="flex gap-2">
          <Button variant="outline" className="flex items-center gap-2">
            <Upload size={16} />
            Import
          </Button>
          <Button variant="outline" className="flex items-center gap-2">
            <Download size={16} />
            Export
          </Button>
          <Dialog open={open} onOpenChange={(v) => { 
            setOpen(v); 
            if(!v) { 
              setEditingStaff(null);
              resetForm();
            } 
          }}>
            <DialogTrigger asChild>
              <Button className="flex items-center gap-2">
                <Plus size={16} />
                Thêm nhân viên
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-white p-6 rounded-lg shadow-lg max-h-[90vh] overflow-y-auto max-w-md">
              <DialogTitle>{editingStaff ? "Sửa nhân viên" : "Thêm nhân viên mới"}</DialogTitle>
              <DialogDescription>Nhập thông tin chi tiết nhân viên</DialogDescription>

              <div className="grid gap-4 mt-4">
                <Input
                  placeholder="Họ và tên *"
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                />
                <Input
                  placeholder="Email *"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  disabled={!!editingStaff}
                />
                {!editingStaff && (
                  <Input
                    placeholder="Mật khẩu *"
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  />
                )}
                
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Số điện thoại"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  />
                  <Input
                    placeholder="CCCD"
                    value={form.cccd}
                    onChange={(e) => setForm((f) => ({ ...f, cccd: e.target.value }))}
                  />
                </div>

                <Input
                  placeholder="Ngày sinh"
                  type="date"
                  value={form.dob}
                  onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))}
                />
                
                <Input
                  placeholder="Địa chỉ"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                />
                
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={form.department}
                    onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                    className="px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Chọn phòng ban --</option>
                    {DEPARTMENT_OPTIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                  <select
                    value={form.position}
                    onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                    className="px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Chọn chức vụ --</option>
                    {POSITION_OPTIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <Button 
                  onClick={editingStaff ? handleUpdateStaff : handleAddStaff} 
                  className="w-full"
                >
                  {editingStaff ? "Lưu thay đổi" : "Tạo nhân viên"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Statistics Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-blue-50 p-4 rounded-lg">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            <span className="text-sm text-blue-600">Tổng nhân viên</span>
          </div>
          <div className="text-2xl font-bold text-blue-700">{statistics.totalStaff}</div>
        </div>
        <div className="bg-green-50 p-4 rounded-lg">
          <div className="flex items-center gap-2">
            <Building className="w-5 h-5 text-green-600" />
            <span className="text-sm text-green-600">Phòng ban</span>
          </div>
          <div className="text-2xl font-bold text-green-700">{statistics.departmentCount}</div>
        </div>
        <div className="bg-yellow-50 p-4 rounded-lg">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-yellow-600" />
            <span className="text-sm text-yellow-600">Chức vụ</span>
          </div>
          <div className="text-2xl font-bold text-yellow-700">{statistics.positionCount}</div>
        </div>
        <div className="bg-purple-50 p-4 rounded-lg">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-purple-600" />
            <span className="text-sm text-purple-600">Tuyển gần đây</span>
          </div>
          <div className="text-2xl font-bold text-purple-700">{statistics.recentJoins}</div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-lg shadow-sm border space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {/* Search */}
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              placeholder="Tìm kiếm nhân viên..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>

          {/* Department Filter */}
          <select
            value={selectedDepartment}
            onChange={(e) => setSelectedDepartment(e.target.value)}
            className="px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Tất cả phòng ban</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>

          {/* Position Filter */}
          <select
            value={selectedPosition}
            onChange={(e) => setSelectedPosition(e.target.value)}
            className="px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Tất cả chức vụ</option>
            {positions.map((pos) => (
              <option key={pos} value={pos}>{pos}</option>
            ))}
          </select>

          {/* Actions */}
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                setSelectedDepartment("all");
                setSelectedPosition("all");
              }}
              className="flex items-center gap-2"
            >
              <Filter className="w-4 h-4" />
              Reset
            </Button>
            <Button
              variant="outline"
              onClick={() => setViewMode(viewMode === "card" ? "table" : "card")}
            >
              {viewMode === "card" ? "Table" : "Cards"}
            </Button>
          </div>
        </div>

        <div className="text-sm text-gray-600">
          Hiển thị {currentData.length} trong tổng số {filteredStaff.length} nhân viên
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center items-center py-12">
          <div className="text-gray-500">Đang tải...</div>
        </div>
      ) : currentData.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <Users className="w-12 h-12 mx-auto mb-4 text-gray-300" />
          <p>Không tìm thấy nhân viên nào</p>
        </div>
      ) : viewMode === "card" ? (
        /* Card View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {currentData.map((staff) => (
            <div key={staff.id} className="bg-white border rounded-lg p-4 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="font-semibold text-blue-600">
                    {getInitials(staff.fullName)}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold truncate">{staff.fullName || "Chưa có tên"}</h3>
                  <p className="text-sm text-gray-500 truncate">{staff.position || "Chưa có chức vụ"}</p>
                  <p className="text-xs text-gray-400 truncate">{staff.department || "Chưa có phòng ban"}</p>
                </div>
              </div>

              <div className="space-y-2 text-sm text-gray-600">
                <div className="flex items-center gap-2">
                  <Mail className="w-3 h-3" />
                  <span className="truncate">{staff.email || "-"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3 h-3" />
                  <span>{staff.phone || "-"}</span>
                </div>
              </div>

              <div className="flex gap-1 mt-4">
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => handleViewDetail(staff)}
                  className="flex-1"
                >
                  <Eye size={12} />
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => handleEdit(staff)}
                >
                  <Edit size={12} />
                </Button>
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => handleDelete(staff)}
                  className="text-red-600 hover:text-red-700"
                >
                  <Trash2 size={12} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Table View */
        <div className="bg-white rounded-lg border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="p-4 text-left font-medium text-gray-700">Họ tên</th>
                  <th className="p-4 text-left font-medium text-gray-700">Email</th>
                  <th className="p-4 text-left font-medium text-gray-700">SĐT</th>
                  <th className="p-4 text-left font-medium text-gray-700">Phòng ban</th>
                  <th className="p-4 text-left font-medium text-gray-700">Chức vụ</th>
                  <th className="p-4 text-center font-medium text-gray-700">Hành động</th>
                </tr>
              </thead>
              <tbody>
                {currentData.map((staff, index) => (
                  <tr key={staff.id} className={`border-t ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-sm font-semibold text-blue-600">
                          {getInitials(staff.fullName)}
                        </div>
                        <div>
                          <div className="font-medium">{staff.fullName || "Chưa có tên"}</div>
                          <div className="text-sm text-gray-500">{staff.cccd || "-"}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-4 text-gray-600">{staff.email}</td>
                    <td className="p-4 text-gray-600">{staff.phone || "-"}</td>
                    <td className="p-4">
                      <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-full text-xs">
                        {staff.department || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs">
                        {staff.position || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex justify-center gap-1">
                        <Button 
                          size="sm" 
                          variant="outline" 
                          onClick={() => handleViewDetail(staff)}
                        >
                          <Eye size={14} />
                        </Button>
                        <Button 
                          size="sm" 
                          variant="outline" 
                          onClick={() => handleEdit(staff)}
                        >
                          <Edit size={14} />
                        </Button>
                        <Button 
                          size="sm" 
                          variant="outline" 
                          onClick={() => handleDelete(staff)}
                          className="text-red-600 hover:text-red-700"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={pageClamped <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Trước
          </Button>
          
          <div className="flex gap-1">
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              let pageNum;
              if (totalPages <= 5) {
                pageNum = i + 1;
              } else if (pageClamped <= 3) {
                pageNum = i + 1;
              } else if (pageClamped >= totalPages - 2) {
                pageNum = totalPages - 4 + i;
              } else {
                pageNum = pageClamped - 2 + i;
              }
              
              return (
                <Button
                  key={pageNum}
                  variant={pageClamped === pageNum ? "default" : "outline"}
                  size="sm"
                  onClick={() => setPage(pageNum)}
                  className="w-8 h-8"
                >
                  {pageNum}
                </Button>
              );
            })}
          </div>
          
          <Button
            variant="outline"
            size="sm"
            disabled={pageClamped >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Sau
          </Button>
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="bg-white p-6 rounded-lg shadow-lg max-h-[90vh] overflow-y-auto max-w-2xl">
          <DialogTitle>Chi tiết nhân viên</DialogTitle>
          {viewingStaff && (
            <div className="space-y-4 mt-4">
              <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="text-xl font-bold text-blue-600">
                    {getInitials(viewingStaff.fullName)}
                  </span>
                </div>
                <div>
                  <h3 className="text-xl font-semibold">{viewingStaff.fullName}</h3>
                  <p className="text-gray-600">{viewingStaff.position} - {viewingStaff.department}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Mail className="w-4 h-4 text-gray-500" />
                    <div>
                      <div className="text-sm text-gray-500">Email</div>
                      <div className="font-medium">{viewingStaff.email || "-"}</div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-3">
                    <Phone className="w-4 h-4 text-gray-500" />
                    <div>
                      <div className="text-sm text-gray-500">Số điện thoại</div>
                      <div className="font-medium">{viewingStaff.phone || "-"}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Calendar className="w-4 h-4 text-gray-500" />
                    <div>
                      <div className="text-sm text-gray-500">Ngày sinh</div>
                      <div className="font-medium">{formatDate(viewingStaff.dob)}</div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <UserCheck className="w-4 h-4 text-gray-500" />
                    <div>
                      <div className="text-sm text-gray-500">CCCD</div>
                      <div className="font-medium">{viewingStaff.cccd || "-"}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Building className="w-4 h-4 text-gray-500" />
                    <div>
                      <div className="text-sm text-gray-500">Phòng ban</div>
                      <div className="font-medium">{viewingStaff.department || "-"}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Users className="w-4 h-4 text-gray-500" />
                    <div>
                      <div className="text-sm text-gray-500">Chức vụ</div>
                      <div className="font-medium">{viewingStaff.position || "-"}</div>
                    </div>
                  </div>
                </div>
              </div>

              {viewingStaff.address && (
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-gray-500 mt-1" />
                  <div>
                    <div className="text-sm text-gray-500">Địa chỉ</div>
                    <div className="font-medium">{viewingStaff.address}</div>
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-4 border-t">
                <Button 
                  onClick={() => {
                    setDetailOpen(false);
                    handleEdit(viewingStaff);
                  }}
                  className="flex items-center gap-2"
                >
                  <Edit size={14} />
                  Chỉnh sửa
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => setDetailOpen(false)}
                >
                  Đóng
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
