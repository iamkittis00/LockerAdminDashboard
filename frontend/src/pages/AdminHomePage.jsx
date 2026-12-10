import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, SlidersHorizontal, ArrowLeft, Building2, AlertTriangle } from "lucide-react";
import { Toaster } from "react-hot-toast";
import { clearSession } from "../api/client";
import StationCard from "../components/StationCard";
import SettingsView from "../components/mobile/SettingsView";
import ChangePasswordModal from "../components/ChangePasswordModal";
import useIsMobile from "../hooks/useIsMobile";
import useMyStations from "../hooks/useMyStations";

const LOGOUT_BUTTON =
  "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100 transition-colors whitespace-nowrap";

export function StationsSkeleton() {
  return (
    <div data-testid="station-skeleton" aria-hidden="true" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="h-8 w-40 rounded-lg bg-slate-200/70 animate-pulse" />
        <div className="h-5 w-64 max-w-full rounded-lg bg-slate-200/70 animate-pulse" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-[118px] rounded-xl border border-slate-200 bg-white animate-pulse" />
        <div className="h-[118px] rounded-xl border border-slate-200 bg-white animate-pulse" />
      </div>
    </div>
  );
}

export default function AdminHomePage() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { stations, openStations, isLoading, error, reload } = useMyStations();
  const [showSettings, setShowSettings] = useState(false);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);

  const onlyStationId =
    !isLoading && !error && openStations.length === 1 ? openStations[0].station_id : null;

  useEffect(() => {
    if (onlyStationId !== null) navigate(`/dashboard/${onlyStationId}`, { replace: true });
  }, [onlyStationId, navigate]);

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
          เลือกสาขา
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

  if (isLoading || onlyStationId !== null) {
    return (
      <div className="min-h-screen p-4 sm:p-6 lg:p-10">
        <Toaster position={isMobile ? "top-center" : "top-right"} />
        <div className="max-w-3xl mx-auto">
          <StationsSkeleton />
        </div>
      </div>
    );
  }

  if (!error && openStations.length === 0) {
    return (
      <div className="min-h-screen p-4 sm:p-6 lg:p-10">
        <Toaster position={isMobile ? "top-center" : "top-right"} />
        <div className="max-w-3xl mx-auto border border-slate-200 rounded-xl bg-white px-5 py-12 flex flex-col items-center text-center gap-3">
          <Building2 size={28} className="text-slate-400" />
          <p className="text-sm font-semibold text-slate-700 leading-relaxed">
            สาขาที่คุณดูแลปิดให้บริการทั้งหมด
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            ติดต่อผู้ดูแลระบบเพื่อเปิดสาขาหรือเพิ่มสาขาให้บัญชีนี้
          </p>
          <button onClick={handleLogout} className={LOGOUT_BUTTON}>
            <LogOut size={16} />
            ออกจากระบบ
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen p-4 sm:p-6 lg:p-10">
      <Toaster position={isMobile ? "top-center" : "top-right"} />
      <div className="max-w-3xl mx-auto flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">เลือกสาขา</h1>
            <p className="text-sm text-slate-500 mt-1">เลือกสาขาที่ต้องการดูตู้ล็อกเกอร์</p>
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
            <button onClick={handleLogout} className={`${LOGOUT_BUTTON} self-start`}>
              <LogOut size={16} />
              ออกจากระบบ
            </button>
          )}
        </div>

        {error ? (
          <div className="border border-slate-200 rounded-xl bg-white px-5 py-12 flex flex-col items-center text-center gap-3">
            <AlertTriangle size={28} className="text-red-500" />
            <p className="text-sm font-semibold text-slate-700 leading-relaxed">{error}</p>
            <button
              onClick={reload}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-brand hover:bg-brand-dark transition-colors"
            >
              ลองอีกครั้ง
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-slate-800">สาขาที่ดูแล</h2>
              <span className="text-xs text-slate-500 tabular-nums">{stations.length} สาขา</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {stations.map((s) => (
                <StationCard
                  key={s.station_id}
                  station={s}
                  showStaffCount={false}
                  onOpen={() => navigate(`/dashboard/${s.station_id}`)}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
