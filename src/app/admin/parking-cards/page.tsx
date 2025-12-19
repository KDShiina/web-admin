"use client";
import { useState, useEffect } from "react";
import {
  collection,
  getDocs,
  getDoc,
  doc,
  updateDoc,
  addDoc,
  deleteDoc,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { 
  Car, 
  Bike, 
  Plus, 
  Edit3, 
  Trash2, 
  ArrowLeft, 
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Calendar,
  Clock,
  Building,
  User,
  CreditCard,
  AlertTriangle
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";

// Định nghĩa kiểu dữ liệu
interface User {
  id: string;
  name: string;
}

interface Household {
  id: string;
  apartment: string;
  headId: string;
  ownerName?: string;
  ownerId?: string;
}

interface Vehicle {
  plateNumber: string;
  vehicleType: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status: string;
}

interface ParkingCard {
  id: string;
  apartment: string;
  ownerId: string;
  ownerName: string;
  status: string;
  vehicles: Vehicle[];
  householdId?: string;
}

export default function ParkingCardsPage() {
  const [cards, setCards] = useState<ParkingCard[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [selectedCard, setSelectedCard] = useState<ParkingCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [openAddCard, setOpenAddCard] = useState(false);
  const [openEditCard, setOpenEditCard] = useState(false);
  const [openAddVehicle, setOpenAddVehicle] = useState(false);

  const [formCard, setFormCard] = useState<Partial<ParkingCard>>({
    apartment: "",
    ownerId: "",
    ownerName: "",
    status: "active",
  });

  const [formVehicle, setFormVehicle] = useState<Partial<Vehicle>>({
    plateNumber: "",
    vehicleType: "motorbike",
  });

  // Filter cards based on search and status
  const filteredCards = cards.filter(card => {
    const matchSearch = card.apartment.toLowerCase().includes(searchTerm.toLowerCase()) ||
                       card.ownerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                       card.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchStatus = statusFilter === "all" || card.status === statusFilter;
    return matchSearch && matchStatus;
  });

  // Hàm fetch cards từ Firestore
  const fetchCards = async () => {
    const snapshot = await getDocs(collection(db, "parkingCards"));

    const cardsWithOwner = await Promise.all(
      snapshot.docs.map(async (docSnap) => {
        const data = docSnap.data();
        const householdId = data.householdId;

        let apartment = "";
        let ownerName = "";
        let ownerId = "";

        if (householdId) {
          const householdRef = doc(db, "households", householdId);
          const householdSnap = await getDoc(householdRef);

          if (householdSnap.exists()) {
            const householdData = householdSnap.data();
            apartment = householdData.apartment;

            if (householdData.headId) {
              ownerId = householdData.headId;

              const userRef = doc(db, "users", ownerId);
              const userSnap = await getDoc(userRef);

              if (userSnap.exists()) {
                const userData = userSnap.data();
                ownerName = userData.name;
              }
            }
          }
        }

        return {
          id: docSnap.id,
          apartment,
          ownerId,
          ownerName,
          status: data.status ?? "active",
          vehicles: data.vehicles ?? [],
          householdId,
        } as ParkingCard;
      })
    );

    setCards(cardsWithOwner);
  };

  useEffect(() => {
    fetchCards();
  }, []);

  useEffect(() => {
    const fetchHouseholds = async () => {
      const householdSnap = await getDocs(collection(db, "households"));
      const usersSnap = await getDocs(collection(db, "users"));

      const users: User[] = usersSnap.docs.map(
        (docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<User, "id">) }) as User
      );

      const householdsData: Household[] = householdSnap.docs.map((docSnap) => {
        const h = { id: docSnap.id, ...(docSnap.data() as Omit<Household, "id">) };
        const head = users.find((c) => c.id === h.headId);
        return {
          ...h,
          ownerName: head?.name || "Chưa xác định",
          ownerId: head?.id || "",
        };
      });

      setHouseholds(householdsData);
    };
    fetchHouseholds();
  }, []);

  const handleAddCard = async () => {
    if (!formCard.apartment) {
      alert("Vui lòng chọn căn hộ");
      return;
    }

    const existingCard = cards.find(c => c.apartment === formCard.apartment);
    if (existingCard) {
      alert("Căn hộ này đã có thẻ gửi xe");
      return;
    }

    setLoading(true);
    try {
      const selectedHousehold = households.find(h => h.apartment === formCard.apartment);
      
      const docRef = await addDoc(collection(db, "parkingCards"), { 
        householdId: selectedHousehold?.id,
        status: formCard.status,
        vehicles: [] 
      });

      const newCard: ParkingCard = {
        id: docRef.id,
        apartment: formCard.apartment || "",
        ownerId: formCard.ownerId || "",
        ownerName: formCard.ownerName || "",
        status: formCard.status || "active",
        vehicles: [],
        householdId: selectedHousehold?.id,
      };

      setCards(prev => [...prev, newCard]);
      setOpenAddCard(false);
      setFormCard({ apartment: "", ownerId: "", ownerName: "", status: "active" });
    } catch (error) {
      console.error("Lỗi khi thêm thẻ:", error);
      alert("Có lỗi xảy ra khi thêm thẻ");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateCard = async () => {
    if (!selectedCard || !formCard.apartment) return;
    
    setLoading(true);
    try {
      const selectedHousehold = households.find(h => h.apartment === formCard.apartment);
      
      await updateDoc(doc(db, "parkingCards", selectedCard.id), {
        householdId: selectedHousehold?.id,
        status: formCard.status,
      });

      setCards(prev => prev.map(card => 
        card.id === selectedCard.id 
          ? {
              ...card,
              apartment: formCard.apartment || "",
              ownerId: formCard.ownerId || "",
              ownerName: formCard.ownerName || "",
              status: formCard.status || "active",
              householdId: selectedHousehold?.id,
            }
          : card
      ));

      setSelectedCard(prev => prev ? {
        ...prev,
        apartment: formCard.apartment || "",
        ownerId: formCard.ownerId || "",
        ownerName: formCard.ownerName || "",
        status: formCard.status || "active",
        householdId: selectedHousehold?.id,
      } : null);

      setOpenEditCard(false);
    } catch (error) {
      console.error("Lỗi khi cập nhật thẻ:", error);
      alert("Có lỗi xảy ra khi cập nhật thẻ");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCard = async (id: string) => {
    if (!confirm("Bạn có chắc muốn xóa thẻ này?")) return;
    
    setLoading(true);
    try {
      await deleteDoc(doc(db, "parkingCards", id));
      setCards(prev => prev.filter(card => card.id !== id));
      
      if (selectedCard?.id === id) {
        setSelectedCard(null);
      }
    } catch (error) {
      console.error("Lỗi khi xóa thẻ:", error);
      alert("Có lỗi xảy ra khi xóa thẻ");
    } finally {
      setLoading(false);
    }
  };

  const isPlateNumberExists = (plateNumber: string, cardId?: string): boolean => {
    if (selectedCard && selectedCard.vehicles.some(v => v.plateNumber === plateNumber)) {
      return true;
    }
    
    return cards.some(card => {
      if (cardId && card.id === cardId) return false;
      return card.vehicles.some(v => v.plateNumber === plateNumber);
    });
  };

  const handleAddVehicle = async () => {
    if (!selectedCard || !formVehicle.plateNumber?.trim()) {
      alert("Vui lòng nhập biển số xe");
      return;
    }

    if (isPlateNumberExists(formVehicle.plateNumber.trim())) {
      alert("Biển số xe này đã được đăng ký");
      return;
    }
    
    setLoading(true);
    try {
      const newVehicle: Vehicle = {
        plateNumber: formVehicle.plateNumber.trim(),
        vehicleType: formVehicle.vehicleType || "motorbike",
        checkIn: null,
        checkOut: null,
        status: "registered",
      };

      const updatedVehicles = [...(selectedCard.vehicles || []), newVehicle];
      
      await updateDoc(doc(db, "parkingCards", selectedCard.id), {
        vehicles: updatedVehicles,
      });

      setCards(prev => prev.map(card => 
        card.id === selectedCard.id 
          ? { ...card, vehicles: updatedVehicles }
          : card
      ));

      setSelectedCard(prev => prev ? {
        ...prev,
        vehicles: updatedVehicles
      } : null);

      setOpenAddVehicle(false);
      setFormVehicle({ plateNumber: "", vehicleType: "motorbike" });
    } catch (error) {
      console.error("Lỗi khi thêm xe:", error);
      alert("Có lỗi xảy ra khi thêm xe");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteVehicle = async (plateNumber: string) => {
    if (!selectedCard || !confirm("Bạn có chắc muốn xóa xe này?")) return;
    
    setLoading(true);
    try {
      const updatedVehicles = selectedCard.vehicles.filter(
        (v) => v.plateNumber !== plateNumber
      );
      
      await updateDoc(doc(db, "parkingCards", selectedCard.id), {
        vehicles: updatedVehicles,
      });

      setCards(prev => prev.map(card => 
        card.id === selectedCard.id 
          ? { ...card, vehicles: updatedVehicles }
          : card
      ));

      setSelectedCard(prev => prev ? {
        ...prev,
        vehicles: updatedVehicles
      } : null);
    } catch (error) {
      console.error("Lỗi khi xóa xe:", error);
      alert("Có lỗi xảy ra khi xóa xe");
    } finally {
      setLoading(false);
    }
  };

  const getVehicleIcon = (type: string) => {
    switch (type) {
      case "car": return <Car className="w-5 h-5" />;
      case "motorbike": return <Bike className="w-5 h-5" />;
      default: return <Bike className="w-5 h-5" />;
    }
  };

  const getStatusBadge = (status: string, isCard = true) => {
    if (isCard) {
      return status === "active" ? (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-brand-surface text-brand-ink">
          <CheckCircle className="w-3 h-3" />
          Hoạt động
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-brand-surface text-brand-ink">
          <XCircle className="w-3 h-3" />
          Tạm dừng
        </span>
      );
    } else {
      switch (status) {
        case "registered":
          return (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-brand-surface text-brand-ink">
              <CreditCard className="w-3 h-3" />
              Đã đăng ký
            </span>
          );
        case "parked":
          return (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-brand-surface text-brand-ink">
              <CheckCircle className="w-3 h-3" />
              Đang gửi
            </span>
          );
        default:
          return (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-brand-surface text-brand-ink">
              {status}
            </span>
          );
      }
    }
  };

  return (
    <div className="min-h-screen bg-brand-surface">
      {/* Loading Overlay */}
      {loading && (
        <div className="fixed inset-0 bg-black/20 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-brand-surface rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-brand border-t-transparent"></div>
              <span className="text-brand-ink font-medium">Đang xử lý...</span>
            </div>
          </div>
        </div>
      )}

      <div className="p-6 max-w-7xl mx-auto">
        {!selectedCard ? (
          <>
            {/* Header */}
            <div className="bg-brand-surface rounded-2xl shadow-lg p-6 mb-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h1 className="text-3xl font-bold text-brand-ink mb-2">Quản lý thẻ gửi xe</h1>
                  <p className="text-brand-muted">Quản lý thẻ gửi xe và phương tiện của cư dân</p>
                </div>
                <Button 
                  onClick={() => setOpenAddCard(true)}
                  disabled={loading}
                  className="bg-[var(--brand-action)] hover:opacity-90 text-white px-6 py-3 rounded-xl shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Thêm thẻ mới
                </Button>
              </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
              <div className="bg-brand-surface rounded-2xl p-6 shadow-lg">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-brand-surface rounded-xl">
                    <CreditCard className="w-6 h-6 text-brand-ink" />
                  </div>
                  <div>
                    <p className="text-sm text-brand-muted">Tổng thẻ</p>
                    <p className="text-2xl font-bold text-brand-ink">{cards.length}</p>
                  </div>
                </div>
              </div>
              <div className="bg-brand-surface rounded-2xl p-6 shadow-lg">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-brand-surface rounded-xl">
                    <CheckCircle className="w-6 h-6 text-brand-ink" />
                  </div>
                  <div>
                    <p className="text-sm text-brand-muted">Đang hoạt động</p>
                    <p className="text-2xl font-bold text-brand-ink">
                      {cards.filter(c => c.status === "active").length}
                    </p>
                  </div>
                </div>
              </div>
              <div className="bg-brand-surface rounded-2xl p-6 shadow-lg">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-brand-surface rounded-xl">
                    <Car className="w-6 h-6 text-brand-ink" />
                  </div>
                  <div>
                    <p className="text-sm text-brand-muted">Tổng phương tiện</p>
                    <p className="text-2xl font-bold text-brand-ink">
                      {cards.reduce((sum, card) => sum + (card.vehicles?.length || 0), 0)}
                    </p>
                  </div>
                </div>
              </div>
              <div className="bg-brand-surface rounded-2xl p-6 shadow-lg">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-brand-surface rounded-xl">
                    <XCircle className="w-6 h-6 text-brand-ink" />
                  </div>
                  <div>
                    <p className="text-sm text-brand-muted">Tạm dừng</p>
                    <p className="text-2xl font-bold text-brand-ink">
                      {cards.filter(c => c.status === "inactive").length}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Search and Filter */}
            <div className="bg-brand-surface rounded-2xl shadow-lg p-6 mb-6">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-3 w-5 h-5 text-brand-muted" />
                  <Input
                    placeholder="Tìm kiếm theo căn hộ, chủ hộ, mã thẻ..."
                    className="pl-10 h-12 border-brand rounded-xl"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="relative">
                  <Filter className="absolute left-3 top-3 w-5 h-5 text-brand-muted" />
                  <select
                    className="pl-10 pr-4 h-12 border border-brand rounded-xl bg-brand-surface min-w-40"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">Tất cả trạng thái</option>
                    <option value="active">Đang hoạt động</option>
                    <option value="inactive">Tạm dừng</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Cards Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
  {filteredCards.map((card) => (
    <div
      key={card.id}
      className="bg-brand-surface rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-300 overflow-hidden group"
    >
      <div className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-brand-surface rounded-lg">
              <CreditCard className="w-5 h-5 text-brand-ink" />
            </div>
            <div>
              <h3 className="font-bold text-brand-ink">
                #{card.id.slice(-6).toUpperCase()}
              </h3>
              <p className="text-sm text-brand-muted">Mã thẻ</p>
            </div>
          </div>
          {getStatusBadge(card.status)}
        </div>

        <div className="space-y-3 mb-6">
          <div className="flex items-center gap-3">
            <Building className="w-4 h-4 text-brand-muted" />
            <span className="text-brand-ink font-medium">{card.apartment}</span>
          </div>
          <div className="flex items-center gap-3">
            <User className="w-4 h-4 text-brand-muted" />
            <span className="text-brand-ink">{card.ownerName}</span>
          </div>
          <div className="flex items-center gap-3">
            <Car className="w-4 h-4 text-brand-muted" />
            <span className="text-brand-ink">
              {card.vehicles?.length || 0} phương tiện
            </span>
          </div>
        </div>

        {/* Mã QR */}
        <div className="flex justify-center mb-6">
          <QRCodeCanvas
            value={card.id}        // Có thể thay = URL chi tiết thẻ
            size={100}
            bgColor="#f0fff8"
            fgColor="#0d3b24"
            level="H"
            includeMargin={true}
          />
        </div>

        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => setSelectedCard(card)}
            disabled={loading}
            className="flex-1 bg-[var(--brand-action)] hover:opacity-90 text-white rounded-lg"
          >
            Xem chi tiết
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => {
              setFormCard({
                apartment: card.apartment,
                ownerId: card.ownerId,
                ownerName: card.ownerName,
                status: card.status,
              });
              setSelectedCard(card);
              setOpenEditCard(true);
            }}
            className="p-2 border-brand hover:bg-brand-surface rounded-lg"
          >
            <Edit3 className="w-4 h-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => handleDeleteCard(card.id)}
            className="p-2 border-brand text-brand-ink hover:bg-brand-surface rounded-lg"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  ))}
</div>

            {filteredCards.length === 0 && (
              <div className="bg-brand-surface rounded-2xl shadow-lg p-12 text-center">
                <AlertTriangle className="w-16 h-16 text-brand-muted mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-brand-ink mb-2">Không tìm thấy thẻ nào</h3>
                <p className="text-brand-muted">Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc</p>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Card Detail Header */}
            <div className="bg-brand-surface rounded-2xl shadow-lg p-6 mb-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <Button 
                    variant="outline"
                    onClick={() => setSelectedCard(null)}
                    className="p-2 rounded-xl border-brand hover:bg-brand-surface"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </Button>
                  <div>
                    <h1 className="text-3xl font-bold text-brand-ink mb-2">
                      Thẻ #{selectedCard.id.slice(-6).toUpperCase()}
                    </h1>
                    <div className="flex items-center gap-4 text-brand-muted">
                      <span className="flex items-center gap-2">
                        <Building className="w-4 h-4" />
                        {selectedCard.apartment}
                      </span>
                      <span className="flex items-center gap-2">
                        <User className="w-4 h-4" />
                        {selectedCard.ownerName}
                      </span>
                      {getStatusBadge(selectedCard.status)}
                    </div>
                  </div>
                </div>
                <Button 
                  onClick={() => setOpenAddVehicle(true)}
                  disabled={loading}
                  className="bg-[var(--brand-action)] hover:from-green-700 hover:to-teal-700 text-white px-6 py-3 rounded-xl shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Thêm phương tiện
                </Button>
              </div>
            </div>

            {/* Vehicles Grid */}
            {selectedCard.vehicles?.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {selectedCard.vehicles.map((vehicle, index) => (
                  <div key={index} className="bg-brand-surface rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 overflow-hidden">
                    <div className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-lg ${
                            vehicle.vehicleType === 'car' ? 'bg-brand-surface' : 'bg-brand-surface'
                          }`}>
                            {getVehicleIcon(vehicle.vehicleType)}
                          </div>
                          <div>
                            <h3 className="font-bold text-brand-ink text-lg">{vehicle.plateNumber}</h3>
                            <p className="text-sm text-brand-muted">
                              {vehicle.vehicleType === 'car' ? 'Ô tô' : 
                               vehicle.vehicleType === 'motorbike' ? 'Xe máy' : 
                               vehicle.vehicleType === 'bicycle' ? 'Xe đạp' : vehicle.vehicleType}
                            </p>
                          </div>
                        </div>
                        {getStatusBadge(vehicle.status, false)}
                      </div>

                      <div className="space-y-3 mb-6">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-brand-muted">
                            <Clock className="w-4 h-4" />
                            Giờ vào:
                          </span>
                          <span className="font-medium text-brand-ink">
                            {vehicle.checkIn || "Chưa vào"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-brand-muted">
                            <Calendar className="w-4 h-4" />
                            Giờ ra:
                          </span>
                          <span className="font-medium text-brand-ink">
                            {vehicle.checkOut || "Chưa ra"}
                          </span>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        disabled={loading}
                        onClick={() => handleDeleteVehicle(vehicle.plateNumber)}
                        className="w-full border-brand text-brand-ink hover:bg-brand-surface rounded-lg flex items-center gap-2"
                      >
                        <Trash2 className="w-4 h-4" />
                        Xóa phương tiện
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-brand-surface rounded-2xl shadow-lg p-12 text-center">
                <Car className="w-16 h-16 text-brand-muted mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-brand-ink mb-2">Chưa có phương tiện</h3>
                <p className="text-brand-muted mb-6">Thẻ này chưa có phương tiện nào được đăng ký</p>
                <Button 
                  onClick={() => setOpenAddVehicle(true)}
                  className="bg-[var(--brand-action)] hover:from-green-700 hover:to-teal-700 text-white px-6 py-3 rounded-xl shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Thêm phương tiện đầu tiên
                </Button>
              </div>
            )}
          </>
        )}

        {/* Modal Thêm thẻ */}
        <Dialog open={openAddCard} onOpenChange={setOpenAddCard}>
          <DialogContent className="max-w-md mx-4 rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold text-brand-ink mb-2">
                Thêm thẻ gửi xe mới
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-semibold text-brand-ink mb-3">
                  <Building className="inline w-4 h-4 mr-2" />
                  Chọn căn hộ
                </label>
                <div className="relative">
                  <select
                    className="w-full p-4 border border-brand rounded-xl bg-brand-surface focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    value={formCard.apartment}
                    onChange={(e) => {
                      const apt = e.target.value;
                      const selectedHousehold = households.find(
                        (h) => h.apartment === apt
                      );
                      setFormCard({
                        ...formCard,
                        apartment: apt,
                        ownerId: selectedHousehold?.ownerId || "",
                        ownerName: selectedHousehold?.ownerName || "",
                      });
                    }}
                  >
                    <option value="">-- Chọn căn hộ --</option>
                    {households
                      .filter(h => !cards.some(c => c.apartment === h.apartment))
                      .map((h) => (
                        <option key={h.id} value={h.apartment}>
                          {h.apartment} - {h.ownerName}
                        </option>
                      ))
                    }
                  </select>
                  <Building className="absolute right-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-brand-muted pointer-events-none" />
                </div>
              </div>

              {formCard.ownerName && (
                <div className="p-4 bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl border border-brand">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-brand-surface rounded-lg">
                      <User className="w-5 h-5 text-brand-ink" />
                    </div>
                    <div>
                      <p className="text-sm text-brand-ink font-medium">Chủ hộ</p>
                      <p className="font-bold text-brand-ink">{formCard.ownerName}</p>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-brand-ink mb-3">
                  <CheckCircle className="inline w-4 h-4 mr-2" />
                  Trạng thái ban đầu
                </label>
                <div className="relative">
                  <select
                    className="w-full p-4 border border-brand rounded-xl bg-brand-surface focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    value={formCard.status}
                    onChange={(e) =>
                      setFormCard({ ...formCard, status: e.target.value })
                    }
                  >
                    <option value="active">Hoạt động</option>
                    <option value="inactive">Tạm dừng</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <Button 
                  onClick={handleAddCard} 
                  disabled={loading || !formCard.apartment}
                  className="flex-1 bg-[var(--brand-action)] hover:opacity-90 text-white py-3 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all duration-200"
                >
                  {loading ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent mr-2"></div>
                      Đang tạo...
                    </>
                  ) : (
                    <>
                      <Plus className="w-5 h-5 mr-2" />
                      Tạo thẻ
                    </>
                  )}
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => setOpenAddCard(false)}
                  disabled={loading}
                  className="flex-1 py-3 rounded-xl font-semibold border-brand hover:bg-brand-surface transition-all duration-200"
                >
                  Hủy
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Modal Sửa thẻ */}
        <Dialog open={openEditCard} onOpenChange={setOpenEditCard}>
          <DialogContent className="max-w-md mx-4 rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold text-brand-ink mb-2">
                Chỉnh sửa thẻ gửi xe
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-semibold text-brand-ink mb-3">
                  <Building className="inline w-4 h-4 mr-2" />
                  Căn hộ
                </label>
                <div className="relative">
                  <select
                    className="w-full p-4 border border-brand rounded-xl bg-brand-surface focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    value={formCard.apartment}
                    onChange={(e) => {
                      const apt = e.target.value;
                      const selectedHousehold = households.find(
                        (h) => h.apartment === apt
                      );
                      setFormCard({
                        ...formCard,
                        apartment: apt,
                        ownerId: selectedHousehold?.ownerId || "",
                        ownerName: selectedHousehold?.ownerName || "",
                      });
                    }}
                  >
                    <option value="">-- Chọn căn hộ --</option>
                    {households.map((h) => (
                      <option key={h.id} value={h.apartment}>
                        {h.apartment} - {h.ownerName}
                      </option>
                    ))}
                  </select>
                  <Building className="absolute right-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-brand-muted pointer-events-none" />
                </div>
              </div>

              {formCard.ownerName && (
                <div className="p-4 bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl border border-brand">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-brand-surface rounded-lg">
                      <User className="w-5 h-5 text-brand-ink" />
                    </div>
                    <div>
                      <p className="text-sm text-brand-ink font-medium">Chủ hộ</p>
                      <p className="font-bold text-brand-ink">{formCard.ownerName}</p>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-brand-ink mb-3">
                  <CheckCircle className="inline w-4 h-4 mr-2" />
                  Trạng thái thẻ
                </label>
                <div className="relative">
                  <select
                    className="w-full p-4 border border-brand rounded-xl bg-brand-surface focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    value={formCard.status}
                    onChange={(e) =>
                      setFormCard({ ...formCard, status: e.target.value })
                    }
                  >
                    <option value="active">Hoạt động</option>
                    <option value="inactive">Tạm dừng</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <Button 
                  onClick={handleUpdateCard} 
                  disabled={loading}
                  className="flex-1 bg-[var(--brand-action)] hover:from-green-700 hover:to-teal-700 text-white py-3 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all duration-200"
                >
                  {loading ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent mr-2"></div>
                      Đang cập nhật...
                    </>
                  ) : (
                    <>
                      <Edit3 className="w-5 h-5 mr-2" />
                      Cập nhật
                    </>
                  )}
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => setOpenEditCard(false)}
                  disabled={loading}
                  className="flex-1 py-3 rounded-xl font-semibold border-brand hover:bg-brand-surface transition-all duration-200"
                >
                  Hủy
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Modal Thêm xe */}
        <Dialog open={openAddVehicle} onOpenChange={setOpenAddVehicle}>
          <DialogContent className="max-w-md mx-4 rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold text-brand-ink mb-2">
                Đăng ký phương tiện mới
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-semibold text-brand-ink mb-3">
                  <CreditCard className="inline w-4 h-4 mr-2" />
                  Biển số xe *
                </label>
                <Input
                  placeholder="VD: 29A-12345, 51B-67890"
                  value={formVehicle.plateNumber || ""}
                  onChange={(e) =>
                    setFormVehicle({ ...formVehicle, plateNumber: e.target.value })
                  }
                  className="p-4 h-12 rounded-xl border-brand focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all text-lg font-mono"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-brand-ink mb-3">
                  <Car className="inline w-4 h-4 mr-2" />
                  Loại phương tiện
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { value: "motorbike", label: "Xe máy", icon: Bike },
                    { value: "car", label: "Ô tô", icon: Car },
                    { value: "bicycle", label: "Xe đạp", icon: Bike }
                  ].map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setFormVehicle({ ...formVehicle, vehicleType: type.value })}
                      className={`p-4 rounded-xl border-2 transition-all duration-200 flex flex-col items-center gap-2 ${
                        formVehicle.vehicleType === type.value
                          ? 'border-brand bg-brand-surface text-brand-ink'
                          : 'border-brand hover:border-brand bg-brand-surface text-brand-muted'
                      }`}
                    >
                      <type.icon className="w-6 h-6" />
                      <span className="text-xs font-medium">{type.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-brand-surface rounded-xl border border-brand">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-brand-muted flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-brand-ink mb-1">Lưu ý quan trọng</p>
                    <ul className="text-xs text-brand-muted space-y-1">
                      <li>• Mỗi biển số chỉ có thể đăng ký một lần trong hệ thống</li>
                      <li>• Kiểm tra kỹ biển số trước khi xác nhận</li>
                      <li>• Liên hệ admin để thay đổi sau khi đã lưu</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <Button 
                  onClick={handleAddVehicle} 
                  disabled={loading || !formVehicle.plateNumber?.trim()}
                  className="flex-1 bg-[var(--brand-action)] hover:from-green-700 hover:to-teal-700 text-white py-3 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all duration-200"
                >
                  {loading ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent mr-2"></div>
                      Đang lưu...
                    </>
                  ) : (
                    <>
                      <Plus className="w-5 h-5 mr-2" />
                      Đăng ký
                    </>
                  )}
                </Button>
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setOpenAddVehicle(false);
                    setFormVehicle({ plateNumber: "", vehicleType: "motorbike" });
                  }}
                  disabled={loading}
                  className="flex-1 py-3 rounded-xl font-semibold border-brand hover:bg-brand-surface transition-all duration-200"
                >
                  Hủy
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
