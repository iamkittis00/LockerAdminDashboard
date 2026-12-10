import { Navigate } from "react-router-dom";
import useMyStations from "../hooks/useMyStations";
import { StationsSkeleton } from "./AdminHomePage";

export default function LegacyLockerRedirect() {
  const { openStations, isLoading, error } = useMyStations();

  if (isLoading) {
    return (
      <div className="min-h-screen p-4 sm:p-6 lg:p-10">
        <div className="max-w-3xl mx-auto">
          <StationsSkeleton />
        </div>
      </div>
    );
  }

  if (!error && openStations.length === 1) {
    return <Navigate to={`/dashboard/${openStations[0].station_id}/locker`} replace />;
  }

  return <Navigate to="/dashboard" replace />;
}
