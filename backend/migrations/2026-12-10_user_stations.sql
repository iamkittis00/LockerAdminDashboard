-- พนักงาน 1 คนดูแลได้หลายสาขา: สร้างตาราง user_stations — รันเองบน production (deploy ไม่ได้รันไฟล์นี้)
-- ต้อง backup ด้วย mysqldump ก่อนรัน (ดูขั้นตอนใน DEPLOY.md หัวข้อ "รอบ deploy พนักงานหลายสาขา (2026-12-10)")

-- ขั้น 1: ตรวจชนิดคอลัมน์จริงก่อน แล้วแก้ <TYPE_FROM_SHOW_CREATE> ในขั้น 2 ให้ตรงเป๊ะ
-- SHOW CREATE TABLE users;
-- SHOW CREATE TABLE stations;

-- ขั้น 2: สร้างตาราง
-- แทน <TYPE_FROM_SHOW_CREATE> ทั้ง 2 จุดด้วยชนิดจริงของ users.user_id และ stations.station_id (เช่น INT(11) หรือ INT UNSIGNED)
-- ไม่ใส่ FK ตั้งใจ: ลบแถวในโค้ดแทน จะได้ไม่ต้องพึ่งว่า users เป็น InnoDB และชนิดตรงกันเป๊ะ
CREATE TABLE IF NOT EXISTS user_stations (
    user_id <TYPE_FROM_SHOW_CREATE> NOT NULL,
    station_id <TYPE_FROM_SHOW_CREATE> NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, station_id),
    KEY idx_user_stations_station (station_id)
);

-- ขั้น 3: ย้ายสาขาเดิมของ admin ทุกคนที่มี station_id มาเป็นแถวในตารางใหม่ (รันซ้ำได้ ไม่ซ้ำแถว)
-- ใช้ LOWER(TRIM(role)) เพราะโค้ดเดิมเทียบ role แบบ strip().lower() ค่าอย่าง 'Admin ' ก็ล็อกอินได้มาตลอด
INSERT IGNORE INTO user_stations (user_id, station_id)
SELECT user_id, station_id FROM users WHERE LOWER(TRIM(role)) = 'admin' AND station_id IS NOT NULL;

-- ขั้น 4: ตรวจผล admin ทุกคนที่มี station_id ต้องมีแถว (noy ที่ station_id เป็น NULL จะไม่มีแถว เป็นเรื่องปกติ)
SELECT u.username, us.station_id
FROM users u LEFT JOIN user_stations us ON us.user_id = u.user_id
WHERE LOWER(TRIM(u.role)) = 'admin';

-- ขั้น 5: ตรวจแบบไม่ขึ้นกับ role ทุกคนที่มี station_id แต่ไม่มีแถว ต้องเหลือแค่บัญชี ceo ถ้ามีคนอื่นให้หยุดและหาสาเหตุ
SELECT user_id, username, role, station_id FROM users
WHERE station_id IS NOT NULL AND user_id NOT IN (SELECT user_id FROM user_stations);

-- ย้อนกลับ: ดูขั้นตอน rollback ใน DEPLOY.md (ตารางทิ้งไว้ได้ โค้ดเก่าไม่อ่าน)
