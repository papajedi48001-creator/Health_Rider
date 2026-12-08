# ติดตั้งหรืออัปเดต Health Rider บน Windows (Docker Desktop): ฐานข้อมูลเปล่า + บัญชี admin เริ่มต้น + HTTPS
# ใช้: ดับเบิลคลิก install\install.cmd หรือ
#   powershell -ExecutionPolicy Bypass -File install\install.ps1 [-HostName <IP หรือชื่อเครื่อง>] [-HttpsPort 443] [-Yes] [-SkipBuild]
#   powershell -ExecutionPolicy Bypass -File install\install.ps1 -PublicUrl https://<โดเมนของหน่วยงาน>/health-rider   (เปิดผ่านโดเมนและ reverse proxy ของหน่วยงาน)
# -SkipBuild ใช้ image ที่เตรียมไว้แล้ว (เช่น โหลดจากไฟล์ด้วย docker load สำหรับเครื่องที่ไม่มีอินเทอร์เน็ต)
# รันซ้ำในโฟลเดอร์ของเวอร์ชันใหม่เพื่ออัปเดต: ใช้ .env.install เดิม ข้อมูลเดิมอยู่ครบ ไม่สร้าง admin ซ้ำ
param(
  [string]$HostName = '',
  [string]$PublicUrl = '',
  [int]$HttpsPort = 443,
  [switch]$Yes,
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..')
$EnvFile = '.env.install'
$Project = 'health-rider'
$NoBom = New-Object Text.UTF8Encoding($false)

function Say($text) { Write-Host ''; Write-Host "==> $text" -ForegroundColor Cyan }
function Die($text) { Write-Host ''; Write-Host "ผิดพลาด: $text" -ForegroundColor Red; exit 1 }
function RandomText([int]$length, [string]$alphabet) {
  $bytes = New-Object byte[] ($length * 2)
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes[0..($length - 1)] | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}
# Runs docker with all output hidden and returns its exit code. Windows PowerShell 5.1 turns redirected
# stderr from a native command into errors, which 'Stop' would make fatal, so relax it for this call.
function DockerQuiet {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & docker @args *> $null } finally { $ErrorActionPreference = $previous }
  return $LASTEXITCODE
}
function Compose { & docker compose -p $Project -f compose.install.yaml --env-file $EnvFile @args; if ($LASTEXITCODE -ne 0) { throw "docker compose $($args -join ' ') ไม่สำเร็จ" } }

Say 'ตรวจ Docker Desktop'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Die 'ไม่พบ docker ติดตั้ง Docker Desktop ก่อน (ดู install\README.md)' }
if ((DockerQuiet info) -ne 0) { Die 'เรียก Docker ไม่ได้ เปิด Docker Desktop ให้ขึ้นว่า Engine running ก่อน' }

# The Windows machine GUID stands in for Linux's /etc/machine-id in the license installation ID.
$guid = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Cryptography' -Name MachineGuid).MachineGuid
if (-not $guid) { Die 'อ่าน MachineGuid ของ Windows ไม่ได้' }
[IO.File]::WriteAllText((Join-Path (Get-Location) '.machine-id'), ($guid -replace '-', '').ToLower() + "`n", $NoBom)

# The domain setup: https://<domain>/<path> served by the hospital's reverse proxy, which forwards to port 3000 here.
$domain = ''; $basePath = ''
if ($PublicUrl) {
  $PublicUrl = $PublicUrl.TrimEnd('/')
  if ($PublicUrl -notmatch '^https://([^/]+)((/[A-Za-z0-9._-]+)*)$') { Die '-PublicUrl ต้องเป็น https://<โดเมน>/<path> เช่น https://<โดเมนของหน่วยงาน>/health-rider (path ใช้ได้เฉพาะ a-z 0-9 . _ -)' }
  $domain = $Matches[1]; $basePath = $Matches[2]
}

# A database from an earlier install keeps that install's passwords; a new .env.install would not match them.
if (-not (Test-Path $EnvFile) -and (DockerQuiet volume inspect "${Project}_health-rider-db") -eq 0) {
  Die "เครื่องนี้มีฐานข้อมูล Health Rider ของการติดตั้งครั้งก่อนอยู่แล้ว แต่โฟลเดอร์นี้ไม่มี $EnvFile ที่ใช้กับฐานข้อมูลนั้น`n    ใช้ข้อมูลเดิม (อัปเดตเวอร์ชัน): คัดลอก $EnvFile และ .machine-id จากโฟลเดอร์ platform ของเวอร์ชันเดิมมาไว้ที่นี่ แล้วรันตัวติดตั้งอีกครั้ง`n    เริ่มใหม่และลบข้อมูลเดิมทิ้งถาวร (บัญชีผู้ใช้ งานส่งยา และ license เดิมหายหมด ต้องขอ key ใหม่):`n      docker compose -p $Project down`n      docker volume rm ${Project}_health-rider-db ${Project}_health-rider-evidence`n    แล้วรันตัวติดตั้งอีกครั้ง"
}

if (Test-Path $EnvFile) {
  Say "พบ $EnvFile เดิม ใช้ค่าเดิม (อัปเดตเวอร์ชัน)"
  if ($PublicUrl -and -not (Select-String -Path $EnvFile -Pattern ('^PUBLIC_URL=' + [regex]::Escape($PublicUrl) + '$') -Quiet)) {
    Die "$EnvFile เดิมไม่ได้ตั้งไว้สำหรับ $PublicUrl`n    แก้ค่า PUBLIC_URL, BASE_PATH, WEB_BIND และ HTTPS_REPLICAS ใน $EnvFile ตามคู่มือหัวข้อ `"ติดตั้งใต้โดเมนของหน่วยงาน`" แล้วรันตัวติดตั้งอีกครั้งโดยไม่ใส่ -PublicUrl"
  }
} elseif ($PublicUrl) {
  Say "สร้าง $EnvFile สำหรับเปิดผ่าน $PublicUrl (รหัสผ่านฐานข้อมูลและ secret สุ่มใหม่)"
  $alnum = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  $lines = @(
    "# สร้างโดย install\install.ps1 เมื่อ $(Get-Date -Format 'yyyy-MM-dd HH:mm') ห้ามส่งไฟล์นี้ให้ใคร และสำรองไว้คู่กับข้อมูล",
    "MARIADB_PASSWORD=$(RandomText 32 $alnum)",
    "MARIADB_ROOT_PASSWORD=$(RandomText 32 $alnum)",
    "AUTH_SECRET=$(RandomText 64 $alnum)",
    '# เปิดผ่านโดเมนของหน่วยงาน: reverse proxy รับ HTTPS แล้วส่งต่อมาที่พอร์ต WEB_PORT ของเครื่องนี้',
    "PUBLIC_URL=$PublicUrl",
    "BASE_PATH=$basePath",
    'WEB_BIND=0.0.0.0',
    'WEB_PORT=3000',
    'HTTPS_REPLICAS=0',
    "HTTPS_HOST=$domain",
    'HTTPS_PORT=8443',
    'DOCKER_SUBNET=10.250.252.0/24',
    'MACHINE_ID_FILE=./.machine-id',
    'HOS_DATABASE_URL=',
    'HOS_ELIGIBLE_ITEM_CODES='
  )
  [IO.File]::WriteAllText((Join-Path (Get-Location) $EnvFile), ($lines -join "`n") + "`n", $NoBom)
} else {
  $detected = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback' } |
    Select-Object -First 1).IPAddress
  $chosen = if ($HostName) { $HostName } elseif ($detected) { $detected } else { 'localhost' }
  if (-not $HostName -and -not $Yes) {
    $answer = Read-Host "IP หรือชื่อเครื่องที่มือถือและคอมพิวเตอร์ใช้เปิดระบบ [$chosen]"
    if ($answer) { $chosen = $answer }
  }
  Say "สร้าง $EnvFile (รหัสผ่านฐานข้อมูลและ secret สุ่มใหม่)"
  $alnum = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  $lines = @(
    "# สร้างโดย install\install.ps1 เมื่อ $(Get-Date -Format 'yyyy-MM-dd HH:mm') ห้ามส่งไฟล์นี้ให้ใคร และสำรองไว้คู่กับข้อมูล",
    "MARIADB_PASSWORD=$(RandomText 32 $alnum)",
    "MARIADB_ROOT_PASSWORD=$(RandomText 32 $alnum)",
    "AUTH_SECRET=$(RandomText 64 $alnum)",
    "HTTPS_HOST=$chosen",
    "HTTPS_PORT=$HttpsPort",
    'WEB_PORT=3000',
    'DOCKER_SUBNET=10.250.252.0/24',
    'MACHINE_ID_FILE=./.machine-id',
    'HOS_DATABASE_URL=',
    'HOS_ELIGIBLE_ITEM_CODES='
  )
  [IO.File]::WriteAllText((Join-Path (Get-Location) $EnvFile), ($lines -join "`n") + "`n", $NoBom)
}

$settings = @{}
Get-Content $EnvFile | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object { $name, $value = $_ -split '=', 2; $settings[$name] = $value }
$webPort = if ($settings['WEB_PORT']) { $settings['WEB_PORT'] } else { '3000' }
$appBase = "http://127.0.0.1:$webPort$($settings['BASE_PATH'])"
$viaDomain = $settings['HTTPS_REPLICAS'] -eq '0'

# A Docker network left by another project on the same subnet stops compose with "Pool overlaps".
$subnet = if ($settings['DOCKER_SUBNET']) { $settings['DOCKER_SUBNET'] } else { '10.250.252.0/24' }
$previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
$networks = @(& docker network ls -q 2>$null)
$clash = if ($networks.Count) {
  & docker network inspect --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}} {{end}}' @networks 2>$null |
    ForEach-Object { $parts = -split $_; if ($parts[0] -ne "${Project}_default" -and $parts[1..($parts.Count)] -contains $subnet) { $parts[0] } } |
    Select-Object -First 1
}
$ErrorActionPreference = $previous
if ($clash) {
  Die "วงเครือข่าย $subnet ซ้ำกับเครือข่าย Docker `"$clash`" ที่มีอยู่แล้ว`n    ถ้าไม่ใช้เครือข่ายนั้นแล้ว:  docker network rm $clash  (หรือ docker network prune -f ลบทุกเครือข่ายที่ไม่มี container ใช้)`n    หรือแก้ DOCKER_SUBNET ใน $EnvFile เป็นวงอื่นที่ไม่ซ้ำ เช่น 10.250.253.0/24`n    แล้วรันตัวติดตั้งอีกครั้ง"
}

Say 'สร้างและเริ่มระบบ (ครั้งแรกใช้เวลา 5-15 นาที)'
try {
  if ($SkipBuild) { Compose up -d } else { Compose up -d --build }
} catch {
  $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  & docker compose -p $Project -f compose.install.yaml --env-file $EnvFile logs --tail 30 migrate 2>&1 | Write-Host
  $migrateLog = (& docker compose -p $Project -f compose.install.yaml --env-file $EnvFile logs migrate 2>&1) -join "`n"
  $ErrorActionPreference = $previous
  if ($migrateLog -match 'P1000') {
    Die "รหัสผ่านฐานข้อมูลใน $EnvFile ไม่ตรงกับฐานข้อมูลที่มีอยู่ในเครื่อง (ฐานข้อมูลมาจากการติดตั้งครั้งก่อน)`n    ใช้ข้อมูลเดิม: คัดลอก $EnvFile และ .machine-id จากโฟลเดอร์ platform ของเวอร์ชันเดิมมาวางทับที่นี่ แล้วรันตัวติดตั้งอีกครั้ง`n    เริ่มใหม่และลบข้อมูลเดิมทิ้งถาวร (ต้องขอ license key ใหม่):  docker compose -p $Project -f compose.install.yaml --env-file $EnvFile down -v  แล้วรันตัวติดตั้งอีกครั้ง"
  }
  Die 'เริ่มระบบไม่สำเร็จ ดู log ด้านบน และหัวข้อแก้ปัญหาใน install\README.md'
}

Say 'รอให้ระบบพร้อม'
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
  try { Invoke-RestMethod "$appBase/api/version" -TimeoutSec 5 | Out-Null; $ready = $true; break } catch { Start-Sleep -Seconds 2 }
}
if (-not $ready) { Compose logs --tail 40 migrate web; Die 'ระบบไม่ตอบภายใน 3 นาที ดู log ด้านบน' }

Say 'สร้างบัญชีผู้ดูแลระบบเริ่มต้น'
$adminPassword = RandomText 16 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
$created = (Compose run --rm -T -e INITIAL_ADMIN_USERNAME=admin -e "INITIAL_ADMIN_PASSWORD=$adminPassword" migrate npm run --silent db:create-admin) -join "`n"
Write-Host $created

# Phones trust the HTTPS certificate once this root certificate is installed on them (LAN setup only).
if (-not $viaDomain) { DockerQuiet compose -p $Project -f compose.install.yaml --env-file $EnvFile cp https:/data/caddy/pki/authorities/local/root.crt ./health-rider-root-ca.crt | Out-Null }

# Let phones and other computers reach HTTPS through Windows Firewall (needs an administrator window).
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$httpsPort = $settings['HTTPS_PORT']
if (-not $viaDomain -and $admin -and -not (Get-NetFirewallRule -DisplayName 'Health Rider HTTPS' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'Health Rider HTTPS' -Direction Inbound -Protocol TCP -LocalPort $httpsPort -Action Allow -Profile Domain,Private | Out-Null
}

$version = try { (Invoke-RestMethod "$appBase/api/version").release } catch { '?' }
$suffix = if ($httpsPort -eq '443') { '' } else { ":$httpsPort" }
Write-Host ''
Write-Host '============================================================'
Write-Host " ติดตั้ง Health Rider เวอร์ชัน $version เรียบร้อย" -ForegroundColor Green
Write-Host '============================================================'
if ($viaDomain) { Write-Host " เปิดระบบ:  $($settings['PUBLIC_URL'])" } else { Write-Host " เปิดระบบ:  https://$($settings['HTTPS_HOST'])$suffix" }
if ($created -match '(?m)^Created admin account') {
  Write-Host ' บัญชีผู้ดูแลระบบ:  admin'
  Write-Host " รหัสผ่านชั่วคราว:  $adminPassword" -ForegroundColor Yellow
  Write-Host '   (เข้าครั้งแรกระบบจะให้ตั้งรหัสใหม่ รหัสนี้แสดงครั้งเดียว จดไว้ก่อนปิดหน้าต่าง)'
} else {
  Write-Host ' บัญชีผู้ดูแลระบบ:  ใช้บัญชีเดิม (มี admin อยู่แล้ว)'
}
if ($viaDomain) {
  $appIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback' } |
    Select-Object -First 1).IPAddress
  $path = if ($settings['BASE_PATH']) { $settings['BASE_PATH'] } else { '/' }
  Write-Host ''
  Write-Host ' ขั้นต่อไป (เปิดผ่านโดเมน ดูคู่มือหัวข้อ "ติดตั้งใต้โดเมนของหน่วยงาน")'
  Write-Host " 1. ตั้ง reverse proxy ของ $($settings['HTTPS_HOST']) ให้ส่ง $path ไปที่ http://$($appIp):$webPort โดยไม่ตัด path"
  Write-Host " 2. เปิดพอร์ต $webPort ของเครื่องนี้ให้เฉพาะ IP ของเครื่อง reverse proxy (PowerShell แบบ Run as administrator):"
  Write-Host "    New-NetFirewallRule -DisplayName 'Health Rider proxy' -Direction Inbound -Protocol TCP -LocalPort $webPort -RemoteAddress <IP ของ reverse proxy> -Action Allow"
  Write-Host " 3. เปิด $($settings['PUBLIC_URL']) ส่งรหัสเครื่องให้ผู้พัฒนาเพื่อขอ token key แล้ววางในกล่อง `"เปิดใช้งานระบบ`""
  Write-Host " ทดสอบจากเครื่องนี้ได้ที่ $appBase/login"
  Write-Host '============================================================'
  exit 0
}
if (-not $admin) { Write-Host " ถ้ามือถือเปิดไม่ได้: เปิด PowerShell แบบ Run as administrator แล้วรัน New-NetFirewallRule -DisplayName 'Health Rider HTTPS' -Direction Inbound -Protocol TCP -LocalPort $httpsPort -Action Allow" }
Write-Host ''
Write-Host ' ขั้นต่อไป'
Write-Host ' 1. เปิดลิงก์ด้านบน จะเห็นกล่อง "เปิดใช้งานระบบ" พร้อม "รหัสเครื่อง" (HR-XXXX-XXXX-XXXX)'
Write-Host ' 2. ส่งรหัสเครื่องให้ผู้พัฒนาเพื่อขอ token key แล้ววางในกล่องนั้น'
Write-Host ' 3. ติดตั้งใบรับรอง health-rider-root-ca.crt ในโฟลเดอร์นี้ลงมือถือไรเดอร์ (ดูคู่มือ)'
Write-Host '============================================================'
