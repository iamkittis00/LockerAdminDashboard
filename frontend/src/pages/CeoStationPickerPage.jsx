import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, SlidersHorizontal, ArrowLeft } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { fetchStations } from "../api/stations";
import { clearSession } from "../api/client";
import SettingsView from "../components/mobile/SettingsView";
import ChangePasswordModal from "../components/ChangePasswordModal";
import StationCard from "../components/StationCard";
import useIsMobile from "../hooks/useIsMobile";

function CeoStationPickerPage() {
  const navigate = useNavigate();
  const [stations, setStations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const isMobile = useIsMobile();
  const [showSettings, setShowSettings] = useState(false);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchStations();
        if (!cancelled) setStations(result.data || []);
      } catch (error) {
        console.error("Error fetching stations:", error);
        if (!cancelled) toast.error(error.message || "โหลดรายชื่อสาขาไม่สำเร็จ");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = () => {
    clearSession();
    navigate("/");
  };

  if (isMobile && showSettings) {
    return (
      <div className="min-h-screen px-4 pt-4 pb-10">
        <Toaster position="top-center" />
        <button
          onClick={() => setShowSettings(false)}
          className="flex items-center gap-1.5 py-1 mb-2 text-sm font-medium text-slate-500"
        >
          <ArrowLeft size={15} />
          ทุกสาขา
        </button>
        <SettingsView
          username={sessionStorage.getItem("username")}
          onChangePassword={() => setIsPasswordOpen(true)}
          onLogout={handleLogout}
        />
        {isPasswordOpen && (
          <ChangePasswordModal
            onClose={() => setIsPasswordOpen(false)}
            onSuccess={() => {
              clearSession();
              setTimeout(() => navigate("/"), 1000);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen p-4 sm:p-6 lg:p-10">
      <Toaster position="top-right" />
      <div className="max-w-3xl mx-auto flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">ภาพรวมทุกสาขา</h1>
            <p className="text-sm text-slate-500 mt-1">
              เลือกสาขาเพื่อดูตู้ล็อกเกอร์และจัดการพนักงาน
            </p>
          </div>
          {isMobile ? (
            <button
              onClick={() => setShowSettings(true)}
              aria-label="ตั้งค่า"
              className="absolute right-4 top-4 w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center"
            >
              <SlidersHorizontal size={18} className="text-slate-600" />
            </button>
          ) : (
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100 transition-colors self-start whitespace-nowrap"
            >
              <LogOut size={16} />
              ออกจากระบบ
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="border border-slate-200 rounded-xl bg-white px-5 py-12 text-center text-sm text-slate-400">
            กำลังโหลด...
          </div>
        ) : stations.length === 0 ? (
          <div className="border border-slate-200 rounded-xl bg-white px-5 py-12 text-center">
            <p className="text-sm font-medium text-slate-600">ยังไม่มีสาขาในระบบ</p>
            <p className="text-xs text-slate-400 mt-1">
              เพิ่มข้อมูลในตาราง stations ก่อน จึงจะเลือกได้
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-slate-800">สาขาทั้งหมด</h2>
              <span className="text-xs text-slate-400">{stations.length} สาขา</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {stations.map((s) => (
                <StationCard
                  key={s.station_id}
                  station={s}
                  onOpen={() => navigate(`/ceo/${s.station_id}`)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CeoStationPickerPage;
