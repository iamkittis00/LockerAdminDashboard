import { useParams } from "react-router-dom";
import LockerPage from "./LockerPage";
import useAdminStation from "../hooks/useAdminStation";

export default function AdminLockerPage() {
  const { stationId } = useParams();
  const { isValidId } = useAdminStation(stationId);

  if (!isValidId) return null;

  return <LockerPage stationId={stationId} backPath={`/dashboard/${stationId}`} />;
}
