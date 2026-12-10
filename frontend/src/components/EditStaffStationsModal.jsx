import { useRef, useState } from "react";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import StationChecklist from "./StationChecklist";
import { hasOpenSelected } from "../hooks/useMyStations";
import { updateStaffStations } from "../api/staff";

export default function EditStaffStationsModal({ staff, stations, onClose, onSaved }) {
  const [selected, setSelected] = useState(() =>
    [...new Set((staff.station_ids || []).map(Number))].sort((a, b) => a - b)
  );
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const canSave = hasOpenSelected(stations, selected);

  const handleSave = async () => {
    if (savingRef.current || !canSave) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      await updateStaffStations(staff.user_id, selected);
      toast.success(`บันทึกสาขาที่ ${staff.fullname || staff.username} ดูแลแล้ว`);
      onSaved(selected);
    } catch (error) {
      console.error("Error updating staff stations:", error);
      toast.error(error.message || "บันทึกสาขาที่ดูแลไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="แก้ไขสาขาที่ดูแล"
        className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6"
      >
        <div className="flex justify-between items-center mb-1">
          <h3 className="text-lg font-bold text-slate-900">แก้ไขสาขาที่ดูแล</h3>
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="text-slate-400 hover:text-slate-600"
          >
            <X size={20} />
          </button>
        </div>
        <p className="text-sm text-slate-500 mb-3">
          {staff.fullname || staff.username} ดูแลสาขาที่ติ๊กไว้ สาขาที่ปิดให้บริการแก้จากหน้านี้ไม่ได้
        </p>
        <StationChecklist stations={stations} selected={selected} onChange={setSelected} />
        <p className="min-h-6 mt-1 mb-3 text-sm leading-relaxed text-red-600">
          {canSave ? "" : "เลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา"}
        </p>
        <button
          onClick={handleSave}
          disabled={!canSave || isSaving}
          className="w-full bg-brand hover:bg-brand-dark text-white font-semibold py-2.5 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          บันทึกสาขาที่ดูแล
        </button>
      </div>
    </div>
  );
}
