import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import toast from "react-hot-toast";
import DashboardPage from "./DashboardPage";
import { changePassword } from "../api/auth";
import { fetchLockers } from "../api/lockers";
import { fetchTransactions } from "../api/transactions";
import { fetchStations } from "../api/stations";
import { STATION_FORBIDDEN_EVENT } from "../api/client";

vi.mock("../api/auth", () => ({
    changePassword: vi.fn(),
}));
vi.mock("../api/lockers", () => ({
    fetchLockers: vi.fn(),
}));
vi.mock("../api/transactions", () => ({
    fetchTransactions: vi.fn(),
}));
vi.mock("../api/stations", () => ({
    fetchStations: vi.fn(),
}));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNavigate: () => mockNavigate };
});

const STATION_1 = { station_id: 1, station_name: "โรงแรม 1", status: 1 };
const STATION_2 = { station_id: 2, station_name: "โรงแรม 2", status: 1 };
const STATION_4_CLOSED = { station_id: 4, station_name: "โรงแรม 4", status: 0 };
const FORBIDDEN_MESSAGE = "ไม่มีสิทธิ์เข้าสาขานี้ หรือสาขาปิดให้บริการ";

function renderDashboard(path = "/dashboard/1") {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/dashboard/:stationId" element={<DashboardPage />} />
            </Routes>
        </MemoryRouter>
    );
}

async function openPasswordModal(user) {
    await user.click(screen.getByRole("button", { name: /ตั้งค่า/ }));
}

async function fillPasswordForm(user, { current = "old-pass", next = "new-password-1", confirm = "new-password-1" } = {}) {
    const [currentInput, newInput, confirmInput] = screen.getAllByPlaceholderText(/รหัสผ่าน/);
    await user.type(currentInput, current);
    await user.type(newInput, next);
    await user.type(confirmInput, confirm);
}

describe("DashboardPage — เปลี่ยนรหัสผ่าน", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        fetchLockers.mockResolvedValue([]);
        fetchTransactions.mockResolvedValue({ data: [] });
        fetchStations.mockResolvedValue({ data: [STATION_1] });
    });

    it("ไม่เรียก API ถ้ารหัสผ่านใหม่กับที่ยืนยันไม่ตรงกัน", async () => {
        const user = userEvent.setup();
        renderDashboard();

        await openPasswordModal(user);
        await fillPasswordForm(user, { next: "aaaaaaaa", confirm: "bbbbbbbb" });
        await user.click(screen.getByRole("button", { name: "ยืนยันการตั้งรหัสผ่านใหม่" }));

        expect(changePassword).not.toHaveBeenCalled();
    });

    it("เปลี่ยนรหัสผ่านสำเร็จ — ล้าง session ครบทั้ง 3 key แล้วพากลับหน้า login", async () => {
        sessionStorage.setItem("token", "tok-1");
        sessionStorage.setItem("username", "admin");
        changePassword.mockResolvedValue({ status: "success" });
        const user = userEvent.setup();
        renderDashboard();

        await openPasswordModal(user);
        await fillPasswordForm(user);
        await user.click(screen.getByRole("button", { name: "ยืนยันการตั้งรหัสผ่านใหม่" }));

        await waitFor(() => {
            expect(changePassword).toHaveBeenCalledWith("old-pass", "new-password-1");
        });
        expect(sessionStorage.getItem("token")).toBeNull();
        expect(sessionStorage.getItem("username")).toBeNull();
        expect(sessionStorage.getItem("mustChangePassword")).toBeNull();

        // navigate('/') ถูกเรียกหลัง setTimeout 1s
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/"), { timeout: 2000 });
    });

    it("พิมพ์รหัสผ่านปัจจุบันผิด (400) — ไม่ล้าง session ไม่เด้งออกจากระบบ (regression)", async () => {
        sessionStorage.setItem("token", "tok-1");
        sessionStorage.setItem("username", "admin");
        changePassword.mockRejectedValue(new Error("รหัสผ่านปัจจุบันไม่ถูกต้อง"));
        const user = userEvent.setup();
        renderDashboard();

        await openPasswordModal(user);
        await fillPasswordForm(user);
        await user.click(screen.getByRole("button", { name: "ยืนยันการตั้งรหัสผ่านใหม่" }));

        await waitFor(() => expect(changePassword).toHaveBeenCalled());

        // ต้องยังอยู่ในระบบ ไม่ถูกเตะออก
        expect(sessionStorage.getItem("token")).toBe("tok-1");
        expect(sessionStorage.getItem("username")).toBe("admin");
        expect(mockNavigate).not.toHaveBeenCalled();

        // ปุ่มกลับมากดได้อีกครั้ง (ไม่ค้างสถานะ "กำลังบันทึก...")
        expect(await screen.findByRole("button", { name: "ยืนยันการตั้งรหัสผ่านใหม่" })).toBeEnabled();
    });

    it("กดปุ่มยืนยันรัวๆ ระหว่างรอ ยิง API แค่ครั้งเดียว", async () => {
        let resolveChange;
        changePassword.mockReturnValue(new Promise((resolve) => { resolveChange = resolve; }));
        const user = userEvent.setup();
        renderDashboard();

        await openPasswordModal(user);
        await fillPasswordForm(user);
        const submitButton = screen.getByRole("button", { name: "ยืนยันการตั้งรหัสผ่านใหม่" });

        await user.click(submitButton);
        // ปุ่มควร disabled ทันทีระหว่างรอ ทำให้กดซ้ำไม่ทำอะไร
        expect(screen.getByRole("button", { name: "กำลังบันทึก..." })).toBeDisabled();
        await user.click(screen.getByRole("button", { name: "กำลังบันทึก..." }));

        expect(changePassword).toHaveBeenCalledTimes(1);
        resolveChange({ status: "success" });
        await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/"), { timeout: 2000 });
    });

    it("บังคับเปิด modal เปลี่ยนรหัสผ่านทันทีตอน login ครั้งแรก และซ่อนปุ่มปิด", async () => {
        sessionStorage.setItem("token", "tok-1");
        sessionStorage.setItem("mustChangePassword", "1");
        renderDashboard();

        expect(await screen.findByText("ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน")).toBeInTheDocument();

        const dialogHeading = screen.getByText("ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน");
        const modal = dialogHeading.closest(".bg-white");
        // ตอนบังคับเปลี่ยนรหัสผ่าน ต้องมีปุ่มเดียวคือ "ยืนยัน..." ไม่มีปุ่มปิด (X) ให้หนีออกไปได้
        expect(within(modal).getAllByRole("button")).toHaveLength(1);
        expect(within(modal).getByRole("button", { name: /ยืนยัน/ })).toBeInTheDocument();
    });
});

describe("DashboardPage — ออกจากระบบ", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        fetchLockers.mockResolvedValue([]);
        fetchTransactions.mockResolvedValue({ data: [] });
        fetchStations.mockResolvedValue({ data: [STATION_1] });
    });

    it("ลบ session ครบทั้ง 3 key แล้วพากลับหน้า login", async () => {
        sessionStorage.setItem("token", "tok-1");
        sessionStorage.setItem("username", "admin");
        sessionStorage.setItem("mustChangePassword", "0");
        const user = userEvent.setup();
        renderDashboard();

        await user.click(screen.getByRole("button", { name: /ออกจากระบบ/ }));

        expect(sessionStorage.getItem("token")).toBeNull();
        expect(sessionStorage.getItem("username")).toBeNull();
        expect(sessionStorage.getItem("mustChangePassword")).toBeNull();
        expect(mockNavigate).toHaveBeenCalledWith("/");
    });
});

describe("DashboardPage — สาขาใน URL", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        fetchLockers.mockResolvedValue([]);
        fetchTransactions.mockResolvedValue({ data: [] });
        fetchStations.mockResolvedValue({ data: [STATION_1, STATION_2, STATION_4_CLOSED] });
        vi.spyOn(toast, "error");
    });

    it("ดึงตู้ของสาขาตามเลขใน URL", async () => {
        renderDashboard("/dashboard/2");
        await waitFor(() => expect(fetchLockers).toHaveBeenCalledWith("2"));
    });

    it("ประวัติดึงเฉพาะสาขาตามเลขใน URL", async () => {
        const user = userEvent.setup();
        renderDashboard("/dashboard/2");
        await user.click(screen.getByRole("button", { name: /ประวัติ/ }));
        await waitFor(() => expect(fetchTransactions).toHaveBeenCalledWith(100, 0, "2"));
    });

    it("หัวหน้าจอแสดงชื่อสาขาที่กำลังดู", async () => {
        renderDashboard("/dashboard/2");
        expect(await screen.findByRole("button", { name: /โรงแรม 2/ })).toBeInTheDocument();
    });

    it("พนักงานหลายสาขาเลือกสาขาอื่นจากตัวสลับแล้วไปหน้าสาขานั้น", async () => {
        const user = userEvent.setup();
        renderDashboard("/dashboard/2");
        await user.click(await screen.findByRole("button", { name: /โรงแรม 2/ }));
        await user.click(screen.getByRole("option", { name: /โรงแรม 1/ }));
        expect(mockNavigate).toHaveBeenCalledWith("/dashboard/1");
    });

    it("พนักงานสาขาเดียวไม่เห็นตัวสลับสาขา", async () => {
        fetchStations.mockResolvedValue({ data: [STATION_1] });
        renderDashboard("/dashboard/1");
        await waitFor(() => expect(fetchStations).toHaveBeenCalled());
        expect(screen.queryByRole("button", { name: /โรงแรม 1/ })).not.toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "จัดการล็อกเกอร์" })).toBeInTheDocument();
    });

    it.each([
        ["สาขานอกชุด", "/dashboard/9"],
        ["สาขาที่ปิดให้บริการ", "/dashboard/4"],
        ["เลขสาขาไม่ใช่ตัวเลข", "/dashboard/abc"],
    ])("%s ส่งกลับหน้าเลือกสาขาพร้อมข้อความ", async (_label, path) => {
        renderDashboard(path);
        await waitFor(() =>
            expect(mockNavigate).toHaveBeenCalledWith("/dashboard", { replace: true })
        );
        expect(toast.error).toHaveBeenCalledWith(FORBIDDEN_MESSAGE, expect.anything());
    });

    it("เลขสาขาไม่ใช่ตัวเลข ไม่ยิง API ด้วยค่านั้น", async () => {
        renderDashboard("/dashboard/abc");
        await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
        expect(fetchLockers).not.toHaveBeenCalledWith("abc");
    });

    it("API ตอบ 403 ระหว่างใช้งาน (ถูกเอาออกจากสาขา) ส่งกลับหน้าเลือกสาขาพร้อมข้อความ", async () => {
        renderDashboard("/dashboard/2");
        await waitFor(() => expect(fetchStations).toHaveBeenCalled());
        expect(mockNavigate).not.toHaveBeenCalled();

        window.dispatchEvent(new Event(STATION_FORBIDDEN_EVENT));

        await waitFor(() =>
            expect(mockNavigate).toHaveBeenCalledWith("/dashboard", { replace: true })
        );
        expect(toast.error).toHaveBeenCalledWith(FORBIDDEN_MESSAGE, expect.anything());
    });

    it("โหลดรายชื่อสาขาไม่สำเร็จ ไม่เด้งออกจากหน้าสาขา", async () => {
        fetchStations.mockRejectedValue(new TypeError("Failed to fetch"));
        renderDashboard("/dashboard/2");
        await waitFor(() => expect(fetchLockers).toHaveBeenCalledWith("2"));
        expect(mockNavigate).not.toHaveBeenCalled();
    });
});
