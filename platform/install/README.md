# คู่มือติดตั้ง Health Rider (ฉบับ license สำหรับหน่วยงาน)

คู่มือนี้ใช้ติดตั้ง Health Rider ครบชุดบนเครื่องเดียว ใช้ได้ทั้ง Windows และ Linux ชุดนี้ประกอบด้วย:

- ฐานข้อมูล MariaDB ที่เริ่มจากฐานเปล่า
- ตัวระบบ Health Rider
- HTTPS สำหรับมือถือไรเดอร์ เพราะกล้องสแกน QR และโหมดออฟไลน์ใช้ได้เฉพาะบน HTTPS
- บัญชีผู้ดูแลระบบเริ่มต้น `admin` ซึ่งต้องตั้งรหัสผ่านใหม่เมื่อเข้าครั้งแรก

ตัวติดตั้งทุกตัวทำงานด้วย Docker ขั้นตอนบน Windows และ Linux จึงเหมือนกันเกือบทั้งหมด ต่างกันเฉพาะวิธีติดตั้ง Docker และคำสั่งที่ใช้รันตัวติดตั้ง

```
มือถือ / คอมพิวเตอร์ ──HTTPS :443──> เครื่องที่ติดตั้ง
                                       ├─ https  (Caddy: ใบรับรอง HTTPS)
                                       ├─ web    (Health Rider)
                                       └─ db     (MariaDB, ข้อมูลอยู่ใน Docker volume)
```

## สิ่งที่ต้องเตรียม

| รายการ | ขั้นต่ำ |
| --- | --- |
| เครื่อง | CPU 2 core, RAM 4 GB (แนะนำ 8 GB), พื้นที่ว่าง 20 GB |
| ระบบปฏิบัติการ | Windows 10/11 64-bit (Pro หรือ Home) หรือ Windows Server 2022 ขึ้นไป · Linux 64-bit เช่น Ubuntu 22.04/24.04, Debian 12, Rocky/Alma 9 |
| เครือข่าย | IP คงที่ในวง LAN ของโรงพยาบาล มือถือไรเดอร์ต้องเข้าถึง IP นี้ได้ |
| อินเทอร์เน็ต | ต้องใช้ตอนติดตั้งเพื่อดาวน์โหลด Docker image ส่วนตอนใช้งานไม่ต้องใช้ |
| ไฟล์ระบบ | `health-rider-vX.Y.Z.zip` ดาวน์โหลดที่ https://waritch-hosp.moph.go.th/health-rider/download ด้วยรหัสดาวน์โหลดที่ได้จากผู้พัฒนา |

ให้ตั้ง IP ของเครื่องเป็นค่าคงที่ (หรือจองใน DHCP) ก่อนติดตั้ง เพราะใบรับรอง HTTPS ออกให้ IP หรือชื่อเครื่องที่ใส่ตอนติดตั้ง

### หา IP ของเครื่องนี้

ใช้ IP จริงของเครื่องที่จะติดตั้ง ซึ่งแต่ละหน่วยงานไม่เหมือนกัน ในคู่มือนี้เขียนแทนด้วย `<IP ของเครื่องนี้>`

- **Windows:** เปิด PowerShell พิมพ์ `ipconfig` แล้วดูบรรทัด **IPv4 Address** ของการ์ดแลน (Ethernet) หรือ Wi-Fi ที่ใช้อยู่ ไม่ใช้ของ vEthernet, WSL หรือ Docker
- **Linux:** พิมพ์ `hostname -I` แล้วใช้ค่าแรก หรือดูจาก `ip -4 addr`

ตัวติดตั้งหา IP นี้ให้เองและถามยืนยันก่อน ถ้าค่าที่เสนอไม่ตรงกับที่หาได้ ให้พิมพ์ IP ที่ถูกต้องแทน

## ดาวน์โหลดชุดติดตั้ง

1. ขอรหัสดาวน์โหลดจากผู้พัฒนา (ช่องทางติดต่ออยู่ในหน้าดาวน์โหลด)
2. เปิด https://waritch-hosp.moph.go.th/health-rider/download
3. ใส่รหัสดาวน์โหลด แล้วกด **ดาวน์โหลด** จะได้ไฟล์ `health-rider-vX.Y.Z.zip` ของเวอร์ชันล่าสุด
4. ถ้าใส่รหัสผิดหลายครั้ง ระบบจะให้รอสักครู่ก่อนลองใหม่

ในไฟล์ zip มีโฟลเดอร์ `health-rider-vX.Y.Z/platform` ซึ่งมีตัวติดตั้งอยู่ใน `platform/install` และมีคู่มือนี้อยู่ที่ `platform/install/README.md` ตัวอย่างในคู่มือนี้ใช้เวอร์ชัน 1.20.0 ให้เปลี่ยนเป็นเวอร์ชันที่ดาวน์โหลดมา

---

## ติดตั้งบน Windows

### 1. ติดตั้ง Docker Desktop

1. ดาวน์โหลดจาก https://www.docker.com/products/docker-desktop/ แล้วติดตั้งโดยเลือก **Use WSL 2** (ค่าเริ่มต้น)
2. รีสตาร์ตเครื่องถ้าตัวติดตั้งขอ
3. เปิด Docker Desktop แล้วรอจนมุมล่างซ้ายขึ้นว่า **Engine running**
4. ไปที่ Settings > General แล้วเปิด **Start Docker Desktop when you sign in to your computer** เพื่อให้ระบบกลับมาทำงานเองหลังรีสตาร์ตเครื่อง

Docker Desktop ใช้ฟรีในหน่วยงานรัฐ ส่วนองค์กรเอกชนขนาดใหญ่ต้องดูเงื่อนไข license ของ Docker เอง

### 2. แตกไฟล์ระบบ

แตก `health-rider-v1.20.0.zip` ไว้ในโฟลเดอร์ที่มีพาธสั้นและไม่มีภาษาไทยหรือช่องว่าง เช่น `C:\HealthRider` (คลิกขวาที่ไฟล์ > Extract All แล้วเลือก `C:\HealthRider`) จะได้โฟลเดอร์ `C:\HealthRider\health-rider-v1.20.0\platform`

### 3. รันตัวติดตั้ง

1. เปิดโฟลเดอร์ `C:\HealthRider\health-rider-v1.20.0\platform\install`
2. คลิกขวาที่ `install.cmd` แล้วเลือก **Run as administrator** (สิทธิ์ admin ใช้เปิดพอร์ต 443 ใน Windows Firewall)
3. ตัวติดตั้งจะถาม IP ของเครื่อง ถ้าค่าที่เสนอตรงกับ [IP ของเครื่องนี้](#หา-ip-ของเครื่องนี้) ให้กด Enter ได้เลย ถ้าไม่ตรงให้พิมพ์ IP ที่ถูกต้อง
4. รอให้ระบบ build และเริ่มทำงาน ครั้งแรกใช้เวลา 5-15 นาที

หรือรันใน PowerShell (เปลี่ยน `<IP ของเครื่องนี้>` เป็น IP จริง ไม่ต้องพิมพ์เครื่องหมาย < >):

```powershell
cd C:\HealthRider\health-rider-v1.20.0\platform
powershell -ExecutionPolicy Bypass -File install\install.ps1 -HostName <IP ของเครื่องนี้>
```

เมื่อเสร็จ ตัวติดตั้งจะแสดงข้อความดังนี้:

```
 ติดตั้ง Health Rider เวอร์ชัน 1.20.0 เรียบร้อย
 เปิดระบบ:  https://<IP ของเครื่องนี้>
 บัญชีผู้ดูแลระบบ:  admin
 รหัสผ่านชั่วคราว:  xxxxxxxxxxxxxxxx
```

รหัสผ่านชั่วคราวแสดงครั้งเดียว ให้จดไว้ก่อนปิดหน้าต่าง แล้วไปต่อที่หัวข้อ [หลังติดตั้ง](#หลังติดตั้ง-ทั้ง-windows-และ-linux)

---

## ติดตั้งบน Linux

### 1. ติดตั้ง Docker Engine

Ubuntu / Debian:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker
docker compose version        # ต้องเป็น v2 ขึ้นไป
```

Rocky / Alma / RHEL 9:

```bash
sudo dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo
sudo dnf install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable --now docker
```

### 2. แตกไฟล์ระบบ

```bash
sudo mkdir -p /opt/health-rider
sudo unzip health-rider-v1.20.0.zip -d /opt/health-rider
cd /opt/health-rider/health-rider-v1.20.0/platform
```

### 3. รันตัวติดตั้ง

```bash
sudo bash ./install/install.sh
# หรือระบุ IP เอง (ไม่ต้องพิมพ์ < >):  sudo bash ./install/install.sh --host <IP ของเครื่องนี้>
```

ถ้าเครื่องเปิด firewall ไว้ ให้เปิดพอร์ต 443:

```bash
sudo ufw allow 443/tcp                                                            # Ubuntu
sudo firewall-cmd --permanent --add-service=https && sudo firewall-cmd --reload   # Rocky / Alma
```

ถ้าเครื่องใช้ SELinux (Rocky / Alma / RHEL) แล้ว service `https` เปิดไม่ขึ้นเพราะอ่าน Caddyfile ไม่ได้ ให้รัน `sudo chcon -Rt container_file_t deploy` แล้วรันตัวติดตั้งอีกครั้ง

ถ้าเครื่องไม่มี `/etc/machine-id` (เช่น container หรือ VM บางแบบ) ให้สร้างด้วย `sudo systemd-machine-id-setup`

---

## หลังติดตั้ง (ทั้ง Windows และ Linux)

### 1. เปิดใช้งานด้วย token key

1. เปิด `https://<IP เครื่อง>` จากคอมพิวเตอร์ในวง LAN ครั้งแรกเบราว์เซอร์จะเตือนเรื่องใบรับรอง ให้กด "ขั้นสูง" แล้ว "ไปยังเว็บไซต์" หรือติดตั้งใบรับรองตามข้อ 3 ก่อน
2. หน้าจอจะแสดงกล่อง **เปิดใช้งานระบบ** พร้อม **รหัสเครื่อง** เช่น `HR-BNQ4-2HQ8-Q3QZ`
3. กด **คัดลอก** แล้วส่งรหัสเครื่องให้ผู้พัฒนา พร้อมแจ้งชื่อหน่วยงาน รหัสสถานบริการ และชื่อผู้ติดต่อ
4. เมื่อได้ token key (บรรทัดที่ขึ้นต้นด้วย `HR1.`) ให้วางในกล่องแล้วกด **เปิดใช้งาน**

รหัสเครื่องผูกกับเครื่องนี้และฐานข้อมูลนี้ ถ้าย้ายเครื่องหรือลบข้อมูลแล้วติดตั้งใหม่ รหัสจะเปลี่ยน และต้องขอ key ใหม่

### 2. เข้าสู่ระบบครั้งแรก

1. เข้าด้วยบัญชี `admin` และรหัสผ่านชั่วคราวที่ตัวติดตั้งแสดง
2. ระบบจะให้ตั้งรหัสผ่านใหม่ทันที
3. ไปที่ **ตั้งค่าระบบ > ตั้งค่าพื้นฐาน** แล้วใส่ชื่อหน่วยงาน ชื่อโปรแกรม มาสคอต และชุดสี
4. ตั้งค่าในแถบ **รพ.สต.** และ **HOSxP** (บัญชีอ่าน HOSxP ควรมีสิทธิ์ `SELECT` อย่างเดียว)
5. สร้างบัญชีเจ้าหน้าที่ที่เมนู **บัญชีผู้ใช้** หรือให้เจ้าหน้าที่สมัครเองจากหน้าเข้าสู่ระบบ แล้วผู้ดูแลระบบกดอนุมัติ

### 3. ติดตั้งใบรับรอง HTTPS ในมือถือไรเดอร์

ตัวติดตั้งบันทึกไฟล์ `health-rider-root-ca.crt` ไว้ในโฟลเดอร์ `platform` ต้องติดตั้งไฟล์นี้ในมือถือแต่ละเครื่องครั้งเดียว:

- **iPhone:**
  1. ส่งไฟล์เข้ามือถือ (AirDrop หรืออีเมล) แล้วเปิดไฟล์
  2. ไปที่ ตั้งค่า > ทั่วไป > VPN และการจัดการอุปกรณ์ แล้วติดตั้งโปรไฟล์
  3. ไปที่ ตั้งค่า > ทั่วไป > เกี่ยวกับ > การตั้งค่าความเชื่อถือใบรับรอง แล้วเปิดสวิตช์ของใบรับรองนี้
- **Android:** ไปที่ การตั้งค่า > ความปลอดภัย > การเข้ารหัสและข้อมูลรับรอง > ติดตั้งใบรับรอง > ใบรับรอง CA แล้วเลือกไฟล์
- **คอมพิวเตอร์ Windows (ไม่บังคับ):** ดับเบิลคลิกไฟล์ แล้วเลือก Install Certificate > Local Machine > Trusted Root Certification Authorities

ไฟล์นี้ใช้ยืนยันเว็บเท่านั้น ไม่ใช่รหัสผ่าน

ถ้าหน่วยงานมีใบรับรองจริงของโดเมน และมี reverse proxy อยู่แล้ว ให้ส่งต่อมาที่ `http://<IP เครื่อง>:3000` ได้ ดูการตั้งค่า proxy ใน `docs/operations/production-waritch-hosp.md` ข้อ 4

---

## อัปเดตเป็นเวอร์ชันใหม่

ฉบับ license ไม่อัปเดตเองอัตโนมัติ เมื่อผู้พัฒนาแจ้งว่ามีเวอร์ชันใหม่ ให้ทำดังนี้:

1. ดาวน์โหลดไฟล์เวอร์ชันใหม่จากหน้าดาวน์โหลด (ใช้รหัสดาวน์โหลดเดิม เว้นแต่ผู้พัฒนาแจ้งรหัสใหม่) แล้วแตกไว้ที่ `C:\HealthRider` หรือ `/opt/health-rider` เหมือนเดิม จะได้โฟลเดอร์ใหม่ เช่น `health-rider-v1.21.0` คู่กับโฟลเดอร์ของเวอร์ชันเดิม
2. คัดลอก `.env.install` (และบน Windows คัดลอก `.machine-id` ด้วย) จากโฟลเดอร์ `platform` ของเวอร์ชันเดิมมาไว้ในโฟลเดอร์ `platform` ของเวอร์ชันใหม่
3. รันตัวติดตั้งในโฟลเดอร์ใหม่ แบบเดียวกับตอนติดตั้ง

ข้อมูล บัญชีผู้ใช้ และ license อยู่ใน Docker volume จึงอยู่ครบหลังอัปเดต ตัวติดตั้งไม่สร้างบัญชี admin ซ้ำ และฐานข้อมูลจะถูกปรับโครงสร้าง (migrate) ให้เองก่อนระบบเริ่ม

---

## สำรองและกู้คืนข้อมูล

ควรสำรองทุกวัน และเก็บไฟล์สำรองไว้นอกเครื่องนี้

Linux:

```bash
cd /opt/health-rider/health-rider-v1.20.0/platform
sudo docker compose -p health-rider -f compose.install.yaml --env-file .env.install exec -T db \
  sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction health_rider' | gzip > health-rider-$(date +%F).sql.gz
```

Windows (PowerShell):

```powershell
cd C:\HealthRider\health-rider-v1.20.0\platform
docker compose -p health-rider -f compose.install.yaml --env-file .env.install exec -T db sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction health_rider' > "health-rider-$(Get-Date -Format yyyy-MM-dd).sql"
```

รูปหลักฐานการส่งยาอยู่ใน volume `health-rider_health-rider-evidence` ให้สำรองด้วย เช่น:

```bash
docker run --rm -v health-rider_health-rider-evidence:/data -v "$PWD":/out alpine tar czf /out/evidence.tgz -C /data .
```

เก็บ `.env.install` ไว้คู่กับไฟล์สำรอง เพราะมีรหัสผ่านฐานข้อมูลและ secret ของระบบ ห้ามส่งไฟล์นี้ให้ใคร

---

## คำสั่งที่ใช้บ่อย

รันในโฟลเดอร์ `platform` (บน Linux เติม `sudo` นำหน้า):

| ทำอะไร | คำสั่ง |
| --- | --- |
| ดูสถานะ | `docker compose -p health-rider -f compose.install.yaml --env-file .env.install ps` |
| ดู log | `docker compose -p health-rider -f compose.install.yaml --env-file .env.install logs --tail 100 web` |
| หยุดระบบ | `docker compose -p health-rider -f compose.install.yaml --env-file .env.install stop` |
| เริ่มระบบ | `docker compose -p health-rider -f compose.install.yaml --env-file .env.install up -d` |

## แก้ปัญหา

| อาการ | วิธีแก้ |
| --- | --- |
| ตัวติดตั้งขึ้น "เรียก Docker ไม่ได้" | Windows: เปิด Docker Desktop ให้ขึ้น Engine running · Linux: `sudo systemctl start docker` แล้วรันด้วย `sudo` |
| ตัวติดตั้งขึ้นว่าพอร์ต 443 หรือ 3000 ถูกใช้อยู่ | ปิดโปรแกรมที่ใช้พอร์ตนั้น (เช่น IIS หรือ Apache) หรือแก้ `HTTPS_PORT` / `WEB_PORT` ใน `.env.install` แล้วรันตัวติดตั้งอีกครั้ง |
| ตัวติดตั้งขึ้น "Pool overlaps with other one on this address space" หรือ "วงเครือข่าย ... ซ้ำกับเครือข่าย Docker" | มีเครือข่าย Docker ของโปรเจกต์อื่นใช้วงเดียวกัน ลบเครือข่ายที่ไม่ใช้แล้วด้วย `docker network prune -f` (ไม่ลบ container หรือข้อมูล) หรือแก้ `DOCKER_SUBNET` ใน `.env.install` เป็นวงอื่น เช่น `10.250.253.0/24` แล้วรันตัวติดตั้งอีกครั้ง (เพิ่ม `-SkipBuild` / `--skip-build` ถ้า build ผ่านแล้ว) |
| เบราว์เซอร์ขึ้น "took too long to respond" หรือ ERR_CONNECTION_TIMED_OUT | ลองเปิด `https://localhost` บนเครื่องที่ติดตั้ง ถ้าเปิดได้ แปลว่า `HTTPS_HOST` ใน `.env.install` ไม่ใช่ IP ของเครื่องนี้ ให้แก้เป็น [IP ที่ถูกต้อง](#หา-ip-ของเครื่องนี้) แล้วรันตัวติดตั้งอีกครั้ง ถ้าเปิดจากเครื่องอื่นไม่ได้ ให้เปิดพอร์ต 443 ใน firewall |
| มือถือเปิดไม่ได้ แต่คอมพิวเตอร์เครื่องนี้เปิดได้ | เปิดพอร์ต 443 ใน firewall และตรวจว่ามือถืออยู่ในเครือข่ายที่เข้าถึง IP เครื่องนี้ได้ |
| มือถือเตือนใบรับรองไม่ปลอดภัย | ติดตั้ง `health-rider-root-ca.crt` ตามหัวข้อ "ติดตั้งใบรับรอง HTTPS ในมือถือไรเดอร์" |
| IP ของเครื่องเปลี่ยน | แก้ `HTTPS_HOST` ใน `.env.install` แล้วรันตัวติดตั้งอีกครั้ง ไม่ต้องขอ license ใหม่ |
| ลืมรหัสผ่าน admin | ให้ผู้ดูแลระบบอีกคนรีเซ็ตให้ที่เมนูบัญชีผู้ใช้ ถ้าไม่มีผู้ดูแลระบบคนอื่น ให้ติดต่อผู้พัฒนา |
| หน้าจอขึ้น "เปิดใช้งานระบบ" หลังย้ายเครื่อง | รหัสเครื่องเปลี่ยน ส่งรหัสใหม่ให้ผู้พัฒนาเพื่อขอ key |
| เครื่องไม่มีอินเทอร์เน็ต | ให้ผู้พัฒนาเตรียม image เป็นไฟล์ แล้วโหลดด้วย `docker load -i health-rider-images.tar` จากนั้นรันตัวติดตั้งด้วย `--skip-build` (Windows: `-SkipBuild`) |

ติดต่อผู้พัฒนา: นายจีระศักดิ์ หอกคำ โทร 085-228-7387 · Facebook jacky.hokk · อีเมล adminwaritch@moph.go.th

---

## สำหรับผู้พัฒนา: เตรียมไฟล์ส่งให้หน่วยงาน

- **ไฟล์ระบบ:** หน้า `/download` ของระบบสร้าง `health-rider-vX.Y.Z.zip` ของเวอร์ชันที่รันอยู่ให้เองตอน build ตั้งหรือเปลี่ยนรหัสดาวน์โหลดได้ที่ ตั้งค่าระบบ > แถบดาวน์โหลด แล้วแจ้งรหัสให้หน่วยงาน (สร้างไฟล์เองได้ด้วย `node scripts/make-installer-zip.mjs <โฟลเดอร์ปลายทาง>` ในโฟลเดอร์ `platform`)
- **image สำหรับเครื่องที่ไม่มีอินเทอร์เน็ต:** รันในโฟลเดอร์ `platform` ของเวอร์ชันนั้น บนเครื่องที่มี Docker:

  ```bash
  # ค่าตัวแปรใช้แค่ให้ compose อ่านไฟล์ได้ ไม่ได้ฝังลงใน image
  MARIADB_PASSWORD=x MARIADB_ROOT_PASSWORD=x AUTH_SECRET=x HTTPS_HOST=x \
    docker compose -p health-rider -f compose.install.yaml --env-file /dev/null build
  docker pull mariadb:11.7 && docker pull caddy:2.8
  docker save health-rider-web health-rider-migrate mariadb:11.7 caddy:2.8 -o health-rider-images.tar
  ```
- **ออก license:** ใช้ `license-tool` ตาม `license-tool/README.md` จากรหัสเครื่องที่หน่วยงานส่งมา

