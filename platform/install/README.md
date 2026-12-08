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

ถ้าจะเปิดระบบผ่านโดเมนจริงของหน่วยงาน (เช่น `https://<โดเมนของหน่วยงาน>/health-rider`) ให้ใช้ได้นอกโรงพยาบาล อ่านหัวข้อ[ติดตั้งใต้โดเมนของหน่วยงาน](#ติดตั้งใต้โดเมนของหน่วยงาน-production-ออกอินเทอร์เน็ต)ประกอบ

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

ถ้าจะเปิดระบบผ่านโดเมนจริงของหน่วยงานให้ใช้นอกโรงพยาบาลได้ และไม่ต้องติดตั้งใบรับรองในมือถือ ดู[ติดตั้งใต้โดเมนของหน่วยงาน](#ติดตั้งใต้โดเมนของหน่วยงาน-production-ออกอินเทอร์เน็ต)

---

## ติดตั้งใต้โดเมนของหน่วยงาน (production ออกอินเทอร์เน็ต)

หัวข้อนี้ใช้เมื่อต้องการเปิดระบบผ่านโดเมนจริงของหน่วยงาน เช่น `https://<โดเมนของหน่วยงาน>/health-rider` ให้ไรเดอร์ใช้ได้ทั้งในและนอกโรงพยาบาล โดยใช้ใบรับรองจริงของโดเมนที่หน่วยงานมีอยู่แล้ว ไรเดอร์จึงไม่ต้องติดตั้งใบรับรองในมือถือ

ในคู่มือนี้ใช้ชื่อแทนดังนี้ (ไม่ต้องพิมพ์เครื่องหมาย < >):

| ชื่อแทน | ความหมาย | ตัวอย่าง |
| --- | --- | --- |
| `<โดเมนของหน่วยงาน>` | ชื่อเว็บของหน่วยงานที่มีใบรับรองจริงอยู่แล้ว | `hospital.moph.go.th` |
| `/health-rider` | path ที่จะให้ระบบอยู่ ใช้ได้เฉพาะ a-z 0-9 . _ - | `/health-rider` |
| `<IP ของเครื่องนี้>` | IP ของเครื่องที่ติดตั้ง Health Rider ([วิธีหา](#หา-ip-ของเครื่องนี้)) | |
| `<IP ของ reverse proxy>` | IP ของเครื่องที่รับเว็บของโดเมนแล้วส่งต่อ (nginx, Apache หรือ IIS) | |

### แบบ LAN กับแบบโดเมน ต่างกันอย่างไร

| | แบบ LAN (ค่าเริ่มต้น) | แบบโดเมน (หัวข้อนี้) |
| --- | --- | --- |
| เปิดระบบที่ | `https://<IP ของเครื่องนี้>` | `https://<โดเมนของหน่วยงาน>/health-rider` |
| ใบรับรอง HTTPS | ตัวติดตั้งออกให้เอง ต้องติดตั้งในมือถือทุกเครื่อง | ใบรับรองจริงของโดเมน ไม่ต้องติดตั้งอะไรในมือถือ |
| ใช้นอกโรงพยาบาล | ไม่ได้ | ได้ |
| พอร์ตที่เปิดบนเครื่องนี้ | 443 ให้ทุกเครื่องใน LAN | 3000 ให้เฉพาะเครื่อง reverse proxy |
| ใครดูแล HTTPS | Health Rider (Caddy ในชุดติดตั้ง) | reverse proxy ของหน่วยงาน (Caddy ในชุดติดตั้งถูกปิด) |

### สิ่งที่ต้องมีก่อน

1. **โดเมนและใบรับรองจริง** ที่ติดตั้งอยู่บน reverse proxy ของหน่วยงานแล้ว (เช่น เว็บหลักของโรงพยาบาล) และเปิดจากอินเทอร์เน็ตได้
2. **สิทธิ์แก้การตั้งค่า reverse proxy** หรือผู้ดูแลเครื่องนั้นช่วยแก้ให้ (ส่งหัวข้อ [ตั้ง reverse proxy](#4-ตั้ง-reverse-proxy) ให้ได้เลย)
3. **เครื่องสำหรับ Health Rider** ตาม [สิ่งที่ต้องเตรียม](#สิ่งที่ต้องเตรียม) ที่มี **IP คงที่** (fix IP หรือจอง DHCP ไว้) และเครื่อง reverse proxy เชื่อมมาถึงพอร์ต 3000 ของเครื่องนี้ได้ จะเป็นเครื่องเดียวกับ reverse proxy ก็ได้
4. **ชื่อ path** ที่ยังไม่มีเว็บอื่นใช้บนโดเมนนั้น เช่น `/health-rider` ตั้งแล้วเปลี่ยนภายหลังต้อง build ใหม่ จึงควรตกลงให้แน่ก่อน

ไม่ต้องเปิดพอร์ต 443 บนเครื่อง Health Rider และไม่ต้องมี IP สาธารณะ เพราะอินเทอร์เน็ตเข้ามาทาง reverse proxy เท่านั้น

### 1. ติดตั้ง Docker และแตกไฟล์

ทำตามข้อ 1-2 ของ [ติดตั้งบน Windows](#ติดตั้งบน-windows) หรือ [ติดตั้งบน Linux](#ติดตั้งบน-linux) ตามปกติ

### 2. รันตัวติดตั้งแบบโดเมน

ใส่ URL เต็มที่ผู้ใช้จะเปิด ตัวติดตั้งจะตั้งค่าให้เอง: build ระบบให้อยู่ใต้ path นั้น เปิดพอร์ต 3000 ให้เครื่องอื่นเข้าถึง และปิด HTTPS ในตัว

Windows (PowerShell แบบ Run as administrator):

```powershell
cd C:\HealthRider\health-rider-v1.20.0\platform
powershell -ExecutionPolicy Bypass -File install\install.ps1 -PublicUrl https://<โดเมนของหน่วยงาน>/health-rider
```

Linux:

```bash
cd /opt/health-rider/health-rider-v1.20.0/platform
sudo bash ./install/install.sh --public-url https://<โดเมนของหน่วยงาน>/health-rider
```

เมื่อเสร็จจะแสดงข้อความดังนี้ จดรหัสผ่านชั่วคราวไว้ก่อนปิดหน้าต่าง:

```
 ติดตั้ง Health Rider เวอร์ชัน 1.22.0 เรียบร้อย
 เปิดระบบ:  https://<โดเมนของหน่วยงาน>/health-rider
 บัญชีผู้ดูแลระบบ:  admin
 รหัสผ่านชั่วคราว:  xxxxxxxxxxxxxxxx

 ขั้นต่อไป (เปิดผ่านโดเมน ดูคู่มือหัวข้อ "ติดตั้งใต้โดเมนของหน่วยงาน")
 1. ตั้ง reverse proxy ของ <โดเมนของหน่วยงาน> ให้ส่ง /health-rider ไปที่ http://<IP ของเครื่องนี้>:3000 โดยไม่ตัด path
 ...
```

ตรวจบนเครื่องนี้ก่อนว่าระบบทำงาน: เปิด `http://127.0.0.1:3000/health-rider/login` ในเบราว์เซอร์ของเครื่องนี้ ต้องเห็นหน้าเข้าสู่ระบบ (ยังไม่ต้องเข้าสู่ระบบ เพราะ cookie ใช้ได้กับ https เท่านั้น)

ค่าที่ตัวติดตั้งเขียนไว้ใน `.env.install`:

| ค่า | ความหมาย |
| --- | --- |
| `PUBLIC_URL=https://<โดเมนของหน่วยงาน>/health-rider` | URL ที่ผู้ใช้เปิด |
| `BASE_PATH=/health-rider` | path ที่ build เข้าไปในระบบ ต้องตรงกับ path ใน reverse proxy |
| `WEB_BIND=0.0.0.0` | เปิดพอร์ต 3000 ให้เครื่องอื่นเข้าถึง ถ้า reverse proxy อยู่เครื่องเดียวกันให้แก้เป็น `127.0.0.1` |
| `WEB_PORT=3000` | พอร์ตที่ reverse proxy ส่งต่อมา |
| `HTTPS_REPLICAS=0` | ปิด HTTPS ในตัว (Caddy) เพราะ reverse proxy ทำหน้าที่นี้ |

### 3. เปิด firewall ให้เฉพาะ reverse proxy

พอร์ต 3000 เป็น HTTP ธรรมดา ต้องให้เฉพาะเครื่อง reverse proxy เข้าถึงได้ ห้ามเปิดให้ทั้ง LAN หรืออินเทอร์เน็ต (ถ้า reverse proxy อยู่เครื่องเดียวกันและตั้ง `WEB_BIND=127.0.0.1` แล้ว ข้ามข้อนี้ได้)

**Windows** (PowerShell แบบ Run as administrator):

```powershell
New-NetFirewallRule -DisplayName 'Health Rider proxy' -Direction Inbound -Protocol TCP -LocalPort 3000 -RemoteAddress <IP ของ reverse proxy> -Action Allow
```

จากนั้นเปิด `wf.msc` > Inbound Rules แล้วดูว่า Docker Desktop สร้างกฎที่อนุญาตทุก IP ไว้หรือไม่ (ชื่อขึ้นต้นด้วย `Docker Desktop` หรือ `com.docker`) ถ้ามี ให้ดับเบิลคลิกกฎนั้น > แถบ Scope > Remote IP address เลือก These IP addresses แล้วใส่ `<IP ของ reverse proxy>`

**Linux:** Docker เขียนกฎ iptables เอง กฎของ `ufw` และ `firewalld` จึง**กั้นพอร์ตของ Docker ไม่ได้** ต้องใส่กฎในเชน `DOCKER-USER` แทน:

```bash
# ทิ้งทุกการเชื่อมต่อเข้าพอร์ต 3000 ที่ไม่ได้มาจาก reverse proxy
sudo iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 3000 --ctdir ORIGINAL ! -s <IP ของ reverse proxy> -j DROP
sudo iptables -L DOCKER-USER -n --line-numbers      # ตรวจว่ากฎอยู่บนสุด
```

กฎนี้หายเมื่อรีสตาร์ตเครื่อง ให้บันทึกไว้:

```bash
sudo apt install -y iptables-persistent && sudo netfilter-persistent save      # Ubuntu / Debian
# Rocky / Alma / RHEL 9 (firewalld):
sudo firewall-cmd --permanent --direct --add-rule ipv4 filter DOCKER-USER 0 -p tcp -m conntrack --ctorigdstport 3000 --ctdir ORIGINAL ! -s <IP ของ reverse proxy> -j DROP
sudo firewall-cmd --reload
```

ทดสอบจากเครื่องอื่นที่ไม่ใช่ reverse proxy: `curl -m 5 http://<IP ของเครื่องนี้>:3000/health-rider/api/version` ต้อง**ไม่ได้คำตอบ** (timeout)

### 4. ตั้ง reverse proxy

หลักสำคัญที่ใช้กับทุกโปรแกรม:

- ส่ง `/health-rider` และทุกอย่างใต้มันไปที่ `http://<IP ของเครื่องนี้>:3000` **โดยไม่ตัด path** ระบบต้องได้รับ URL เดิม เช่น `/health-rider/login` ไม่ใช่ `/login`
- ส่ง header `Host` เดิม และ `X-Forwarded-Proto: https` และ `X-Forwarded-For`
- ให้รับไฟล์อัปโหลดได้อย่างน้อย 5 MB (รูปหลักฐานการส่งยา)
- ใช้ HTTPS ด้านหน้าเท่านั้น และให้ `http://` เปลี่ยนเป็น `https://` อัตโนมัติ

**nginx** ใส่ใน `server { listen 443 ssl; server_name <โดเมนของหน่วยงาน>; ... }` ที่มีอยู่แล้ว:

```nginx
location = /health-rider { return 301 /health-rider/; }
location /health-rider/ {
    proxy_pass http://<IP ของเครื่องนี้>:3000;   # ห้ามมี / หรือ path ต่อท้าย
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
    client_max_body_size 5m;
    proxy_read_timeout 60s;
}
```

ตรวจและโหลดค่าใหม่: `sudo nginx -t && sudo systemctl reload nginx`

**Apache** (เปิดโมดูลก่อน: `sudo a2enmod proxy proxy_http headers`) ใส่ใน `<VirtualHost *:443>` ที่มีอยู่แล้ว:

```apache
ProxyPreserveHost On
RequestHeader set X-Forwarded-Proto "https"
<Location "/health-rider">
    ProxyPass "http://<IP ของเครื่องนี้>:3000/health-rider"
    ProxyPassReverse "http://<IP ของเครื่องนี้>:3000/health-rider"
    LimitRequestBody 5242880
</Location>
```

ตรวจและโหลดค่าใหม่: `sudo apachectl configtest && sudo systemctl reload apache2` (Rocky / Alma ใช้ `httpd`) Apache เติม `X-Forwarded-For` ให้เอง

**IIS (Windows Server)**

1. ติดตั้ง [URL Rewrite](https://www.iis.net/downloads/microsoft/url-rewrite) และ [Application Request Routing (ARR)](https://www.iis.net/downloads/microsoft/application-request-routing)
2. เปิด IIS Manager > คลิกชื่อเครื่อง (ระดับบนสุด) > Application Request Routing Cache > Server Proxy Settings > ติ๊ก **Enable proxy** และ**เอาติ๊กออก**ที่ Reverse rewrite host in response headers > Apply
3. ให้ IIS ส่ง Host เดิม (Command Prompt แบบ admin):
   ```
   %windir%\system32\inetsrv\appcmd.exe set config -section:system.webServer/proxy /preserveHostHeader:"True" /commit:apphost
   ```
4. ที่เว็บไซต์ของโดเมน > URL Rewrite > View Server Variables > Add `HTTP_X_FORWARDED_PROTO`
5. เพิ่มกฎใน `web.config` ของเว็บไซต์นั้น (ใน `<system.webServer>`):
   ```xml
   <rewrite>
     <rules>
       <rule name="Health Rider" stopProcessing="true">
         <match url="^health-rider(/.*)?$" />
         <serverVariables>
           <set name="HTTP_X_FORWARDED_PROTO" value="https" />
         </serverVariables>
         <action type="Rewrite" url="http://<IP ของเครื่องนี้>:3000/health-rider{R:1}" />
       </rule>
     </rules>
   </rewrite>
   ```
   ARR เติม `X-Forwarded-For` ให้เอง และ IIS รับไฟล์ได้ถึง 30 MB โดยค่าเริ่มต้น จึงไม่ต้องแก้ขนาด

ถ้าใช้ Cloudflare หรือ load balancer อีกชั้นหน้า reverse proxy ให้ตั้ง real IP (nginx: `set_real_ip_from` + `real_ip_header CF-Connecting-IP`) เพื่อให้ระบบจำกัดการลองรหัสผ่านตาม IP จริงของผู้ใช้ ไม่ใช่ IP ของ Cloudflare

### 5. ตรวจว่าใช้งานได้

ทำตามลำดับ ถ้าข้อไหนไม่ผ่านให้ดู [แก้ปัญหาแบบโดเมน](#แก้ปัญหาแบบโดเมน)

1. **จากเครื่อง reverse proxy:** `curl http://<IP ของเครื่องนี้>:3000/health-rider/api/version` ต้องได้ JSON ที่มี `"release"`
2. **จากเครื่องใดก็ได้:** `curl https://<โดเมนของหน่วยงาน>/health-rider/api/version` ต้องได้ JSON เดียวกัน
3. เปิด `https://<โดเมนของหน่วยงาน>/health-rider` ในเบราว์เซอร์ ต้องเห็นกล่อง **เปิดใช้งานระบบ** พร้อมรหัสเครื่อง ไม่มีคำเตือนใบรับรอง และหน้าตามีสีและรูปครบ
4. ขอ token key และเปิดใช้งาน ตาม [หลังติดตั้ง ข้อ 1](#1-เปิดใช้งานด้วย-token-key)
5. เข้าสู่ระบบด้วย `admin` แล้วตั้งรหัสผ่านใหม่ ตาม [หลังติดตั้ง ข้อ 2](#2-เข้าสู่ระบบครั้งแรก)
6. ลองจากมือถือที่ใช้ 4G/5G (ไม่ใช่ Wi-Fi โรงพยาบาล) เข้าสู่ระบบด้วยบัญชีไรเดอร์ แล้วลองถ่ายรูปหลักฐาน 1 รายการ

ข้ามหัวข้อ "ติดตั้งใบรับรอง HTTPS ในมือถือไรเดอร์" ได้ เพราะใช้ใบรับรองจริงของโดเมน

### 6. ก่อนเปิดใช้จริง (production checklist)

- [ ] พอร์ต 3000 เข้าได้จากเครื่อง reverse proxy เท่านั้น (ทดสอบในข้อ 3 แล้ว)
- [ ] ไม่ได้เปิดพอร์ต 3306 (ฐานข้อมูล) หรือพอร์ตอื่นของเครื่องนี้ออกอินเทอร์เน็ต
- [ ] `http://<โดเมนของหน่วยงาน>/health-rider` เปลี่ยนเป็น `https://` อัตโนมัติ
- [ ] ใบรับรองของโดเมนต่ออายุอัตโนมัติ หรือมีคนรับผิดชอบต่ออายุก่อนหมด
- [ ] เปลี่ยนรหัสผ่าน admin แล้ว และผู้ดูแลระบบทุกคนใช้รหัสผ่านที่เดายาก ไม่ใช้ซ้ำกับระบบอื่น
- [ ] บัญชีอ่าน HOSxP มีสิทธิ์ `SELECT` อย่างเดียว
- [ ] ตั้ง[สำรองข้อมูล](#สำรองและกู้คืนข้อมูล)ทุกวัน (Task Scheduler หรือ cron) และเก็บไว้นอกเครื่อง และลองกู้คืนอย่างน้อย 1 ครั้ง
- [ ] สำรอง `.env.install` (และ `.machine-id` บน Windows) ไว้ในที่ปลอดภัย ห้ามส่งให้ใคร
- [ ] เครื่องตั้งให้ Docker เริ่มเองเมื่อเปิดเครื่อง (Windows: Docker Desktop > Settings > General > Start Docker Desktop when you sign in และตั้ง Windows ให้ sign in อัตโนมัติ หรือใช้ Linux ซึ่ง `systemctl enable docker` แล้ว)
- [ ] ลองรีสตาร์ตเครื่องแล้วเปิด `https://<โดเมนของหน่วยงาน>/health-rider` ได้เองโดยไม่ต้องทำอะไร

### เปลี่ยนเครื่องที่ติดตั้งแบบ LAN ไว้แล้ว ให้เป็นแบบโดเมน

ข้อมูลเดิมและ license อยู่ครบ ไม่ต้องขอ key ใหม่ (รหัสเครื่องไม่เปลี่ยน)

1. [สำรองข้อมูล](#สำรองและกู้คืนข้อมูล)ก่อน
2. เปิด `.env.install` ในโฟลเดอร์ `platform` ด้วย Notepad (Windows) หรือ `sudo nano .env.install` (Linux) แล้วเพิ่มหรือแก้บรรทัดเหล่านี้:
   ```
   PUBLIC_URL=https://<โดเมนของหน่วยงาน>/health-rider
   BASE_PATH=/health-rider
   WEB_BIND=0.0.0.0
   WEB_PORT=3000
   HTTPS_REPLICAS=0
   HTTPS_HOST=<โดเมนของหน่วยงาน>
   ```
3. รันตัวติดตั้งอีกครั้ง**โดยไม่ใส่** `-SkipBuild` / `--skip-build` และไม่ใส่ `-PublicUrl` / `--public-url` (ต้อง build ใหม่เพราะ path ถูก build เข้าไปในระบบ)
4. ทำข้อ 3-5 ด้านบน (firewall, reverse proxy, ตรวจ)
5. ปิดกฎ firewall พอร์ต 443 ที่ไม่ใช้แล้ว (Windows: `Remove-NetFirewallRule -DisplayName 'Health Rider HTTPS'`)

ถ้าจะกลับเป็นแบบ LAN ให้ลบ 5 บรรทัดแรกข้างบนออก ตั้ง `HTTPS_HOST=<IP ของเครื่องนี้>` แล้วรันตัวติดตั้งอีกครั้งโดยไม่ใส่ `-SkipBuild`

### อัปเดตเวอร์ชันในแบบโดเมน

ทำเหมือน[อัปเดตเป็นเวอร์ชันใหม่](#อัปเดตเป็นเวอร์ชันใหม่)ทุกอย่าง คัดลอก `.env.install` เดิมไปด้วย แล้วตัวติดตั้งจะ build ใต้ path เดิมให้เอง ไม่ต้องแก้ reverse proxy

### แก้ปัญหาแบบโดเมน

| อาการ | สาเหตุและวิธีแก้ |
| --- | --- |
| เปิดโดเมนแล้วขึ้น 502 Bad Gateway หรือ 504 | reverse proxy เชื่อมมาที่พอร์ต 3000 ไม่ได้ ทดสอบ `curl http://<IP ของเครื่องนี้>:3000/health-rider/api/version` จากเครื่อง reverse proxy ถ้าไม่ได้ ตรวจ firewall (ข้อ 3) ว่าใส่ IP ของ reverse proxy ถูก และ `WEB_BIND=0.0.0.0` ใน `.env.install` |
| ขึ้น 404 ของ Health Rider หรือหน้าเปล่า | reverse proxy ตัด path ออก ตรวจว่า nginx `proxy_pass` ไม่มี `/` ต่อท้าย หรือ IIS ส่งไปที่ `.../health-rider{R:1}` |
| ขึ้น 404 ของเว็บหลักโรงพยาบาล | กฎของ reverse proxy ไม่ทำงาน หรือมีกฎอื่นจับ path นี้ไปก่อน ย้ายกฎ Health Rider ขึ้นไปก่อนกฎอื่น |
| หน้าเว็บไม่มีสี ไม่มีรูป หรือถูกพาไปหน้าแรกของโดเมน | `BASE_PATH` ใน `.env.install` ไม่ตรงกับ path ใน reverse proxy หรือแก้ `.env.install` แล้วรันด้วย `-SkipBuild` แก้ให้ตรงกัน แล้วรันตัวติดตั้งใหม่โดยไม่ใส่ `-SkipBuild` |
| เข้าสู่ระบบแล้วเด้งกลับหน้าเข้าสู่ระบบ | เปิดผ่าน `http://` หรือ reverse proxy ไม่ส่ง `X-Forwarded-Proto: https` และ `Host` เดิม ตรวจตามข้อ 4 |
| ส่งรูปหลักฐานไม่ได้ หรือขึ้น 413 | เพิ่มขนาดไฟล์ที่ reverse proxy รับได้เป็น 5 MB ขึ้นไป (`client_max_body_size 5m`) |
| ตัวติดตั้งขึ้น ".env.install เดิมไม่ได้ตั้งไว้สำหรับ ..." | มีการติดตั้งแบบ LAN อยู่แล้ว ทำตาม[เปลี่ยนเครื่องที่ติดตั้งแบบ LAN ไว้แล้ว](#เปลี่ยนเครื่องที่ติดตั้งแบบ-lan-ไว้แล้ว-ให้เป็นแบบโดเมน) |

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
| ตัวติดตั้งขึ้น `service "migrate" didn't complete successfully` และ log มี `P1000: Authentication failed` หรือขึ้น "มีฐานข้อมูล Health Rider ของการติดตั้งครั้งก่อนอยู่แล้ว" | ฐานข้อมูลในเครื่องมาจากการติดตั้งครั้งก่อน แต่ `.env.install` ในโฟลเดอร์นี้เป็นชุดใหม่ รหัสผ่านจึงไม่ตรง ถ้าจะใช้ข้อมูลเดิม ให้คัดลอก `.env.install` (และ `.machine-id` บน Windows) จากโฟลเดอร์ `platform` ของเวอร์ชันเดิมมาวางทับ แล้วรันตัวติดตั้งอีกครั้ง ถ้าข้อมูลเดิมเป็นแค่การทดสอบ ให้รัน `docker compose -p health-rider -f compose.install.yaml --env-file .env.install down -v` (ลบข้อมูลและ license เดิมทิ้งถาวร ต้องขอ key ใหม่) แล้วรันตัวติดตั้งอีกครั้ง |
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

