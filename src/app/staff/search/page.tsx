"use client";

import { useEffect, useState } from "react";
import { db } from "@/config/firebase";
import {
  collection,
  getDocs,
  query,
  orderBy
} from "firebase/firestore";
import { Search, Eye, Users, Home, Phone, Mail, Calendar, Building, FileText, Download, RefreshCw, X } from "lucide-react";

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

export default function ApartmentLookupPage() {
  const [households, setHouseholds] = useState<Household[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedHousehold, setSelectedHousehold] = useState<Household | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // Fetch data from Firebase
  const fetchData = async () => {
    try {
      setLoading(true);
      
      // Fetch households
      const householdsQuery = query(collection(db, "households"), orderBy("apartment"));
      const householdsSnap = await getDocs(householdsQuery);
      const householdsData = householdsSnap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as Household[];

      // Fetch users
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
      alert("Có lỗi khi tải dữ liệu từ Firebase!");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Filter households
  const filteredHouseholds = households.filter(household => {
    const headUser = users.find(u => u.id === household.headId);
    const matchesSearch = searchTerm === "" || 
      household.apartment.toLowerCase().includes(searchTerm.toLowerCase()) ||
      household.block.toLowerCase().includes(searchTerm.toLowerCase()) ||
      headUser?.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      headUser?.phone.includes(searchTerm);
    const matchesFilter = filterStatus === "all" || household.status === filterStatus;
    return matchesSearch && matchesFilter;
  });

  const openDetail = (household: Household) => {
    setSelectedHousehold(household);
    setDetailModalOpen(true);
  };

  const getStatusBadge = (status: string) => {
    const statusMap = {
      active: { label: "Đang ở", color: "bg-green-100 text-green-800" },
      inactive: { label: "Tạm vắng", color: "bg-yellow-100 text-yellow-800" },
      moving: { label: "Đang chuyển", color: "bg-blue-100 text-blue-800" }
    };
    const statusInfo = statusMap[status as keyof typeof statusMap] || statusMap.active;
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusInfo.color}`}>
        {statusInfo.label}
      </span>
    );
  };

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-gradient-to-r from-blue-600 to-purple-600 rounded-lg">
                <Building className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                  Danh sách Căn hộ
                </h1>
                <p className="text-sm text-gray-500">Tra cứu thông tin căn hộ chung cư</p>
              </div>
            </div>
            <button
              onClick={fetchData}
              className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-xl transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Làm mới
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Tổng số căn hộ</p>
                <p className="text-2xl font-bold text-gray-900">{households.length}</p>
              </div>
              <div className="p-3 bg-blue-100 rounded-xl">
                <Home className="w-6 h-6 text-blue-600" />
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Căn hộ đang ở</p>
                <p className="text-2xl font-bold text-gray-900">
                  {households.filter(h => h.status === "active").length}
                </p>
              </div>
              <div className="p-3 bg-green-100 rounded-xl">
                <Users className="w-6 h-6 text-green-600" />
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Căn hộ tạm vắng</p>
                <p className="text-2xl font-bold text-gray-900">
                  {households.filter(h => h.status === "inactive").length}
                </p>
              </div>
              <div className="p-3 bg-yellow-100 rounded-xl">
                <Building className="w-6 h-6 text-yellow-600" />
              </div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-6 shadow-lg hover:shadow-xl transition-shadow">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">Kết quả tìm kiếm</p>
                <p className="text-2xl font-bold text-gray-900">{filteredHouseholds.length}</p>
              </div>
              <div className="p-3 bg-purple-100 rounded-xl">
                <FileText className="w-6 h-6 text-purple-600" />
              </div>
            </div>
          </div>
        </div>

        {/* Search and Filter */}
        <div className="bg-white rounded-2xl shadow-lg p-6 mb-8">
          <div className="flex flex-col lg:flex-row gap-4 items-center justify-between">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Tìm kiếm theo số căn hộ, block, tên chủ hộ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
              />
            </div>
            <div className="flex gap-3">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang ở</option>
                <option value="inactive">Tạm vắng</option>
                <option value="moving">Đang chuyển</option>
              </select>
            </div>
          </div>
        </div>

        {/* Apartment List */}
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredHouseholds.map((household) => {
            const headUser = users.find(u => u.id === household.headId);
            const memberCount = household.members.length;
            
            return (
              <div key={household.id} className="bg-white rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1 overflow-hidden">
                <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-4">
                  <div className="flex justify-between items-start">
                    <div className="text-white">
                      <h3 className="text-xl font-bold">Căn hộ {household.apartment}</h3>
                      <p className="text-blue-100">Tầng {household.floor} - Block {household.block}</p>
                    </div>
                    {getStatusBadge(household.status)}
                  </div>
                </div>
                
                <div className="p-6">
                  <div className="space-y-3 mb-4">
                    <div className="flex items-center text-gray-600">
                      <Home className="w-4 h-4 mr-2 text-blue-500" />
                      <span className="font-medium">{headUser?.name || "Chưa có chủ hộ"}</span>
                    </div>
                    <div className="flex items-center text-gray-600">
                      <Phone className="w-4 h-4 mr-2 text-green-500" />
                      <span>{headUser?.phone || "Chưa có SĐT"}</span>
                    </div>
                    <div className="flex items-center text-gray-600">
                      <Users className="w-4 h-4 mr-2 text-purple-500" />
                      <span>{memberCount} thành viên</span>
                    </div>
                    <div className="flex items-center text-gray-600">
                      <Building className="w-4 h-4 mr-2 text-orange-500" />
                      <span>{household.area} m²</span>
                    </div>
                    <div className="flex items-center text-gray-600">
                      <Calendar className="w-4 h-4 mr-2 text-red-500" />
                      <span>Đăng ký: {new Date(household.registrationDate).toLocaleDateString('vi-VN')}</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => openDetail(household)}
                      className="flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                      Xem chi tiết
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredHouseholds.length === 0 && (
          <div className="text-center py-12">
            <Building className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 text-lg">Không tìm thấy căn hộ nào</p>
            <p className="text-gray-400">Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc</p>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {detailModalOpen && selectedHousehold && (
        <ApartmentDetailModal
          household={selectedHousehold}
          users={users}
          onClose={() => setDetailModalOpen(false)}
        />
      )}
    </div>
  );
}

// Apartment Detail Modal Component
function ApartmentDetailModal({ household, users, onClose }: any) {
  const headUser = users.find((u: any) => u.id === household.headId);
  const memberUsers = users.filter((u: any) => 
    household.members.includes(u.id) && u.id !== household.headId
  );

  const getGenderText = (gender: string) => {
    switch (gender) {
      case 'male': return 'Nam';
      case 'female': return 'Nữ';
      default: return 'Khác';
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
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center border-b p-6">
          <div>
            <h2 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              Thông tin căn hộ {household.apartment}
            </h2>
            <p className="text-gray-600 mt-1">Tầng {household.floor} - Block {household.block}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-gray-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {/* Apartment Information */}
          <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-2xl p-6 mb-8">
            <h3 className="text-lg font-semibold mb-4 flex items-center">
              <Home className="w-5 h-5 mr-2 text-blue-600" />
              Thông tin căn hộ
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="text-center">
                <p className="text-2xl font-bold text-blue-600">{household.apartment}</p>
                <p className="text-sm text-gray-600">Căn hộ</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-purple-600">Tầng {household.floor}</p>
                <p className="text-sm text-gray-600">Tầng</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600">Block {household.block}</p>
                <p className="text-sm text-gray-600">Block</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-orange-600">{household.area}m²</p>
                <p className="text-sm text-gray-600">Diện tích</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-indigo-600">{household.members.length}</p>
                <p className="text-sm text-gray-600">Thành viên</p>
              </div>
            </div>
          </div>

          {/* Head of Household */}
          {headUser && (
            <div className="mb-8">
              <h3 className="text-lg font-semibold mb-4 flex items-center">
                <Users className="w-5 h-5 mr-2 text-blue-600" />
                Thông tin chủ hộ
              </h3>
              <div className="bg-white border border-gray-200 rounded-2xl p-6">
                <div className="flex items-center mb-4">
                  <div className="p-3 bg-blue-100 rounded-xl mr-4">
                    <Users className="w-6 h-6 text-blue-600" />
                  </div>
                  <div>
                    <h4 className="text-lg font-semibold">{headUser.name}</h4>
                    <p className="text-gray-600">Chủ hộ</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                  <div><span className="font-medium">SĐT:</span> {headUser.phone || 'Chưa có'}</div>
                  <div><span className="font-medium">Email:</span> {headUser.email || 'Chưa có'}</div>
                  <div><span className="font-medium">CCCD:</span> {headUser.citizenId || 'Chưa có'}</div>
                  <div><span className="font-medium">Tuổi:</span> {calculateAge(headUser.dateOfBirth) || 'Chưa có'}</div>
                  <div><span className="font-medium">Giới tính:</span> {getGenderText(headUser.gender)}</div>
                  <div><span className="font-medium">Nghề nghiệp:</span> {headUser.occupation || 'Chưa có'}</div>
                </div>
              </div>
            </div>
          )}

          {/* Family Members */}
          {memberUsers.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold mb-4 flex items-center">
                <Users className="w-5 h-5 mr-2 text-purple-600" />
                Thành viên gia đình ({memberUsers.length})
              </h3>
              <div className="space-y-4">
                {memberUsers.map((member: any) => (
                  <div key={member.id} className="bg-gray-50 rounded-xl p-4">
                    <div className="flex items-center mb-3">
                      <div className="p-2 bg-purple-100 rounded-lg mr-3">
                        <Users className="w-4 h-4 text-purple-600" />
                      </div>
                      <div>
                        <h4 className="font-medium">{member.name}</h4>
                        <p className="text-sm text-gray-600">{member.relationshipToHead}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                      <div><span className="font-medium">SĐT:</span> {member.phone || 'Chưa có'}</div>
                      <div><span className="font-medium">Tuổi:</span> {calculateAge(member.dateOfBirth) || 'Chưa có'}</div>
                      <div><span className="font-medium">Nghề nghiệp:</span> {member.occupation || 'Chưa có'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-6 border-t flex justify-end">
          <button 
            onClick={onClose} 
            className="bg-gray-100 hover:bg-gray-200 px-6 py-2 rounded-xl font-medium transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}