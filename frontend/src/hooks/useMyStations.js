import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchStations } from "../api/stations";

export const STATIONS_LOAD_ERROR = "โหลดรายชื่อสาขาไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วกดลองอีกครั้ง";

export function isStationOpen(station) {
  return Number(station?.status) === 1;
}

export function hasOpenSelected(stations, selected) {
  return stations.some(
    (station) => isStationOpen(station) && selected.includes(Number(station.station_id))
  );
}

export default function useMyStations() {
  const [stations, setStations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchStations();
        if (!cancelled) setStations(Array.isArray(result?.data) ? result.data : []);
      } catch {
        if (!cancelled) setError(STATIONS_LOAD_ERROR);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const openStations = useMemo(() => stations.filter(isStationOpen), [stations]);
  const reload = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  return { stations, openStations, isLoading, error, reload };
}
