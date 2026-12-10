import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StaffManagementPanel from "./StaffManagementPanel";
import toast from "react-hot-toast";
import {
    fetchStaff,
    createStaff,
    deleteStaff,
    resetStaffPassword,
    updateStaffStations,
    removeStaffFromStation,
} from "../api/staff";

vi.mock("../api/staff", () => ({
    fetchStaff: vi.fn(),
    createStaff: vi.fn(),
    deleteStaff: vi.fn(),
    resetStaffPassword: vi.fn(),
    updateStaffStations: vi.fn(),
    removeStaffFromStation: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
    default: { success: vi.fn(), error: vi.fn() },
}));

const ACTIVE = {
    user_id: 11,
    username: "somchai",
    fullname: "สมชาย ใจดี",
    phone: "0812345678",
    is_active: 1,
    last_login: "2026-08-20 09:14:00",
};

const NEVER_LOGGED_IN = {
    user_id: 12,
    username: "malee",
    fullname: "มาลี สดใส",
    phone: "0898765432",
    is_active: 1,
    last_login: null,
};

const INACTIVE = {
    user_id: 13,
    username: "somsak",
    fullname: "สมศักดิ์ มั่นคง",
    phone: "0800000000",
    is_active: 0,
    last_login: "2026-01-05 11:00:00",
};

function rowOf(name) {
    return screen.getByText(name).closest("tr");
}

function renderPanel(props = {}) {
    return render(<StaffManagementPanel stationId={2} stationName="โรงแรม 2" {...props} />);
}

beforeEach(() => {
    vi.clearAllMocks();
    fetchStaff.mockResolvedValue({ data: [ACTIVE, NEVER_LOGGED_IN, INACTIVE] });
});

describe("StaffManagementPanel", () => {
    it("โหลดพนักงานตาม station ที่ส่งเข้ามา", async () => {
        renderPanel();
        await waitFor(() => expect(fetchStaff).toHaveBeenCalledWith(2));
    });

    it("แสดงชื่อและ username ในเซลล์เดียวกัน", async () => {
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));
        expect(within(row).getByText("somchai")).toBeInTheDocument();
    });

    it("มีคอลัมน์สาขา และใช้ชื่อสาขาที่ส่งมา", async () => {
        renderPanel();
        await screen.findByText("สมชาย ใจดี");
        expect(screen.getByRole("columnheader", { name: "สาขา" })).toBeInTheDocument();
        expect(screen.getAllByText("โรงแรม 2").length).toBe(3);
    });

    it("ไม่มี stationName ให้ fallback เป็น 'สาขา {id}'", async () => {
        renderPanel({ stationName: undefined });
        await screen.findByText("สมชาย ใจดี");
        expect(screen.getAllByText("สาขา 2").length).toBe(3);
    });

    it("คนที่ยังไม่เคยเข้าใช้ ขึ้นว่า 'ยังไม่เคยเข้า'", async () => {
        renderPanel();
        const row = await waitFor(() => rowOf("มาลี สดใส"));
        expect(within(row).getByText("ยังไม่เคยเข้า")).toBeInTheDocument();
    });

    it("คนที่เคยเข้าแล้ว แสดงวันเวลาแทน", async () => {
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));
        expect(within(row).queryByText("ยังไม่เคยเข้า")).not.toBeInTheDocument();
        expect(within(row).getByText("20/08 09:14")).toBeInTheDocument();
    });

    it("แถวที่ถูกปิดใช้งานไว้ (ข้อมูลเก่า) เหลือแค่ปุ่มลบ ไม่มีรีเซ็ตรหัส", async () => {
        renderPanel();
        const row = await waitFor(() => rowOf("สมศักดิ์ มั่นคง"));
        expect(within(row).getByRole("button", { name: /ลบ/ })).toBeInTheDocument();
        expect(within(row).queryByRole("button", { name: /รีเซ็ตรหัส/ })).not.toBeInTheDocument();
    });

    it("กดลบแล้วต้องยืนยันก่อน — ยังไม่ยิง API จนกว่าจะกดยืนยัน", async () => {
        const user = userEvent.setup();
        deleteStaff.mockResolvedValue({});
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));

        await user.click(within(row).getByRole("button", { name: /ลบ/ }));
        const dialog = await screen.findByRole("dialog", { name: "ยืนยันการลบพนักงาน" });
        expect(within(dialog).getByText(/ลบพนักงาน สมชาย ใจดี/)).toBeInTheDocument();
        expect(deleteStaff).not.toHaveBeenCalled();

        await user.click(within(dialog).getByRole("button", { name: "ลบพนักงาน" }));
        await waitFor(() => expect(deleteStaff).toHaveBeenCalledWith(11));
    });

    it("กดยกเลิกใน modal ยืนยัน ต้องไม่ลบ", async () => {
        const user = userEvent.setup();
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));

        await user.click(within(row).getByRole("button", { name: /ลบ/ }));
        const dialog = await screen.findByRole("dialog", { name: "ยืนยันการลบพนักงาน" });
        await user.click(within(dialog).getByRole("button", { name: "ยกเลิก" }));

        await waitFor(() =>
            expect(screen.queryByRole("dialog", { name: "ยืนยันการลบพนักงาน" })).not.toBeInTheDocument()
        );
        expect(deleteStaff).not.toHaveBeenCalled();
    });

    it("รีเซ็ตรหัสแล้วโชว์รหัสใหม่พร้อมคำเตือนแสดงครั้งเดียว", async () => {
        const user = userEvent.setup();
        resetStaffPassword.mockResolvedValue({ data: { username: "somchai", password: "aB3dE7kQ" } });
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));
        await user.click(within(row).getByRole("button", { name: /รีเซ็ตรหัส/ }));

        expect(await screen.findByText("aB3dE7kQ")).toBeInTheDocument();
        expect(screen.getByText("รหัสนี้จะแสดงแค่ครั้งเดียว")).toBeInTheDocument();
    });

    it("ปิด modal รหัสผ่านแล้วดูรหัสซ้ำไม่ได้", async () => {
        const user = userEvent.setup();
        resetStaffPassword.mockResolvedValue({ data: { username: "somchai", password: "aB3dE7kQ" } });
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));
        await user.click(within(row).getByRole("button", { name: /รีเซ็ตรหัส/ }));
        await screen.findByText("aB3dE7kQ");

        await user.click(screen.getByRole("button", { name: "ส่งให้พนักงานแล้ว ปิดหน้าต่าง" }));
        await waitFor(() => expect(screen.queryByText("aB3dE7kQ")).not.toBeInTheDocument());
    });

    it("ปุ่มคัดลอกส่งรหัสเข้า clipboard", async () => {
        const user = userEvent.setup();
        resetStaffPassword.mockResolvedValue({ data: { username: "somchai", password: "aB3dE7kQ" } });
        renderPanel();
        const row = await waitFor(() => rowOf("สมชาย ใจดี"));
        await user.click(within(row).getByRole("button", { name: /รีเซ็ตรหัส/ }));
        await screen.findByText("aB3dE7kQ");

        await user.click(screen.getByRole("button", { name: /คัดลอก/ }));
        await waitFor(async () => {
            expect(await navigator.clipboard.readText()).toBe("aB3dE7kQ");
        });
    });

    it("เพิ่มพนักงานส่ง station_id เป็นตัวเลขเสมอ", async () => {
        const user = userEvent.setup();
        createStaff.mockResolvedValue({ data: { username: "newguy", password: "xY9zQ2mN" } });
        renderPanel({ stationId: "2" });
        await screen.findByText("สมชาย ใจดี");

        await user.click(screen.getByRole("button", { name: /เพิ่มพนักงาน/ }));

        const dialog = screen.getByRole("dialog", { name: "เพิ่มพนักงานใหม่" });
        await user.type(within(dialog).getByLabelText(/ชื่อผู้ใช้/), "newguy");
        await user.type(within(dialog).getByLabelText(/ชื่อ-นามสกุล/), "พนักงานใหม่");
        await user.type(within(dialog).getByLabelText(/เบอร์โทร/), "0811111111");
        await user.click(within(dialog).getByRole("button", { name: "เพิ่มพนักงาน" }));

        await waitFor(() =>
            expect(createStaff).toHaveBeenCalledWith({
                username: "newguy",
                fullname: "พนักงานใหม่",
                phone: "0811111111",
                station_ids: [2],
            })
        );
    });

    it("ยังไม่มีพนักงาน แสดงข้อความชวนให้เพิ่ม", async () => {
        fetchStaff.mockResolvedValue({ data: [] });
        renderPanel();
        expect(await screen.findByText("ยังไม่มีพนักงานในสาขานี้")).toBeInTheDocument();
    });

    describe("หลายสาขา", () => {
        const STATIONS = [
            { station_id: 1, station_name: "โรงแรม 1", status: 1 },
            { station_id: 2, station_name: "โรงแรม 2", status: 1 },
            { station_id: 3, station_name: "โรงแรม 3", status: 0 },
        ];

        const MULTI = {
            user_id: 21,
            username: "wichai",
            fullname: "วิชัย ขยัน",
            phone: "0822222222",
            is_active: 1,
            last_login: null,
            station_ids: [1, 2],
        };

        const SINGLE = {
            user_id: 22,
            username: "ying",
            fullname: "หญิง ตั้งใจ",
            phone: "0833333333",
            is_active: 1,
            last_login: null,
            station_ids: [2],
        };

        function renderMulti(props = {}) {
            return renderPanel({ stations: STATIONS, ...props });
        }

        beforeEach(() => {
            fetchStaff.mockResolvedValue({ data: [MULTI, SINGLE] });
        });

        it("แถวพนักงานแสดงสาขาที่ดูแลทั้งหมดตาม station_ids", async () => {
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));
            expect(row).toHaveTextContent("ดูแล: โรงแรม 1, โรงแรม 2");
            expect(rowOf("หญิง ตั้งใจ")).toHaveTextContent("ดูแล: โรงแรม 2");
        });

        it("พนักงานหลายสาขามีปุ่มเอาออกจากสาขานี้ ไม่มีปุ่มลบบัญชี", async () => {
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));
            expect(within(row).getByRole("button", { name: "เอาออกจากสาขานี้" })).toBeInTheDocument();
            expect(within(row).queryByRole("button", { name: "ลบบัญชี" })).not.toBeInTheDocument();
        });

        it("สาขาอื่นที่ดูแลปิดหมด มีปุ่มลบบัญชีแทนเอาออกจากสาขานี้", async () => {
            fetchStaff.mockResolvedValue({
                data: [{ ...MULTI, user_id: 23, fullname: "ปิด สาขาอื่น", station_ids: [2, 3] }],
            });
            renderMulti();
            const row = await waitFor(() => rowOf("ปิด สาขาอื่น"));
            expect(row).toHaveTextContent("ดูแล: โรงแรม 2, โรงแรม 3");
            expect(within(row).getByRole("button", { name: "ลบบัญชี" })).toBeInTheDocument();
            expect(within(row).queryByRole("button", { name: "เอาออกจากสาขานี้" })).not.toBeInTheDocument();
        });

        it("พนักงานสาขาเดียวมีปุ่มลบบัญชีตาม flow เดิม", async () => {
            const user = userEvent.setup();
            deleteStaff.mockResolvedValue({});
            renderMulti();
            const row = await waitFor(() => rowOf("หญิง ตั้งใจ"));
            expect(within(row).queryByRole("button", { name: "เอาออกจากสาขานี้" })).not.toBeInTheDocument();

            await user.click(within(row).getByRole("button", { name: "ลบบัญชี" }));
            const dialog = await screen.findByRole("dialog", { name: "ยืนยันการลบพนักงาน" });
            await user.click(within(dialog).getByRole("button", { name: "ลบพนักงาน" }));
            await waitFor(() => expect(deleteStaff).toHaveBeenCalledWith(22));
            await waitFor(() => expect(screen.queryByText("หญิง ตั้งใจ")).not.toBeInTheDocument());
            expect(fetchStaff).toHaveBeenCalledTimes(1);
        });

        it("เอาออกจากสาขานี้ต้องยืนยันก่อน แล้วแถวหายโดยไม่โหลดใหม่ทั้งรายการ", async () => {
            const user = userEvent.setup();
            const onCountChange = vi.fn();
            removeStaffFromStation.mockResolvedValue({
                status: "success",
                message: "เอาพนักงานออกจากสาขานี้แล้ว",
            });
            renderMulti({ onCountChange });
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));

            await user.click(within(row).getByRole("button", { name: "เอาออกจากสาขานี้" }));
            const dialog = await screen.findByRole("dialog", { name: "ยืนยันการเอาพนักงานออกจากสาขา" });
            expect(within(dialog).getByText("เอา วิชัย ขยัน ออกจาก โรงแรม 2?")).toBeInTheDocument();
            expect(within(dialog).getByText(/บัญชียังอยู่และยังดูแลสาขาอื่นได้ตามเดิม/)).toBeInTheDocument();
            expect(removeStaffFromStation).not.toHaveBeenCalled();

            await user.click(within(dialog).getByRole("button", { name: "เอาออกจากสาขานี้" }));
            await waitFor(() => expect(removeStaffFromStation).toHaveBeenCalledWith(21, 2));
            await waitFor(() => expect(screen.queryByText("วิชัย ขยัน")).not.toBeInTheDocument());
            expect(screen.getByText("หญิง ตั้งใจ")).toBeInTheDocument();
            expect(fetchStaff).toHaveBeenCalledTimes(1);
            expect(onCountChange).toHaveBeenLastCalledWith(1);
            expect(toast.success).toHaveBeenCalledWith("เอาพนักงานออกจากสาขานี้แล้ว");
        });

        it("เอาออกจากสาขาไม่สำเร็จ แสดงข้อความจาก API และ modal ไม่ปิด", async () => {
            const user = userEvent.setup();
            removeStaffFromStation.mockRejectedValue(new Error("พนักงานเหลือสาขาเดียว ให้ลบบัญชีแทน"));
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));

            await user.click(within(row).getByRole("button", { name: "เอาออกจากสาขานี้" }));
            const dialog = await screen.findByRole("dialog", { name: "ยืนยันการเอาพนักงานออกจากสาขา" });
            await user.click(within(dialog).getByRole("button", { name: "เอาออกจากสาขานี้" }));

            await waitFor(() =>
                expect(toast.error).toHaveBeenCalledWith("พนักงานเหลือสาขาเดียว ให้ลบบัญชีแทน")
            );
            expect(screen.getByRole("dialog", { name: "ยืนยันการเอาพนักงานออกจากสาขา" })).toBeInTheDocument();
            expect(screen.getByText("วิชัย ขยัน")).toBeInTheDocument();
        });

        it("แก้ไขสาขาเปิด modal ติ๊กไว้ตาม station_ids", async () => {
            const user = userEvent.setup();
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));

            await user.click(within(row).getByRole("button", { name: "แก้ไขสาขา" }));
            const dialog = await screen.findByRole("dialog", { name: "แก้ไขสาขาที่ดูแล" });
            expect(within(dialog).getByRole("checkbox", { name: /โรงแรม 1/ })).toBeChecked();
            expect(within(dialog).getByRole("checkbox", { name: /โรงแรม 2/ })).toBeChecked();
            expect(within(dialog).getByRole("checkbox", { name: /โรงแรม 3/ })).not.toBeChecked();
        });

        it("ยกเลิกติ๊กจนไม่เหลือสาขาเปิด ปุ่มบันทึกกดไม่ได้", async () => {
            const user = userEvent.setup();
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));

            await user.click(within(row).getByRole("button", { name: "แก้ไขสาขา" }));
            const dialog = await screen.findByRole("dialog", { name: "แก้ไขสาขาที่ดูแล" });
            await user.click(within(dialog).getByRole("checkbox", { name: /โรงแรม 1/ }));
            await user.click(within(dialog).getByRole("checkbox", { name: /โรงแรม 2/ }));

            expect(within(dialog).getByRole("button", { name: "บันทึกสาขาที่ดูแล" })).toBeDisabled();
            expect(within(dialog).getByText("เลือกสาขาที่เปิดอยู่อย่างน้อย 1 สาขา")).toBeInTheDocument();
            expect(updateStaffStations).not.toHaveBeenCalled();
        });

        it("บันทึกสาขาแล้ว patch แถวนั้นในที่ ไม่โหลดใหม่ทั้งรายการ", async () => {
            const user = userEvent.setup();
            updateStaffStations.mockResolvedValue({ status: "success" });
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));

            await user.click(within(row).getByRole("button", { name: "แก้ไขสาขา" }));
            const dialog = await screen.findByRole("dialog", { name: "แก้ไขสาขาที่ดูแล" });
            await user.click(within(dialog).getByRole("checkbox", { name: /โรงแรม 1/ }));
            await user.click(within(dialog).getByRole("button", { name: "บันทึกสาขาที่ดูแล" }));

            await waitFor(() => expect(updateStaffStations).toHaveBeenCalledWith(21, [2]));
            await waitFor(() =>
                expect(screen.queryByRole("dialog", { name: "แก้ไขสาขาที่ดูแล" })).not.toBeInTheDocument()
            );
            const patched = rowOf("วิชัย ขยัน");
            expect(patched).toHaveTextContent("ดูแล: โรงแรม 2");
            expect(within(patched).getByRole("button", { name: "ลบบัญชี" })).toBeInTheDocument();
            expect(fetchStaff).toHaveBeenCalledTimes(1);
        });

        it("ชุดสาขาใหม่ไม่มีสาขาปัจจุบัน แถวหายจากรายการ", async () => {
            const user = userEvent.setup();
            updateStaffStations.mockResolvedValue({ status: "success" });
            renderMulti();
            const row = await waitFor(() => rowOf("วิชัย ขยัน"));

            await user.click(within(row).getByRole("button", { name: "แก้ไขสาขา" }));
            const dialog = await screen.findByRole("dialog", { name: "แก้ไขสาขาที่ดูแล" });
            await user.click(within(dialog).getByRole("checkbox", { name: /โรงแรม 2/ }));
            await user.click(within(dialog).getByRole("button", { name: "บันทึกสาขาที่ดูแล" }));

            await waitFor(() => expect(updateStaffStations).toHaveBeenCalledWith(21, [1]));
            await waitFor(() => expect(screen.queryByText("วิชัย ขยัน")).not.toBeInTheDocument());
            expect(fetchStaff).toHaveBeenCalledTimes(1);
        });

        it("ฟอร์มเพิ่มพนักงานติ๊กสาขาปัจจุบันไว้ก่อน และส่ง station_ids ที่เลือก", async () => {
            const user = userEvent.setup();
            createStaff.mockResolvedValue({
                data: { user_id: 30, username: "newguy", password: "xY9zQ2mN" },
            });
            renderMulti();
            await screen.findByText("วิชัย ขยัน");

            await user.click(screen.getByRole("button", { name: /เพิ่มพนักงาน/ }));
            const dialog = screen.getByRole("dialog", { name: "เพิ่มพนักงานใหม่" });
            expect(within(dialog).getByRole("checkbox", { name: /โรงแรม 2/ })).toBeChecked();
            expect(within(dialog).getByRole("checkbox", { name: /โรงแรม 1/ })).not.toBeChecked();
            expect(within(dialog).getByRole("checkbox", { name: /โรงแรม 3/ })).toBeDisabled();

            await user.type(within(dialog).getByLabelText(/ชื่อผู้ใช้/), "newguy");
            await user.type(within(dialog).getByLabelText(/ชื่อ-นามสกุล/), "พนักงานใหม่");
            await user.type(within(dialog).getByLabelText(/เบอร์โทร/), "0811111111");
            await user.click(within(dialog).getByRole("checkbox", { name: /โรงแรม 1/ }));
            await user.click(within(dialog).getByRole("button", { name: "เพิ่มพนักงาน" }));

            await waitFor(() =>
                expect(createStaff).toHaveBeenCalledWith({
                    username: "newguy",
                    fullname: "พนักงานใหม่",
                    phone: "0811111111",
                    station_ids: [1, 2],
                })
            );
            const row = await waitFor(() => rowOf("พนักงานใหม่"));
            expect(row).toHaveTextContent("ดูแล: โรงแรม 1, โรงแรม 2");
            expect(fetchStaff).toHaveBeenCalledTimes(1);
        });

        it("เพิ่มพนักงานไม่สำเร็จ แสดงข้อความจาก API และฟอร์มไม่ปิด", async () => {
            const user = userEvent.setup();
            createStaff.mockRejectedValue(new Error("สาขานี้ปิดให้บริการ"));
            renderMulti();
            await screen.findByText("วิชัย ขยัน");

            await user.click(screen.getByRole("button", { name: /เพิ่มพนักงาน/ }));
            const dialog = screen.getByRole("dialog", { name: "เพิ่มพนักงานใหม่" });
            await user.type(within(dialog).getByLabelText(/ชื่อผู้ใช้/), "newguy");
            await user.type(within(dialog).getByLabelText(/ชื่อ-นามสกุล/), "พนักงานใหม่");
            await user.type(within(dialog).getByLabelText(/เบอร์โทร/), "0811111111");
            await user.click(within(dialog).getByRole("button", { name: "เพิ่มพนักงาน" }));

            await waitFor(() => expect(toast.error).toHaveBeenCalledWith("สาขานี้ปิดให้บริการ"));
            expect(screen.getByRole("dialog", { name: "เพิ่มพนักงานใหม่" })).toBeInTheDocument();
            expect(within(dialog).getByLabelText(/ชื่อผู้ใช้/)).toHaveValue("newguy");
        });
    });
});
