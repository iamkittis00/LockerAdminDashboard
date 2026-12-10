import { useEffect, useId, useRef, useState } from "react";
import { Building2, ChevronDown } from "lucide-react";

function stationLabel(station) {
  return station.station_name || `สาขา ${station.station_id}`;
}

export default function StationSwitcher({ stations, currentId, onSelect }) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setIsOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  if (!Array.isArray(stations) || stations.length < 2) return null;

  const current = stations.find((s) => String(s.station_id) === String(currentId));

  const choose = (station) => {
    setIsOpen(false);
    buttonRef.current?.focus();
    if (String(station.station_id) !== String(currentId)) onSelect(station.station_id);
  };

  return (
    <div ref={rootRef} className="relative w-56 shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        className="w-56 h-10 flex items-center gap-2 px-3 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:border-slate-300 transition-colors"
      >
        <Building2 size={16} className="shrink-0 text-brand" />
        <span className="grow min-w-0 truncate text-left leading-relaxed">
          {current ? stationLabel(current) : "เลือกสาขา"}
        </span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div
          id={listId}
          role="listbox"
          aria-label="สลับสาขา"
          className="absolute left-0 top-full mt-1 z-30 w-56 max-h-72 overflow-y-auto py-1 rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          {stations.map((s) => {
            const isCurrent = String(s.station_id) === String(currentId);
            return (
              <button
                key={s.station_id}
                type="button"
                role="option"
                aria-selected={isCurrent}
                onClick={() => choose(s)}
                className={`w-full px-3 py-2 text-left text-sm font-semibold leading-relaxed truncate transition-colors ${
                  isCurrent ? "bg-brand-tint text-brand" : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                {stationLabel(s)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
