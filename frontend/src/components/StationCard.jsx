import { Building2, ArrowRight, AlertTriangle } from "lucide-react";
import { isStationOpen } from "../hooks/useMyStations";

export default function StationCard({ station, onOpen, showStaffCount = true }) {
  const isClosed = !isStationOpen(station);
  const overdue = Number(station.overdue_count) || 0;
  const occupied = Number(station.occupied_count) || 0;
  const staff = Number(station.staff_count) || 0;
  const needsAttention = overdue > 0 && !isClosed;

  return (
    <button
      onClick={isClosed ? undefined : onOpen}
      disabled={isClosed}
      className={`flex flex-col gap-3.5 px-5 py-4 rounded-xl border text-left transition-all group ${
        isClosed
          ? "border-slate-200 bg-slate-50 cursor-not-allowed"
          : `hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 ${
              needsAttention
                ? "border-red-200 bg-red-50"
                : "border-slate-200 bg-white hover:border-brand"
            }`
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
            isClosed ? "bg-slate-200 text-slate-400" : "bg-brand-tint text-brand"
          }`}
        >
          <Building2 size={18} />
        </div>
        <div className="min-w-0 grow">
          <div
            className={`font-semibold text-sm truncate ${isClosed ? "text-slate-500" : "text-slate-900"}`}
          >
            {station.station_name || `สาขา ${station.station_id}`}
          </div>
          <div className={`text-xs truncate ${isClosed ? "text-slate-400" : "text-slate-500"}`}>
            {station.location || `รหัสสาขา ${station.station_id}`}
          </div>
        </div>
        {!isClosed && (
          <ArrowRight
            size={18}
            className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-1"
          />
        )}
      </div>

      <div className="flex items-center gap-x-3 gap-y-2 flex-wrap">
        {isClosed ? (
          <>
            <span className="inline-flex px-2 py-1 rounded-md bg-slate-200 text-slate-600 text-xs font-semibold">
              ปิดให้บริการ
            </span>
            {showStaffCount && (
              <span className="text-xs text-slate-400 tabular-nums">พนักงาน {staff}</span>
            )}
          </>
        ) : (
          <>
            {overdue > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-red-50 text-red-700 text-xs font-semibold tabular-nums">
                <AlertTriangle size={12} />
                เกินกำหนด {overdue}
              </span>
            ) : (
              <span className="inline-flex px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-semibold">
                ปกติ
              </span>
            )}
            <span className="text-xs text-slate-600 tabular-nums">มีของฝาก {occupied}</span>
            {showStaffCount && (
              <span className="text-xs text-slate-600 tabular-nums">พนักงาน {staff}</span>
            )}
          </>
        )}
      </div>
    </button>
  );
}
