export default function DashboardPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50">
      <div className="text-center space-y-8 p-8">
        <div className="flex justify-center mb-6">
          <img 
            src="https://www.midoripark-theglory.com/assets/img/common/logo_shine.png" 
            alt="Logo" 
            className="h-24 object-contain"
          />
        </div>
        <h1 className="text-6xl font-bold bg-gradient-to-r from-green-600 via-emerald-600 to-teal-600 bg-clip-text text-transparent">
          Xin chào! 👋
        </h1>
        <p className="text-2xl text-slate-700 font-medium">
          Chào mừng đến hệ thống quản lý chung cư Midoripark The Glory.
        </p>
      </div>
    </div>
  );
}