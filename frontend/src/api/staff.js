import { apiGet, apiPost, apiPut, apiDelete } from "./client";

export const fetchStaff = (stationId) => apiGet(`/staff?station_id=${stationId}`);
export const createStaff = (payload) => {
  const ids = Array.isArray(payload?.station_ids) ? payload.station_ids.map(Number) : [];
  const body = ids.length > 0 ? { ...payload, station_id: Math.min(...ids) } : payload;
  return apiPost("/staff", body);
};
export const resetStaffPassword = (userId) => apiPost(`/staff/${userId}/reset-password`);

// ลบถาวร — นโยบายปัจจุบันไม่มี "ปิดใช้งานชั่วคราว" ต้องการให้กลับมาใช้คือเพิ่มใหม่
export const deleteStaff = (userId) => apiDelete(`/staff/${encodeURIComponent(userId)}`);
export const updateStaffStations = (userId, stationIds) =>
  apiPut(`/staff/${encodeURIComponent(userId)}`, { station_ids: stationIds });
export const removeStaffFromStation = (userId, stationId) =>
  apiDelete(`/staff/${encodeURIComponent(userId)}/stations/${encodeURIComponent(stationId)}`);
