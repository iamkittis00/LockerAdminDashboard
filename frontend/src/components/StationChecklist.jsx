import { isStationOpen } from "../hooks/useMyStations";

export default function StationChecklist({ stations, selected, onChange }) {
  const toggle = (stationId) => {
    const next = selected.includes(stationId)
      ? selected.filter((id) => id !== stationId)
      : [...selected, stationId];
    onChange([...next].sort((a, b) => a - b));
  };

  return (
    <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
      {stations.map((station) => {
        const stationId = Number(station.station_id);
        const isOpen = isStationOpen(station);
        const isChecked = selected.includes(stationId);
        return (
          <li key={stationId}>
            <label
              className={`flex items-center gap-3 min-h-11 py-2 ${isOpen ? "cursor-pointer" : "cursor-not-allowed"}`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                disabled={!isOpen}
                onChange={() => toggle(stationId)}
                className="w-4 h-4 shrink-0 accent-brand disabled:opacity-50 disabled:cursor-not-allowed"
              />
              <span
                className={`grow min-w-0 text-sm leading-relaxed ${isOpen ? "text-slate-700" : "text-slate-500"}`}
              >
                {station.station_name || `สาขา ${stationId}`}
              </span>
              {!isOpen && (
                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 text-xs font-semibold whitespace-nowrap">
                  ปิดให้บริการ
                </span>
              )}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
