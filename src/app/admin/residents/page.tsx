"use client";

import { Key, useEffect, useState } from "react";
import { db } from "@/config/firebase";
import {
  collection,
  getDocs,
  addDoc,
  doc,
  setDoc,
  deleteDoc,
  query,
  orderBy
} from "firebase/firestore";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/config/firebase";
import { Plus, X, Edit2, Trash2, Eye, Search, Filter, Download, Upload, Users, Home, Phone, Mail, MapPin, Calendar, IdCard, User, Building } from "lucide-react";

interface Household {
  id: string;
  apartment: string;
  floor: string;
  block: string;
  headId: string;
  members: string[];
  area: number;
  registrationDate: string;
  status: "active" | "inactive" | "moving";
}

interface User {
  id: string;
  name: string;
  phone: string;
  role: "head" | "resident";
  email: string;
  householdId: string;
  citizenId: string;
  dateOfBirth: string;
  gender: "male" | "female" | "other";
  ethnicity: string;
  religion: string;
  education: string;
  occupation: string;
  workplace: string;
  permanentAddress: string;
  relationshipToHead: string;
  maritalStatus: "single" | "married" | "divorced" | "widowed";
}

export default function ResidentsPage() {
  const [households, setHouseholds] = useState<Household[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  const [apartment, setApartment] = useState("");
  const [floor, setFloor] = useState("");
  const [block, setBlock] = useState("");
  const [area, setArea] = useState(0);
  const [head, setHead] = useState<{
    name: string;
    phone: string;
    email: string;
    password: string;
    citizenId: string;
    dateOfBirth: string;
    gender: "male" | "female" | "other";
    ethnicity: string;
    religion: string;
    education: string;
    occupation: string;
    workplace: string;
    permanentAddress: string;
    maritalStatus: "single" | "married" | "divorced" | "widowed";
  }>({
    name: "",
    phone: "",
    email: "",
    password: "",
    citizenId: "",
    dateOfBirth: "",
    gender: "male",
    ethnicity: "Kinh",
    religion: "",
    education: "",
    occupation: "",
    workplace: "",
    permanentAddress: "",
    maritalStatus: "single"
  });
  const [members, setMembers] = useState<any[]>([]);

  const [selectedHousehold, setSelectedHousehold] = useState<Household | null>(null);
  const [editHousehold, setEditHousehold] = useState<Household | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      
      const householdsQuery = query(collection(db, "households"), orderBy("apartment"));
      const householdsSnap = await getDocs(householdsQuery);
      const householdsData = householdsSnap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as Household[];

      const usersQuery = query(collection(db, "users"), orderBy("name"));
      const usersSnap = await getDocs(usersQuery);
      const usersData = usersSnap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as User[];

      setHouseholds(householdsData);
      setUsers(usersData);
    } catch (error) {
      console.error("Error fetching data:", error);
      alert("Có lỗi khi tải dữ liệu!");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filteredHouseholds = households.filter(h => {
    const headUser = users.find(u => u.id === h.headId);
    const matchesSearch = h.apartment.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         headUser?.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         headUser?.phone.includes(searchTerm);
    const matchesFilter = filterStatus === "all" || h.status === filterStatus;
    return matchesSearch && matchesFilter;
  });

  const resetForm = () => {
    setApartment("");
    setFloor("");
    setBlock("");
    setArea(0);
    setHead({
      name: "",
      phone: "",
      email: "",
      password: "",
      citizenId: "",
      dateOfBirth: "",
      gender: "male",
      ethnicity: "Kinh",
      religion: "",
      education: "",
      occupation: "",
      workplace: "",
      permanentAddress: "",
      maritalStatus: "single"
    });
    setMembers([]);
    setEditHousehold(null);
  };

  const addMember = () =>
    setMembers([...members, {
      name: "",
      phone: "",
      email: "",
      citizenId: "",
      dateOfBirth: "",
      gender: "male",
      ethnicity: "Kinh",
      religion: "",
      education: "",
      occupation: "",
      workplace: "",
      permanentAddress: "",
      relationshipToHead: "",
      maritalStatus: "single"
    }]);

  const removeMember = (index: number) => {
    setMembers(members.filter((_, i) => i !== index));
  };

  const handleAdd = async () => {
    if (!apartment || !head.name || !head.phone || !head.citizenId || !head.email || !head.password) {
      alert("Vui lòng điền đầy đủ thông tin bắt buộc (Căn hộ, Tên, SĐT, CCCD, Email, Mật khẩu)!");
      return;
    }

    try {
      setLoading(true);

      const userCredential = await createUserWithEmailAndPassword(
        auth,
        head.email,
        head.password
      );
      const headId = userCredential.user.uid;

      const householdRef = await addDoc(collection(db, "households"), {
        apartment,
        floor: floor || "1",
        block: block || "A",
        headId,
        members: [headId],
        area: area || 0,
        registrationDate: new Date().toISOString().split('T')[0],
        status: "active"
      });

      await setDoc(doc(db, "users", headId), {
        name: head.name,
        phone: head.phone,
        role: "head",
        email: head.email,
        householdId: householdRef.id,
        citizenId: head.citizenId,
        dateOfBirth: head.dateOfBirth,
        gender: head.gender,
        ethnicity: head.ethnicity,
        religion: head.religion,
        education: head.education,
        occupation: head.occupation,
        workplace: head.workplace,
        permanentAddress: head.permanentAddress,
        relationshipToHead: "Chủ hộ",
        maritalStatus: head.maritalStatus
      });

      const memberIds = [headId];
      for (const member of members) {
        if (member.name && member.phone) {
          const memberRef = await addDoc(collection(db, "users"), {
            name: member.name,
            phone: member.phone,
            role: "resident",
            email: member.email || "",
            householdId: householdRef.id,
            citizenId: member.citizenId || "",
            dateOfBirth: member.dateOfBirth || "",
            gender: member.gender || "male",
            ethnicity: member.ethnicity || "Kinh",
            religion: member.religion || "",
            education: member.education || "",
            occupation: member.occupation || "",
            workplace: member.workplace || "",
            permanentAddress: member.permanentAddress || "",
            relationshipToHead: member.relationshipToHead || "",
            maritalStatus: member.maritalStatus || "single"
          });
          memberIds.push(memberRef.id);
        }
      }

      await setDoc(
        doc(db, "households", householdRef.id),
        { members: memberIds },
        { merge: true }
      );

      resetForm();
      setAddModalOpen(false);
      await fetchData();
      alert("Thêm hộ gia đình thành công!");
    } catch (error) {
      console.error("Error adding household:", error);
      if (error instanceof Error) {
        alert("Có lỗi khi thêm hộ gia đình: " + error.message);
      } else {
        alert("Có lỗi khi thêm hộ gia đình!");
      }
    } finally {
      setLoading(false);
    }
  };

  const openEdit = (household: Household) => {
    const headUser = users.find(u => u.id === household.headId);
    const memberUsers = users.filter(
      u => household.members.includes(u.id) && u.id !== household.headId
    );

    setApartment(household.apartment);
    setFloor(household.floor);
    setBlock(household.block);
    setArea(household.area);
    
    if (headUser) {
      setHead({
        name: headUser.name,
        phone: headUser.phone,
        email: headUser.email,
        password: "",
        citizenId: headUser.citizenId,
        dateOfBirth: headUser.dateOfBirth,
        gender: headUser.gender as "male" | "female" | "other",
        ethnicity: headUser.ethnicity,
        religion: headUser.religion,
        education: headUser.education,
        occupation: headUser.occupation,
        workplace: headUser.workplace,
        permanentAddress: headUser.permanentAddress,
        maritalStatus: headUser.maritalStatus
      });
    }

    setMembers(
      memberUsers.map(m => ({
        name: m.name,
        phone: m.phone,
        email: m.email,
        citizenId: m.citizenId,
        dateOfBirth: m.dateOfBirth,
        gender: m.gender,
        ethnicity: m.ethnicity,
        religion: m.religion,
        education: m.education,
        occupation: m.occupation,
        workplace: m.workplace,
        permanentAddress: m.permanentAddress,
        relationshipToHead: m.relationshipToHead,
        maritalStatus: m.maritalStatus
      }))
    );

    setEditHousehold(household);
    setEditModalOpen(true);
  };

  const handleUpdate = async () => {
    if (!editHousehold) return;

    try {
      setLoading(true);

      await setDoc(
        doc(db, "households", editHousehold.id),
        {
          apartment,
          floor,
          block,
          area
        },
        { merge: true }
      );

      await setDoc(
        doc(db, "users", editHousehold.headId),
        {
          name: head.name,
          phone: head.phone,
          email: head.email,
          citizenId: head.citizenId,
          dateOfBirth: head.dateOfBirth,
          gender: head.gender,
          ethnicity: head.ethnicity,
          religion: head.religion,
          education: head.education,
          occupation: head.occupation,
          workplace: head.workplace,
          permanentAddress: head.permanentAddress,
          maritalStatus: head.maritalStatus
        },
        { merge: true }
      );

      const currentMemberIds = editHousehold.members.filter(id => id !== editHousehold.headId);
      
      for (const memberId of currentMemberIds) {
        await deleteDoc(doc(db, "users", memberId));
      }

      const newMemberIds = [editHousehold.headId];
      for (const member of members) {
        if (member.name && member.phone) {
          const memberRef = await addDoc(collection(db, "users"), {
            name: member.name,
            phone: member.phone,
            role: "resident",
            email: member.email || "",
            householdId: editHousehold.id,
            citizenId: member.citizenId || "",
            dateOfBirth: member.dateOfBirth || "",
            gender: member.gender || "male",
            ethnicity: member.ethnicity || "Kinh",
            religion: member.religion || "",
            education: member.education || "",
            occupation: member.occupation || "",
            workplace: member.workplace || "",
            permanentAddress: member.permanentAddress || "",
            relationshipToHead: member.relationshipToHead || "",
            maritalStatus: member.maritalStatus || "single"
          });
          newMemberIds.push(memberRef.id);
        }
      }

      await setDoc(
        doc(db, "households", editHousehold.id),
        { members: newMemberIds },
        { merge: true }
      );

      setEditModalOpen(false);
      await fetchData();
      alert("Cập nhật hộ gia đình thành công!");
    } catch (error) {
      console.error("Error updating household:", error);
      if (error instanceof Error) {
        alert("Có lỗi khi cập nhật hộ gia đình: " + error.message);
      } else {
        alert("Có lỗi khi cập nhật hộ gia đình!");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (householdId: string) => {
    if (!confirm("Bạn có chắc muốn xóa hộ gia đình này? Tất cả thông tin sẽ bị xóa vĩnh viễn!")) {
      return;
    }

    try {
      setLoading(true);

      const relatedUsers = users.filter(u => u.householdId === householdId);
      for (const user of relatedUsers) {
        await deleteDoc(doc(db, "users", user.id));
      }

      await deleteDoc(doc(db, "households", householdId));

      setDetailModalOpen(false);
      await fetchData();
      alert("Xóa hộ gia đình thành công!");
    } catch (error) {
      console.error("Error deleting household:", error);
      if (error instanceof Error) {
        alert("Có lỗi khi xóa hộ gia đình: " + error.message);
      } else {
        alert("Có lỗi khi xóa hộ gia đình!");
      }
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusMap = {
      active: { label: "Đang ở", color: "bg-brand-surface text-brand-ink" },
      inactive: { label: "Tạm vắng", color: "bg-brand-surface text-brand-ink" },
      moving: { label: "Đang chuyển", color: "bg-brand-surface text-brand-ink" }
    };
    const statusInfo = statusMap[status as keyof typeof statusMap] || statusMap.active;
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${statusInfo.color}`}>
        {statusInfo.label}
      </span>
    );
  };

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2" style={{ borderColor: 'var(--brand-border)' }}></div>
    </div>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--brand-surface)' }}>
      <div className="bg-brand-surface shadow-sm border-b top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-lg" style={{ backgroundColor: 'var(--brand-surface)' }}>
                <Building className="w-6 h-6" style={{ color: 'var(--foreground)' }} />
              </div>
              <div>
                <h1 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>
                  Quản lý Hộ gia đình
                </h1>
                <p className="text-sm text-brand-muted">Quản lý thông tin cư dân chung cư</p>
              </div>
            </div>
            <button
              onClick={() => {
                resetForm();
                setAddModalOpen(true);
              }}
              className="flex items-center gap-2 px-6 py-3 rounded-xl shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200"
              style={{ backgroundColor: 'var(--brand-action)', color: 'var(--brand-action-foreground)' }}
            >
              <Plus className="w-5 h-5" />
              Thêm hộ gia đình
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-brand-surface rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-brand-muted mb-1">Tổng số hộ</p>
                <p className="text-2xl font-bold text-brand-ink">{households.length}</p>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--brand-surface)' }}>
                <Home className="w-6 h-6" style={{ color: 'var(--foreground)' }} />
              </div>
            </div>
          </div>
          <div className="bg-brand-surface rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-brand-muted mb-1">Tổng cư dân</p>
                <p className="text-2xl font-bold text-brand-ink">{users.length}</p>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--brand-surface)' }}>
                <Users className="w-6 h-6" style={{ color: 'var(--foreground)' }} />
              </div>
            </div>
          </div>
          <div className="bg-brand-surface rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-brand-muted mb-1">Hộ đang ở</p>
                <p className="text-2xl font-bold text-brand-ink">
                  {households.filter(h => h.status === "active").length}
                </p>
              </div>
              <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--brand-surface)' }}>
                <Building className="w-6 h-6" style={{ color: 'var(--foreground)' }} />
              </div>
            </div>
          </div>
        </div>

        <div className="bg-brand-surface rounded-2xl shadow-lg p-6 mb-8">
          <div className="flex flex-col lg:flex-row gap-4 items-center justify-between">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-brand-muted w-5 h-5" />
              <input
                type="text"
                placeholder="Tìm kiếm theo căn hộ, tên chủ hộ, số điện thoại..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-3 border border-brand rounded-xl focus:ring-2 focus:border-transparent transition-all"
                style={{ '--tw-ring-color': 'var(--ring)' } as any}
              />
            </div>
            <div className="flex gap-3">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-4 py-3 border border-brand rounded-xl focus:ring-2 focus:border-transparent"
                style={{ '--tw-ring-color': 'var(--ring)' } as any}
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang ở</option>
                <option value="inactive">Tạm vắng</option>
                <option value="moving">Đang chuyển</option>
              </select>
              <button
                className="flex items-center gap-2 px-4 py-3 bg-brand-surface rounded-xl hover:bg-brand-surface transition-colors"
                onClick={() => alert("Chức năng xuất Excel đang được phát triển.")}
              >
                <Download className="w-4 h-4" />
                Xuất Excel
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {filteredHouseholds.map((h) => {
            const headUser = users.find(u => u.id === h.headId);
            const memberCount = h.members.length;
            return (
              <div key={h.id} className="bg-brand-surface rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 overflow-hidden flex">
                <div className="p-6 flex items-center" style={{ backgroundColor: 'var(--brand-surface)', minWidth: '200px' }}>
                  <div>
                    <h3 className="text-xl font-bold" style={{ color: 'var(--foreground)' }}>Căn hộ {h.apartment}</h3>
                    <p className="text-brand-muted">Tầng {h.floor} - Tòa {h.block}</p>
                  </div>
                </div>
                
                <div className="flex-1 p-6 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {getStatusBadge(h.status)}
                  </div>
                  
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setSelectedHousehold(h);
                        setDetailModalOpen(true);
                      }}
                      className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all shadow-sm hover:shadow-md"
                      style={{ backgroundColor: 'var(--brand-action)', color: 'var(--brand-action-foreground)' }}
                    >
                      <Eye className="w-4 h-4" />
                      Chi tiết
                    </button>
                    <button
                      onClick={() => openEdit(h)}
                      className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all shadow-sm hover:shadow-md"
                      style={{ backgroundColor: 'var(--brand-action)', color: 'var(--brand-action-foreground)' }}
                    >
                      <Edit2 className="w-4 h-4" />
                      Sửa
                    </button>
                    <button
                      onClick={() => handleDelete(h.id)}
                      className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg transition-all shadow-sm hover:shadow-md"
                      style={{ backgroundColor: 'var(--brand-action)', color: 'var(--brand-action-foreground)' }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredHouseholds.length === 0 && (
          <div className="text-center py-12">
            <Building className="w-16 h-16 text-brand-muted mx-auto mb-4" />
            <p className="text-brand-muted text-lg">Không tìm thấy hộ gia đình nào</p>
            <p className="text-brand-muted">Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc</p>
          </div>
        )}
      </div>

      {addModalOpen && (
        <AddEditModal
          title="Thêm hộ gia đình mới"
          onClose={() => setAddModalOpen(false)}
          onSave={handleAdd}
          apartment={apartment}
          setApartment={setApartment}
          floor={floor}
          setFloor={setFloor}
          block={block}
          setBlock={setBlock}
          area={area}
          setArea={setArea}
          head={head}
          setHead={setHead}
          members={members}
          setMembers={setMembers}
          addMember={addMember}
          removeMember={removeMember}
          isEdit={false}
          loading={loading}
        />
      )}

      {editModalOpen && (
        <AddEditModal
          title="Chỉnh sửa hộ gia đình"
          onClose={() => setEditModalOpen(false)}
          onSave={handleUpdate}
          apartment={apartment}
          setApartment={setApartment}
          floor={floor}
          setFloor={setFloor}
          block={block}
          setBlock={setBlock}
          area={area}
          setArea={setArea}
          head={head}
          setHead={setHead}
          members={members}
          setMembers={setMembers}
          addMember={addMember}
          removeMember={removeMember}
          isEdit={true}
          loading={loading}
        />
      )}

      {detailModalOpen && selectedHousehold && (
        <DetailModal
          household={selectedHousehold}
          users={users}
          onClose={() => setDetailModalOpen(false)}
          onDelete={() => handleDelete(selectedHousehold.id)}
        />
      )}
    </div>
  );
}

function AddEditModal({ title, onClose, onSave, apartment, setApartment, floor, setFloor, block, setBlock, area, setArea, head, setHead, members, setMembers, addMember, removeMember, isEdit, loading }: any) {
  const [activeTab, setActiveTab] = useState("apartment");

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-brand-surface rounded-3xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center border-b p-6">
          <h2 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>{title}</h2>
          <button onClick={onClose} className="p-2 hover:bg-brand-surface rounded-full transition-colors">
            <X className="w-6 h-6 text-brand-muted" />
          </button>
        </div>

        <div className="border-b px-6">
          <div className="flex space-x-6">
            <button
              onClick={() => setActiveTab("apartment")}
              className={`py-3 border-b-2 transition-colors ${
                activeTab === "apartment" ? "font-medium" : "border-transparent text-brand-muted"
              }`}
              style={activeTab === "apartment" ? { borderColor: 'var(--brand-border)', color: 'var(--foreground)' } : {}}
            >
              Thông tin căn hộ
            </button>
            <button
              onClick={() => setActiveTab("head")}
              className={`py-3 border-b-2 transition-colors ${
                activeTab === "head" ? "font-medium" : "border-transparent text-brand-muted"
              }`}
              style={activeTab === "head" ? { borderColor: 'var(--brand-border)', color: 'var(--foreground)' } : {}}
            >
              Chủ hộ
            </button>
            <button
              onClick={() => setActiveTab("members")}
              className={`py-3 border-b-2 transition-colors ${
                activeTab === "members" ? "font-medium" : "border-transparent text-brand-muted"
              }`}
              style={activeTab === "members" ? { borderColor: 'var(--brand-border)', color: 'var(--foreground)' } : {}}
            >
              Thành viên
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === "apartment" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-brand-ink mb-2">
                    Số căn hộ <span className="text-brand-ink">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="VD: A101"
                    value={apartment}
                    onChange={(e) => setApartment(e.target.value)}
                    className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-brand-ink mb-2">Tầng</label>
                  <input
                    type="text"
                    placeholder="VD: 10"
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-brand-ink mb-2">Block</label>
                  <input
                    type="text"
                    placeholder="VD: A"
                    value={block}
                    onChange={(e) => setBlock(e.target.value)}
                    className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-brand-ink mb-2">Diện tích (m²)</label>
                <input
                  type="number"
                  placeholder="VD: 65"
                  value={area}
                  onChange={(e) => setArea(Number(e.target.value))}
                  className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
                />
              </div>
            </div>
          )}

          {activeTab === "head" && (
            <PersonForm person={head} setPerson={setHead} isHead={true} showPassword={!isEdit} />
          )}

          {activeTab === "members" && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-medium">Thành viên gia đình</h3>
                <button
                  onClick={addMember}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl transition-all shadow-sm hover:shadow-md"
                  style={{ backgroundColor: 'var(--brand-action)', color: 'var(--brand-action-foreground)' }}
                >
                  <Plus className="w-4 h-4" />
                  Thêm thành viên
                </button>
              </div>
              
              {members.map((member: any, index: number) => (
                <div key={index} className="border border-brand rounded-2xl p-6 relative">
                  <button
                    onClick={() => removeMember(index)}
                    className="absolute top-4 right-4 p-2 text-brand-ink hover:bg-brand-surface rounded-full transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <h4 className="text-md font-medium mb-4">Thành viên {index + 1}</h4>
                  <PersonForm
                    person={member}
                    setPerson={(newPerson: any) => {
                      const newMembers = [...members];
                      newMembers[index] = newPerson;
                      setMembers(newMembers);
                    }}
                    isHead={false}
                    showPassword={false}
                  />
                </div>
              ))}
              
              {members.length === 0 && (
                <div className="text-center py-8 text-brand-muted">
                  <Users className="w-12 h-12 mx-auto mb-3 text-brand-muted" />
                  <p>Chưa có thành viên nào</p>
                  <p className="text-sm">Nhấn "Thêm thành viên" để bắt đầu</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-3 border-t p-6">
          <button
            onClick={onClose}
            className="flex-1 bg-brand-surface hover:bg-brand-surface py-3 rounded-xl font-medium transition-colors"
            disabled={loading}
          >
            Hủy
          </button>
          <button
            onClick={onSave}
            disabled={loading}
            className="flex-1 py-3 rounded-xl font-medium hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ backgroundColor: 'var(--brand-action)', color: 'var(--brand-action-foreground)' }}
          >
            {loading ? (
              <div className="flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Đang xử lý...
              </div>
            ) : (
              isEdit ? "Cập nhật" : "Thêm mới"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function PersonForm({ person, setPerson, isHead, showPassword = false }: any) {
  const relationshipOptions = [
    "Vợ", "Chồng", "Con", "Cha", "Mẹ", "Anh", "Chị", "Em", "Ông", "Bà", "Cháu", "Họ hàng", "Khác"
  ];

  const ethnicityOptions = [
    "Kinh", "Tày", "Thái", "Hoa", "Khmer", "Mường", "Nùng", "H'Mông", "Dao", "Gia Rai", "Ngái", "Ê Đê", "Ba Na", "Sán Chay", "Chăm", "Khác"
  ];

  const educationOptions = [
    "Tiểu học", "THCS", "THPT", "Trung cấp", "Cao đẳng", "Đại học", "Thạc sĩ", "Tiến sĩ", "Khác"
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">
          Họ và tên <span className="text-brand-ink">*</span>
        </label>
        <input
          type="text"
          placeholder="VD: Nguyễn Văn An"
          value={person.name}
          onChange={(e) => setPerson({ ...person, name: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">
          Số điện thoại <span className="text-brand-ink">*</span>
        </label>
        <input
          type="tel"
          placeholder="VD: 0901234567"
          value={person.phone}
          onChange={(e) => setPerson({ ...person, phone: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">
          Email {isHead && <span className="text-brand-ink">*</span>}
        </label>
        <input
          type="email"
          placeholder="example@gmail.com"
          value={person.email}
          onChange={(e) => setPerson({ ...person, email: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      {showPassword && (
        <div>
          <label className="block text-sm font-medium text-brand-ink mb-2">
            Mật khẩu <span className="text-brand-ink">*</span>
          </label>
          <input
            type="password"
            placeholder="Nhập mật khẩu (ít nhất 6 ký tự)"
            value={person.password}
            onChange={(e) => setPerson({ ...person, password: e.target.value })}
            className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
          />
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">
          Số CCCD <span className="text-brand-ink">*</span>
        </label>
        <input
          type="text"
          placeholder="VD: 001234567890"
          value={person.citizenId}
          onChange={(e) => setPerson({ ...person, citizenId: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Ngày sinh</label>
        <input
          type="date"
          value={person.dateOfBirth}
          onChange={(e) => setPerson({ ...person, dateOfBirth: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Giới tính</label>
        <select
          value={person.gender}
          onChange={(e) => setPerson({ ...person, gender: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        >
          <option value="male">Nam</option>
          <option value="female">Nữ</option>
          <option value="other">Khác</option>
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Dân tộc</label>
        <select
          value={person.ethnicity}
          onChange={(e) => setPerson({ ...person, ethnicity: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        >
          {ethnicityOptions.map(option => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Tôn giáo</label>
        <input
          type="text"
          placeholder="VD: Phật giáo, Thiên chúa giáo, Không"
          value={person.religion}
          onChange={(e) => setPerson({ ...person, religion: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Trình độ học vấn</label>
        <select
          value={person.education}
          onChange={(e) => setPerson({ ...person, education: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        >
          <option value="">Chọn trình độ</option>
          {educationOptions.map(option => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Nghề nghiệp</label>
        <input
          type="text"
          placeholder="VD: Kỹ sư, Giáo viên, Bác sĩ"
          value={person.occupation}
          onChange={(e) => setPerson({ ...person, occupation: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Nơi làm việc</label>
        <input
          type="text"
          placeholder="VD: Công ty TNHH ABC"
          value={person.workplace}
          onChange={(e) => setPerson({ ...person, workplace: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-brand-ink mb-2">Tình trạng hôn nhân</label>
        <select
          value={person.maritalStatus}
          onChange={(e) => setPerson({ ...person, maritalStatus: e.target.value })}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        >
          <option value="single">Độc thân</option>
          <option value="married">Đã kết hôn</option>
          <option value="divorced">Đã ly hôn</option>
          <option value="widowed">Góa</option>
        </select>
      </div>

      {!isHead && (
        <div>
          <label className="block text-sm font-medium text-brand-ink mb-2">Quan hệ với chủ hộ</label>
          <select
            value={person.relationshipToHead}
            onChange={(e) => setPerson({ ...person, relationshipToHead: e.target.value })}
            className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
          >
            <option value="">Chọn quan hệ</option>
            {relationshipOptions.map(option => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </div>
      )}

      <div className="md:col-span-2">
        <label className="block text-sm font-medium text-brand-ink mb-2">Địa chỉ thường trú</label>
        <textarea
          placeholder="VD: 123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM"
          value={person.permanentAddress}
          onChange={(e) => setPerson({ ...person, permanentAddress: e.target.value })}
          rows={3}
          className="w-full border border-brand rounded-xl p-3 focus:ring-2 focus:border-transparent transition-all"
        />
      </div>
    </div>
  );
}

function DetailModal({ household, users, onClose, onDelete }: any) {
  const headUser = users.find((u: any) => u.id === household.headId);
  const memberUsers = users.filter((u: any) => 
    household.members.includes(u.id) && u.id !== household.headId
  );

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-brand-surface rounded-3xl shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center border-b p-6">
          <div>
            <h2 className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>
              Chi tiết hộ gia đình
            </h2>
            <p className="text-brand-muted mt-1">Căn hộ {household.apartment}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-brand-surface rounded-full transition-colors">
            <X className="w-6 h-6 text-brand-muted" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="rounded-2xl p-6 mb-8" style={{ backgroundColor: 'var(--brand-surface)' }}>
            <h3 className="text-lg font-semibold mb-4 flex items-center">
              <Home className="w-5 h-5 mr-2" style={{ color: 'var(--foreground)' }} />
              Thông tin căn hộ
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="text-center">
                <p className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>{household.apartment}</p>
                <p className="text-sm text-brand-muted">Căn hộ</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>Tầng {household.floor}</p>
                <p className="text-sm text-brand-muted">Tầng</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>Block {household.block}</p>
                <p className="text-sm text-brand-muted">Block</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>{household.area}m²</p>
                <p className="text-sm text-brand-muted">Diện tích</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold" style={{ color: 'var(--foreground)' }}>{household.members.length}</p>
                <p className="text-sm text-brand-muted">Thành viên</p>
              </div>
            </div>
          </div>

          {headUser && (
            <div className="mb-8">
              <h3 className="text-lg font-semibold mb-4 flex items-center">
                <User className="w-5 h-5 mr-2" style={{ color: 'var(--foreground)' }} />
                Thông tin chủ hộ
              </h3>
              <div className="bg-brand-surface border border-brand rounded-2xl p-6">
                <PersonDetailCard person={headUser} isHead={true} />
              </div>
            </div>
          )}

          {memberUsers.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold mb-4 flex items-center">
                <Users className="w-5 h-5 mr-2" style={{ color: 'var(--foreground)' }} />
                Thành viên gia đình ({memberUsers.length})
              </h3>
              <div className="space-y-4">
                {memberUsers.map((member: any) => (
                  <div key={member.id} className="bg-brand-surface border border-brand rounded-2xl p-6">
                    <PersonDetailCard person={member} isHead={false} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-6 border-t flex justify-between">
          <div className="flex gap-2">
            <button
              onClick={() => alert("Tính năng xuất PDF đang được phát triển!")}
              className="flex items-center gap-2 bg-brand-surface hover:bg-brand-surface text-brand-ink px-4 py-2 rounded-xl transition-colors"
            >
              <Download className="w-4 h-4" />
              Xuất PDF
            </button>
            <button
              onClick={onDelete}
              className="flex items-center gap-2 bg-brand-surface hover:bg-brand-surface text-brand-ink px-4 py-2 rounded-xl transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Xóa hộ
            </button>
          </div>
          <button onClick={onClose} className="bg-brand-surface hover:bg-brand-surface px-6 py-2 rounded-xl font-medium transition-colors">
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

function PersonDetailCard({ person, isHead }: { person: any, isHead: boolean }) {
  const getGenderText = (gender: string) => {
    switch (gender) {
      case 'male': return 'Nam';
      case 'female': return 'Nữ';
      default: return 'Khác';
    }
  };

  const getMaritalStatusText = (status: string) => {
    switch (status) {
      case 'single': return 'Độc thân';
      case 'married': return 'Đã kết hôn';
      case 'divorced': return 'Đã ly hôn';
      case 'widowed': return 'Góa';
      default: return 'Không xác định';
    }
  };

  const calculateAge = (dateOfBirth: string) => {
    if (!dateOfBirth) return '';
    const today = new Date();
    const birthDate = new Date(dateOfBirth);
    const age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      return age - 1;
    }
    return age;
  };

  return (
    <div>
      <div className="flex items-center mb-4">
        <div className="p-3 rounded-xl mr-4" style={{ backgroundColor: 'var(--brand-surface)' }}>
          <User className="w-6 h-6" style={{ color: 'var(--foreground)' }} />
        </div>
        <div>
          <h4 className="text-lg font-semibold">{person.name}</h4>
          <p className="text-brand-muted">{isHead ? 'Chủ hộ' : person.relationshipToHead}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="space-y-3">
          <div className="flex items-center text-sm">
            <IdCard className="w-4 h-4 mr-2 text-brand-muted" />
            <span className="font-medium">CCCD:</span>
            <span className="ml-2">{person.citizenId || 'Chưa có'}</span>
          </div>
          <div className="flex items-center text-sm">
            <Phone className="w-4 h-4 mr-2 text-brand-muted" />
            <span className="font-medium">SĐT:</span>
            <span className="ml-2">{person.phone || 'Chưa có'}</span>
          </div>
          <div className="flex items-center text-sm">
            <Mail className="w-4 h-4 mr-2 text-brand-muted" />
            <span className="font-medium">Email:</span>
            <span className="ml-2 break-all">{person.email || 'Chưa có'}</span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center text-sm">
            <Calendar className="w-4 h-4 mr-2 text-brand-muted" />
            <span className="font-medium">Ngày sinh:</span>
            <span className="ml-2">
              {person.dateOfBirth 
                ? `${new Date(person.dateOfBirth).toLocaleDateString('vi-VN')} (${calculateAge(person.dateOfBirth)} tuổi)`
                : 'Chưa có'
              }
            </span>
          </div>
          <div className="flex items-center text-sm">
            <span className="font-medium">Giới tính:</span>
            <span className="ml-2">{getGenderText(person.gender)}</span>
          </div>
          <div className="flex items-center text-sm">
            <span className="font-medium">Dân tộc:</span>
            <span className="ml-2">{person.ethnicity || 'Chưa có'}</span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center text-sm">
            <span className="font-medium">Tôn giáo:</span>
            <span className="ml-2">{person.religion || 'Chưa có'}</span>
          </div>
          <div className="flex items-center text-sm">
            <span className="font-medium">Học vấn:</span>
            <span className="ml-2">{person.education || 'Chưa có'}</span>
          </div>
          <div className="flex items-center text-sm">
            <span className="font-medium">Hôn nhân:</span>
            <span className="ml-2">{getMaritalStatusText(person.maritalStatus)}</span>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <div className="text-sm">
          <span className="font-medium">Nghề nghiệp:</span>
          <span className="ml-2">{person.occupation || 'Chưa có'}</span>
        </div>
        <div className="text-sm">
          <span className="font-medium">Nơi làm việc:</span>
          <span className="ml-2">{person.workplace || 'Chưa có'}</span>
        </div>
        <div className="text-sm">
          <span className="font-medium">Địa chỉ thường trú:</span>
          <span className="ml-2">{person.permanentAddress || 'Chưa có'}</span>
        </div>
      </div>
    </div>
  );
}
