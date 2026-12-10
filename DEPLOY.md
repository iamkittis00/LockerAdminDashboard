# Deploy — locker-admin

โปรเจคนี้เป็น **shape B**: app server (FastAPI + systemd) หลัง nginx ไม่ใช่ static SPA
เพราะฉะนั้น deploy = อัปไฟล์ + **restart service** + เช็คว่ากลับมาจริง

> ข้อมูลในไฟล์นี้อยู่ใน git โดยตั้งใจ — Claude memory แยกกันต่อโปรเจค ทำให้ความรู้เรื่อง deploy
> ไม่ข้ามไปโปรเจคอื่น ไฟล์นี้คือแหล่งความจริงเดียว ไม่ใช่บทสนทนาเก่า

## วิธี deploy

**อัตโนมัติ**: push เข้า `main` → [.github/workflows/deploy.yml](.github/workflows/deploy.yml) ทำงานเอง
**สั่งเอง**: GitHub → Actions → "Deploy locker-admin" → Run workflow

pipeline จะ: `npm ci` → **lint + test** → build → rsync frontend → rsync backend → `pip install` → `systemctl restart` → **healthcheck**
ถ้า test ไม่ผ่าน จะหยุดก่อนแตะเซิร์ฟเวอร์ ถ้า healthcheck ไม่ผ่าน job จะ fail พร้อม log 40 บรรทัดล่าสุดของ service

## ต้องตั้งค่าก่อนใช้ครั้งแรก

### 1. GitHub Secrets

| Secret | คืออะไร |
|---|---|
| `SERVER_HOST` | โฮสต์/IP ของ VPS |
| `SERVER_USER` | ผู้ใช้ที่ SSH เข้า |
| `SERVER_SSH_KEY` | private key (ทั้งไฟล์ รวมบรรทัด BEGIN/END) |

**ค่าทั้ง 3 เหมือนกับที่ Donaus-pms ใช้อยู่** (ถ้าลง VPS เครื่องเดียวกัน) แต่ GitHub เก็บ secret
**แยกต่อ repo** และบัญชีส่วนตัวไม่มี secret ระดับบัญชี — org secrets แชร์ข้าม private repo ได้เฉพาะแพลนเสียเงิน
เพราะฉะนั้นต้องใส่ซ้ำทุก repo แต่ไม่ต้องคลิกเอง ใช้สคริปต์:

```powershell
cd D:\Intern\ManagerIntern\scripts
Copy-Item deploy-secrets.example.json deploy-secrets.local.json   # ครั้งแรกครั้งเดียว แล้วเปิดกรอกค่า
.\set-deploy-secrets.ps1 -Repo iamkittis00/LockerAdminDashboard

# เช็คว่าตั้งไปแล้วหรือยัง (ไม่แก้อะไร)
.\set-deploy-secrets.ps1 -Repo iamkittis00/LockerAdminDashboard -ListOnly
```

> ณ 2026-08-25 repo นี้ยังไม่มี secret สักตัว (`gh secret list` ว่าง)
> GitHub อ่านค่า secret กลับออกมาไม่ได้ ต้องใช้ private key ฉบับที่เก็บไว้ในเครื่อง

### 2. ค่าที่ต้องตรงกับเซิร์ฟเวอร์
อยู่ในบล็อก `env:` หัวไฟล์ workflow — **ยืนยันกับเครื่องจริงแล้วเมื่อ 2026-08-26**
(ค่าชุดเดิมเป็นค่าเดาและผิดทุกตัว ถ้า deploy ไปจะสร้างโฟลเดอร์ใหม่ที่ไม่มีใครใช้ แล้ว job เขียวโดยเว็บไม่เปลี่ยน)

| ตัวแปร | ค่าจริง | ยืนยันด้วย (SSH เข้าเซิร์ฟเวอร์) |
|---|---|---|
| `SSH_PORT` | `222` | พอร์ตเดียวกับ pms-donaus |
| `REMOTE_FRONTEND_DIR` | `/var/www/lockerV1/dist` | `grep -rn "root " /etc/nginx/sites-enabled/ \| grep -i locker` |
| `REMOTE_BACKEND_DIR` | `/var/www/lockerV1/backend` | `systemctl cat locker-api.service \| grep WorkingDirectory` |
| `REMOTE_VENV` | `/var/www/lockerV1/backend/venv` | `systemctl cat locker-api.service \| grep ExecStart` |
| `SERVICE_NAME` | `locker-api.service` | `systemctl list-units \| grep locker` |
| `HEALTHCHECK_URL` | `http://127.0.0.1:8885/api/ping` | ตรงกับ `API_PORT` ใน `.env` บนเซิร์ฟเวอร์ |

> **แก้แล้ว (2026-08-26)** — เดิม `ExecStart` เป็น `--host 0.0.0.0` และ ufw เปิด `8885/tcp`
> ออกอินเทอร์เน็ต (API เข้าตรงได้ ข้าม nginx/HTTPS) ตอนนี้ unit ใช้ `--host 127.0.0.1`
> และลบ rule ufw แล้ว มีไฟล์สำรอง unit เดิมไว้ที่ `/etc/systemd/system/locker-api.service.bak-*`
> ถ้าย้ายเครื่อง/ตั้ง service ใหม่ อย่าลืมคงสองอย่างนี้ไว้

### 3. sudo ต้องไม่ถามรหัส
ขั้นตอน restart ใช้ `sudo systemctl restart` ผ่าน SSH แบบไม่มี TTY ถ้า sudo ถามรหัสผ่าน job จะค้างแล้ว fail
เปิดสิทธิ์เฉพาะคำสั่งที่จำเป็น (`visudo`):

```
<SERVER_USER> ALL=(root) NOPASSWD: /bin/systemctl restart locker-api.service, /bin/journalctl -u locker-api.service *
```

## สิ่งที่ pipeline **ไม่** ทำ (ต้องทำมือ)

- **ไม่แตะ `.env` บนเซิร์ฟเวอร์** — ตั้งใจ `--exclude='.env'` ไว้ ค่า production เป็นของเซิร์ฟเวอร์เท่านั้น
  ถ้าเพิ่ม env var ใหม่ใน `.env.example` **ต้องไป SSH เพิ่มใน `.env` จริงเองก่อน deploy** ไม่งั้น backend จะ fail-fast ตอน start แล้ว healthcheck จะ fail
- **ไม่ทำ DB migration** — เปลี่ยน schema ต้องรันเองก่อน deploy
- **ไม่สร้าง admin / reset password** — ใช้สคริปต์ใน `backend/scripts/`

## หลัง deploy ต้องเช็ค

1. `API_HOST` ใน `.env` บนเซิร์ฟเวอร์เป็น `127.0.0.1`
   (ค่า default ในโค้ดเป็น `127.0.0.1` แล้ว แต่ตั้งใน `.env` ให้ชัดไว้ดีกว่า)
   และ systemd unit ต้องไม่ override ด้วย `--host 0.0.0.0`
2. `ALLOWED_ORIGINS` = `https://locker-admin.donaus-dev.net`
3. **ถ้า deploy รอบนั้นแตะระบบ auth: ทุกคนต้อง login ใหม่** — token เก่าไม่มี `ver` claim จึงถูก revoke ทั้งหมด

## Rollback

pipeline ไม่มี rollback อัตโนมัติ ทำมือ:

```bash
# ในเครื่อง — ย้อนไป commit ที่ดี แล้ว push (workflow จะ deploy ทับให้)
git revert <commit-ที่พัง>
git push origin main
```

ถ้าเซิร์ฟเวอร์พังจน pipeline ใช้ไม่ได้ ให้ SSH เข้าไปแล้ว:
```bash
sudo systemctl status locker-api.service
sudo journalctl -u locker-api.service -n 100 --no-pager
sudo systemctl restart locker-api.service
```

## รอบ deploy พนักงานหลายสาขา (2026-12-10)

รอบนี้เพิ่มตาราง `user_stations` (พนักงาน 1 คนดูแลได้หลายสาขา) pipeline **ไม่รัน migration ให้**
ต้องทำมือตามลำดับนี้ใน Bitvise terminal (SSH พอร์ต 222) **ก่อน push**

ทุกคำสั่งที่ต่อ MySQL ใช้รูปแบบเดิม อ่านค่าจาก `.env` บนเซิร์ฟเวอร์:

```bash
cd /var/www/lockerV1/backend && set -a && . ./.env && set +a && MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -u "$DB_USER" "$DB_NAME"
```

### 1. Backup (บังคับ ห้ามข้าม)

```bash
set -o pipefail
mkdir -p ~/backups
BK=~/backups/locker-before-multistation-$(date +%Y%m%d-%H%M%S).sql.gz
cd /var/www/lockerV1/backend && set -a && . ./.env && set +a && MYSQL_PWD="$DB_PASSWORD" mysqldump -h "$DB_HOST" -u "$DB_USER" --single-transaction --routines --triggers "$DB_NAME" | gzip > "$BK"
echo "dump exit code: $?"
gzip -t "$BK" && zcat "$BK" | tail -n 1
ls -lh "$BK"
set +o pipefail
```

เกณฑ์ผ่าน (ต้องครบทั้งหมด):
- `dump exit code: 0` และ `gzip -t` ไม่แจ้ง error
- บรรทัดสุดท้ายจาก `zcat` ต้องมีคำว่า `Dump completed`
- ขนาดไฟล์ปกติหลักร้อย KB ขึ้นไป ไม่ใช่ไม่กี่ byte (ถ้า mysqldump พัง เช่น รหัสผ่านผิดหรือต่อ DB ไม่ได้ gzip ยังเขียนไฟล์ราว 20 byte ออกมา จึงห้ามดูแค่ว่าไฟล์ไม่ว่าง)

ถ้าไม่ผ่านข้อใดข้อหนึ่ง **ให้หยุด ห้ามรัน SQL ต่อ** แล้วแก้สาเหตุและทำข้อ 1 ใหม่ ถ้าผ่านให้ดาวน์โหลดสำเนาลงเครื่องผ่าน Bitvise SFTP ด้วย

### 2. ตรวจชนิดคอลัมน์ แล้วรัน migration

เปิด mysql prompt ด้วยคำสั่งต้นหัวข้อนี้ แล้วรัน:

```sql
SHOW CREATE TABLE users;
SHOW CREATE TABLE stations;
```

จดค่า `ENGINE=` ท้ายผลของ `SHOW CREATE TABLE users` ไว้ด้วย:
- `ENGINE=InnoDB`: งานแก้พนักงานที่เขียนหลายคำสั่ง (users + user_stations) ถ้าล้มกลางทางจะ rollback ทั้งชุด
- `ENGINE=MyISAM`: transaction **ไม่ rollback** คำสั่งที่เขียนไปแล้วจะค้างอยู่ ถ้าการสร้าง/แก้พนักงานล้มกลางทาง
  ข้อมูล `users` กับ `user_stations` อาจไม่ตรงกัน ให้ตรวจด้วย SQL ในข้อ 3 ทุกครั้งที่เห็น error ตอนจัดการพนักงาน
  และแก้แถวให้ตรงด้วยมือ (deploy ต่อได้ แต่ต้องรู้ข้อนี้ไว้)

ดูชนิดของ `users.user_id` และ `stations.station_id` แล้วแก้ `<TYPE_FROM_SHOW_CREATE>` ทั้ง 2 จุดใน
[backend/migrations/2026-12-10_user_stations.sql](backend/migrations/2026-12-10_user_stations.sql) ให้เป็นชนิดจริง

ไฟล์นี้ยังไม่อยู่บนเซิร์ฟเวอร์ (pipeline ส่งไฟล์ขึ้นไปหลัง push เท่านั้น) เลือกอย่างใดอย่างหนึ่ง:
- อัปโหลดไฟล์ที่แก้ชนิดแล้วไปที่ `/var/www/lockerV1/backend/migrations/` ผ่าน Bitvise SFTP แล้วรัน

  ```bash
  cd /var/www/lockerV1/backend && set -a && . ./.env && set +a && MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -u "$DB_USER" "$DB_NAME" < migrations/2026-12-10_user_stations.sql
  ```
- หรือเปิด mysql prompt แล้ววางเฉพาะคำสั่ง `CREATE TABLE` และ `INSERT IGNORE` จากไฟล์ (หลังแก้ชนิดแล้ว)

### 3. ตรวจผล

```sql
SELECT u.username, u.role, us.station_id
FROM users u LEFT JOIN user_stations us ON us.user_id = u.user_id
WHERE LOWER(TRIM(u.role)) = 'admin';
```

admin ทุกคนที่มี `station_id` ต้องมีแถวใน `user_stations` ส่วน `noy` ที่ `station_id` เป็น NULL
จะไม่มีแถว เป็นเรื่องปกติ ถ้าไม่ตรงให้หยุดและอย่า push

ตรวจซ้ำแบบไม่ขึ้นกับค่า role (กันค่าอย่าง `'Admin '` หรือ `'ADMIN'` ที่โค้ดเดิมยอมให้ล็อกอินได้):

```sql
SELECT user_id, username, role, station_id FROM users
WHERE station_id IS NOT NULL AND user_id NOT IN (SELECT user_id FROM user_stations);
```

ผลที่ถูกต้อง: มีแต่บัญชี `ceo` (หรือไม่มีแถวเลย) ถ้ามีบัญชีอื่นโผล่มา **ให้หยุด อย่า push** และหาสาเหตุก่อน
บัญชีนั้นจะล็อกอินไม่ได้หลัง deploy

### 4. Push

push เข้า `main` ให้ pipeline deploy ตามปกติ (ต้องบอกผู้ใช้และได้รับยืนยันก่อน เพราะ push = deploy production ทันที)

### 5. ทดสอบหลัง deploy (บังคับ)

เทสต์อัตโนมัติใช้ฐานข้อมูลจำลอง เส้นทางข้างล่างพิสูจน์ได้บน MySQL จริงเท่านั้น ต้องผ่านครบทุกข้อ:

1. admin ที่ดูแลสาขาเดียว (บัญชีจริงที่ใช้งานอยู่) ล็อกอินได้ เห็นรายการตู้ของสาขาตัวเอง สั่งเปิดตู้ว่าง 1 ตู้ แล้ว**ตู้เปิดจริง**
2. เปิดหน้าตู้ของ admin ตรงๆ ที่ `/dashboard/<เลขสาขา>/locker` แล้วหน้าแสดงตู้ของสาขานั้นได้ปกติ
3. บัญชี CEO: สร้างพนักงานทดสอบที่ดูแล 2 สาขา → แก้สาขาที่ดูแล → เอาออกจาก 1 สาขา → ลบบัญชี
   จากนั้นรันใน mysql prompt (แทน `<id>` ด้วย user_id ของบัญชีทดสอบ):

   ```sql
   SELECT * FROM user_stations WHERE user_id = <id>;
   ```

   ต้องไม่มีแถวเหลือ (Empty set)
4. ใช้บัญชีที่ดูแล 2 สาขา สั่งเปิดตู้ว่างในสาขาที่**ไม่ใช่สาขาหลัก** ตู้ต้องเปิดจริง
ถ้าตู้ไม่เปิด แปลว่าโปรแกรมฝั่งตู้เช็ค `users.station_id` เอง ต้องแก้ฝั่งตู้ (เป็นงานแยก) และถ้าต้องรีบ ให้ rollback ตามข้อ 6

### 6. Rollback

ทำตามลำดับ 6.1 → 6.2 → 6.3 ห้ามสลับ ถ้า push โค้ดเก่าขึ้นไปก่อนตั้งสาขาหลักใหม่
พนักงานบางคนอาจล็อกอินไม่ได้ เพราะโค้ดเก่าตัดสินสิทธิ์จาก `users.station_id`

#### 6.1 Backup ใหม่ก่อนแตะข้อมูล (บังคับ)

backup ในข้อ 1 ถ่ายไว้ก่อน deploy ถ้าหลัง deploy มีการแก้ข้อมูลพนักงาน ไฟล์นั้นเก่าไปแล้ว
ทำ backup ใหม่ (คำสั่งเดียวกับข้อ 1 ต่างแค่ชื่อไฟล์) วางทั้งก้อนใน Bitvise:

```bash
set -o pipefail
mkdir -p ~/backups
BK=~/backups/locker-before-rollback-$(date +%Y%m%d-%H%M%S).sql.gz
cd /var/www/lockerV1/backend && set -a && . ./.env && set +a && MYSQL_PWD="$DB_PASSWORD" mysqldump -h "$DB_HOST" -u "$DB_USER" --single-transaction --routines --triggers "$DB_NAME" | gzip > "$BK"
echo "dump exit code: $?"
gzip -t "$BK" && zcat "$BK" | tail -n 1
ls -lh "$BK"
set +o pipefail
```

ต้องผ่านเกณฑ์เดียวกับข้อ 1 ทุกข้อ (exit code 0, `gzip -t` ไม่แจ้ง error, บรรทัดสุดท้ายมี `Dump completed`)
ถ้าไม่ผ่าน **หยุด ห้ามรัน SQL ต่อ**

#### 6.2 ตั้งสาขาหลักใหม่จาก `user_stations`

สถานะสาขาเปลี่ยนนอกแอปได้ (แก้ใน phpMyAdmin) จึงต้องคำนวณสาขาหลักใหม่ก่อน รันใน mysql prompt:

```sql
UPDATE users u SET station_id = COALESCE(
  (SELECT MIN(us.station_id) FROM user_stations us JOIN stations s ON s.station_id = us.station_id WHERE us.user_id = u.user_id AND s.status = 1),
  (SELECT MIN(us.station_id) FROM user_stations us WHERE us.user_id = u.user_id),
  u.station_id)
WHERE LOWER(TRIM(u.role)) = 'admin';
```

ตาราง `user_stations` ทิ้งไว้ได้ โค้ดเก่าไม่อ่าน

#### 6.3 ถอยโค้ด แล้ว push (ทำหลัง 6.1 และ 6.2 เท่านั้น)

งานนี้มีหลาย commit ต้อง revert **ทั้งช่วง** ไม่ใช่ commit เดียว หา commit แรกและสุดท้ายของงานบน `main`:

```bash
git log --oneline main | grep -n "พนักงานหลายสาขา\|หน้าพนักงาน\|หน้าสาขา (ผู้บริหาร)\|user_stations"
```

- commit แรกของงานคือ "พนักงานหลายสาขา: SQL สร้างตาราง user_stations และขั้นตอน deploy/rollback"
  (บน branch `feat/multi-station` คือ `6745991` ถ้า merge แบบ fast-forward SHA จะเท่าเดิม ถ้า rebase/squash SHA จะเปลี่ยน ให้ดูจาก log)
- ถ้า merge แบบ fast-forward หรือ rebase (commit เรียงต่อกันบน `main`):

  ```bash
  git revert --no-edit <SHA-commit-แรก>^..<SHA-commit-สุดท้ายของงาน>
  git push origin main
  ```

- ถ้า merge ผ่าน merge commit (เช่นกด Merge pull request บน GitHub): revert ตัว merge commit ตัวเดียว
  ได้ทั้งช่วง `-m 1` แปลว่าให้ถือฝั่ง `main` เดิมเป็นหลัก

  ```bash
  git revert -m 1 --no-edit <SHA-merge-commit>
  git push origin main
  ```

ถ้าข้อมูลเสียหายจริงให้กู้จากไฟล์ backup ใน 6.1 (หรือข้อ 1 ถ้าเสียหายตั้งแต่ก่อน deploy)

#### ก่อน deploy งานนี้ซ้ำหลัง rollback (บังคับ)

ระหว่างที่รันโค้ดเก่า การย้ายสาขา/เพิ่ม/ลบพนักงานแก้แค่ `users.station_id` ไม่แตะ `user_stations`
แถวที่ค้างอยู่จึงอาจผิด (สาขาเก่ายังเข้าได้ หรือพนักงานใหม่ไม่มีแถว) ต้องสร้างชุดสาขาใหม่จาก `users.station_id`
ทำ backup ตามข้อ 1 ก่อน แล้วรันใน mysql prompt:

```sql
DELETE FROM user_stations;
INSERT IGNORE INTO user_stations (user_id, station_id)
SELECT user_id, station_id FROM users WHERE LOWER(TRIM(role)) = 'admin' AND station_id IS NOT NULL;
```

แล้วตรวจตามข้อ 3 ให้ผ่านก่อน push (พนักงานที่เคยดูแลหลายสาขาจะเหลือสาขาเดียว ให้ CEO กำหนดสาขาเพิ่มใหม่ในหน้าเว็บ)

## สรุปสถาปัตยกรรม

```
เบราว์เซอร์ → nginx (443, locker-admin.donaus-dev.net)
                ├─ /            → REMOTE_FRONTEND_DIR (React build)
                └─ /api/*       → 127.0.0.1:8885 (FastAPI, locker-api.service)
                                    └─ MySQL + MQTT broker
```
