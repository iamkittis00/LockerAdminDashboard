import { useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { STATION_FORBIDDEN_EVENT } from "../api/client";
import useMyStations from "./useMyStations";

export const STATION_FORBIDDEN_MESSAGE = "ไม่มีสิทธิ์เข้าสาขานี้ หรือสาขาปิดให้บริการ";

export function isStationIdFormat(stationId) {
  return /^\d+$/.test(stationId || "");
}

export default function useAdminStation(stationId) {
  const navigate = useNavigate();
  const { openStations, isLoading, error } = useMyStations();
  const isValidId = isStationIdFormat(stationId);
  const station =
    openStations.find((s) => String(s.station_id) === String(stationId)) || null;
  const isDenied = !isValidId || (!isLoading && !error && !station);

  const leave = useCallback(() => {
    toast.error(STATION_FORBIDDEN_MESSAGE, { id: "station-forbidden" });
    navigate("/dashboard", { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (isDenied) leave();
  }, [isDenied, leave]);

  useEffect(() => {
    window.addEventListener(STATION_FORBIDDEN_EVENT, leave);
    return () => window.removeEventListener(STATION_FORBIDDEN_EVENT, leave);
  }, [leave]);

  return { station, openStations, isValidId, isDenied };
}
