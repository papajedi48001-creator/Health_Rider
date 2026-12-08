#!/usr/bin/env bash
# ติดตั้งหรืออัปเดต Health Rider บน Linux (Docker): ฐานข้อมูลเปล่า + บัญชี admin เริ่มต้น + HTTPS
# ใช้: sudo ./install/install.sh [--host <IP หรือชื่อเครื่อง>] [--https-port 443] [--yes] [--skip-build]
#      sudo ./install/install.sh --public-url https://<โดเมนของหน่วยงาน>/health-rider   (เปิดผ่านโดเมนและ reverse proxy ของหน่วยงาน)
# --skip-build ใช้ image ที่เตรียมไว้แล้ว (เช่น โหลดจากไฟล์ด้วย docker load สำหรับเครื่องที่ไม่มีอินเทอร์เน็ต)
# รันซ้ำในโฟลเดอร์ของเวอร์ชันใหม่เพื่ออัปเดต: ใช้ .env.install เดิม ข้อมูลเดิมอยู่ครบ ไม่สร้าง admin ซ้ำ
set -euo pipefail

cd "$(dirname "$0")/.."
ENV_FILE=.env.install
PROJECT=health-rider
HOST_ARG=""
PUBLIC_URL_ARG=""
HTTPS_PORT_ARG=""
ASSUME_YES=0
BUILD=--build

while [ $# -gt 0 ]; do
  case "$1" in
    --host) HOST_ARG="${2:-}"; shift 2 ;;
    --public-url) PUBLIC_URL_ARG="${2:-}"; shift 2 ;;
    --https-port) HTTPS_PORT_ARG="${2:-}"; shift 2 ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    --skip-build) BUILD=""; shift ;;
    -h|--help) sed -n '2,6p' "$0"; exit 0 ;;
    *) echo "ไม่รู้จักตัวเลือก $1" >&2; exit 2 ;;
  esac
done

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nผิดพลาด: %s\n' "$*" >&2; exit 1; }
# Random text of length $1 from the characters in $2. Reads a fixed amount, so no pipe is cut short (pipefail).
random() {
  local text=""
  while [ "${#text}" -lt "$1" ]; do text+="$(head -c 1024 /dev/urandom | LC_ALL=C tr -dc "$2")"; done
  printf '%s' "${text:0:$1}"
}

say "ตรวจ Docker"
command -v docker >/dev/null || die "ไม่พบ docker ติดตั้ง Docker Engine ก่อน (ดู install/README.md)"
docker compose version >/dev/null 2>&1 || die "ไม่พบ docker compose v2 ติดตั้ง docker-compose-plugin ก่อน"
docker info >/dev/null 2>&1 || die "เรียก Docker ไม่ได้ รันด้วย sudo หรือเพิ่มผู้ใช้เข้ากลุ่ม docker และตรวจว่า dockerd ทำงานอยู่"
[ -s /etc/machine-id ] || die "ไม่พบ /etc/machine-id (ใช้สร้างรหัสเครื่องสำหรับ license) สร้างด้วย: sudo systemd-machine-id-setup"

# The domain setup: https://<domain>/<path> served by the hospital's reverse proxy, which forwards to port 3000 here.
public_url="" base_path=""
if [ -n "$PUBLIC_URL_ARG" ]; then
  public_url="${PUBLIC_URL_ARG%/}"
  case "$public_url" in https://*) ;; *) die "--public-url ต้องขึ้นต้นด้วย https:// เช่น https://<โดเมนของหน่วยงาน>/health-rider" ;; esac
  rest="${public_url#https://}"
  domain="${rest%%/*}"
  [ "$rest" = "$domain" ] && base_path="" || base_path="/${rest#*/}"
  [ -n "$domain" ] || die "--public-url ไม่มีชื่อโดเมน"
  printf '%s' "$base_path" | grep -Eq '^(/[A-Za-z0-9._-]+)*$' || die "path ใน --public-url ใช้ได้เฉพาะ a-z 0-9 . _ - เช่น /health-rider"
fi

# A database from an earlier install keeps that install's passwords; a new .env.install would not match them.
if [ ! -f "$ENV_FILE" ] && docker volume inspect "${PROJECT}_health-rider-db" >/dev/null 2>&1; then
  die "เครื่องนี้มีฐานข้อมูล Health Rider ของการติดตั้งครั้งก่อนอยู่แล้ว แต่โฟลเดอร์นี้ไม่มี $ENV_FILE ที่ใช้กับฐานข้อมูลนั้น
    ใช้ข้อมูลเดิม (อัปเดตเวอร์ชัน): คัดลอก $ENV_FILE จากโฟลเดอร์ platform ของเวอร์ชันเดิมมาไว้ที่นี่ แล้วรันตัวติดตั้งอีกครั้ง
    เริ่มใหม่และลบข้อมูลเดิมทิ้งถาวร (บัญชีผู้ใช้ งานส่งยา และ license เดิมหายหมด ต้องขอ key ใหม่):
      docker compose -p $PROJECT down
      docker volume rm ${PROJECT}_health-rider-db ${PROJECT}_health-rider-evidence
    แล้วรันตัวติดตั้งอีกครั้ง"
fi

if [ -f "$ENV_FILE" ]; then
  say "พบ $ENV_FILE เดิม ใช้ค่าเดิม (อัปเดตเวอร์ชัน)"
  [ -z "$public_url" ] || grep -q "^PUBLIC_URL=$public_url\$" "$ENV_FILE" || die "$ENV_FILE เดิมไม่ได้ตั้งไว้สำหรับ $public_url
    แก้ค่า PUBLIC_URL, BASE_PATH, WEB_BIND และ HTTPS_REPLICAS ใน $ENV_FILE ตามคู่มือหัวข้อ \"ติดตั้งใต้โดเมนของหน่วยงาน\" แล้วรันตัวติดตั้งอีกครั้งโดยไม่ใส่ --public-url"
elif [ -n "$public_url" ]; then
  say "สร้าง $ENV_FILE สำหรับเปิดผ่าน $public_url (รหัสผ่านฐานข้อมูลและ secret สุ่มใหม่)"
  umask 077
  cat > "$ENV_FILE" <<CONF
# สร้างโดย install/install.sh เมื่อ $(date '+%Y-%m-%d %H:%M') ห้ามส่งไฟล์นี้ให้ใคร และสำรองไว้คู่กับข้อมูล
MARIADB_PASSWORD=$(random 32 'A-Za-z0-9')
MARIADB_ROOT_PASSWORD=$(random 32 'A-Za-z0-9')
AUTH_SECRET=$(random 64 'A-Za-z0-9')
# เปิดผ่านโดเมนของหน่วยงาน: reverse proxy รับ HTTPS แล้วส่งต่อมาที่พอร์ต WEB_PORT ของเครื่องนี้
PUBLIC_URL=$public_url
BASE_PATH=$base_path
WEB_BIND=0.0.0.0
WEB_PORT=3000
HTTPS_REPLICAS=0
HTTPS_HOST=$domain
HTTPS_PORT=8443
DOCKER_SUBNET=10.250.252.0/24
MACHINE_ID_FILE=/etc/machine-id
HOS_DATABASE_URL=
HOS_ELIGIBLE_ITEM_CODES=
CONF
  chmod 600 "$ENV_FILE"
else
  detected="$(hostname -I 2>/dev/null | awk '{print $1}')"
  host="${HOST_ARG:-${detected:-localhost}}"
  if [ -z "$HOST_ARG" ] && [ "$ASSUME_YES" -eq 0 ] && [ -t 0 ]; then
    read -r -p "IP หรือชื่อเครื่องที่มือถือและคอมพิวเตอร์ใช้เปิดระบบ [$host]: " answer
    host="${answer:-$host}"
  fi
  https_port="${HTTPS_PORT_ARG:-443}"
  say "สร้าง $ENV_FILE (รหัสผ่านฐานข้อมูลและ secret สุ่มใหม่)"
  umask 077
  cat > "$ENV_FILE" <<CONF
# สร้างโดย install/install.sh เมื่อ $(date '+%Y-%m-%d %H:%M') ห้ามส่งไฟล์นี้ให้ใคร และสำรองไว้คู่กับข้อมูล
MARIADB_PASSWORD=$(random 32 'A-Za-z0-9')
MARIADB_ROOT_PASSWORD=$(random 32 'A-Za-z0-9')
AUTH_SECRET=$(random 64 'A-Za-z0-9')
HTTPS_HOST=$host
HTTPS_PORT=$https_port
WEB_PORT=3000
DOCKER_SUBNET=10.250.252.0/24
MACHINE_ID_FILE=/etc/machine-id
HOS_DATABASE_URL=
HOS_ELIGIBLE_ITEM_CODES=
CONF
  chmod 600 "$ENV_FILE"
fi

# shellcheck disable=SC1090
set -a; . "./$ENV_FILE"; set +a
compose() { docker compose -p "$PROJECT" -f compose.install.yaml --env-file "$ENV_FILE" "$@"; }

# A Docker network left by another project on the same subnet stops compose with "Pool overlaps".
subnet="${DOCKER_SUBNET:-10.250.252.0/24}"
clash="$(docker network ls -q | xargs -r docker network inspect --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}} {{end}}' 2>/dev/null \
  | awk -v s="$subnet" -v own="${PROJECT}_default" '$1 != own { for (i = 2; i <= NF; i++) if ($i == s) print $1 }' | head -n 1)"
if [ -n "$clash" ]; then
  die "วงเครือข่าย $subnet ซ้ำกับเครือข่าย Docker \"$clash\" ที่มีอยู่แล้ว
    ถ้าไม่ใช้เครือข่ายนั้นแล้ว:  docker network rm $clash  (หรือ docker network prune -f ลบทุกเครือข่ายที่ไม่มี container ใช้)
    หรือแก้ DOCKER_SUBNET ใน $ENV_FILE เป็นวงอื่นที่ไม่ซ้ำ เช่น 10.250.253.0/24
    แล้วรันตัวติดตั้งอีกครั้ง"
fi

say "สร้างและเริ่มระบบ (ครั้งแรกใช้เวลา 5-15 นาที)"
if ! compose up -d $BUILD; then
  compose logs --tail 30 migrate
  if compose logs migrate 2>/dev/null | grep -q P1000; then
    die "รหัสผ่านฐานข้อมูลใน $ENV_FILE ไม่ตรงกับฐานข้อมูลที่มีอยู่ในเครื่อง (ฐานข้อมูลมาจากการติดตั้งครั้งก่อน)
    ใช้ข้อมูลเดิม: คัดลอก $ENV_FILE จากโฟลเดอร์ platform ของเวอร์ชันเดิมมาวางทับที่นี่ แล้วรันตัวติดตั้งอีกครั้ง
    เริ่มใหม่และลบข้อมูลเดิมทิ้งถาวร (ต้องขอ license key ใหม่):  docker compose -p $PROJECT -f compose.install.yaml --env-file $ENV_FILE down -v  แล้วรันตัวติดตั้งอีกครั้ง"
  fi
  die "เริ่มระบบไม่สำเร็จ ดู log ด้านบน และหัวข้อแก้ปัญหาใน install/README.md"
fi

say "รอให้ระบบพร้อม"
ready=0
for _ in $(seq 1 90); do
  if curl -fsS "http://127.0.0.1:${WEB_PORT:-3000}${BASE_PATH:-}/api/version" >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[ "$ready" -eq 1 ] || { compose logs --tail 40 migrate web; die "ระบบไม่ตอบภายใน 3 นาที ดู log ด้านบน"; }

say "สร้างบัญชีผู้ดูแลระบบเริ่มต้น"
admin_password="$(random 16 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789')"
created="$(compose run --rm -T -e INITIAL_ADMIN_USERNAME=admin -e INITIAL_ADMIN_PASSWORD="$admin_password" migrate npm run --silent db:create-admin)"
echo "$created"

# Phones trust the HTTPS certificate once this root certificate is installed on them (LAN setup only).
if [ "${HTTPS_REPLICAS:-1}" != "0" ]; then
  compose cp https:/data/caddy/pki/authorities/local/root.crt ./health-rider-root-ca.crt >/dev/null 2>&1 && chmod 644 ./health-rider-root-ca.crt || true
fi

port_suffix=""
[ "${HTTPS_PORT:-443}" = "443" ] || port_suffix=":${HTTPS_PORT}"
version="$(curl -fsS "http://127.0.0.1:${WEB_PORT:-3000}${BASE_PATH:-}/api/version" | sed -n 's/.*"release":"\([^"]*\)".*/\1/p')"

cat <<DONE

============================================================
 ติดตั้ง Health Rider เวอร์ชัน ${version:-?} เรียบร้อย
============================================================
 เปิดระบบ:  ${PUBLIC_URL:-https://${HTTPS_HOST}${port_suffix}}
DONE
if printf '%s' "$created" | grep -q '^Created admin account'; then
  cat <<DONE
 บัญชีผู้ดูแลระบบ:  admin
 รหัสผ่านชั่วคราว:  ${admin_password}
   (เข้าครั้งแรกระบบจะให้ตั้งรหัสใหม่ รหัสนี้แสดงครั้งเดียว จดไว้ก่อนปิดหน้าต่าง)
DONE
else
  echo " บัญชีผู้ดูแลระบบ:  ใช้บัญชีเดิม (มี admin อยู่แล้ว)"
fi
if [ -n "${PUBLIC_URL:-}" ]; then
  app_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  cat <<DONE

 ขั้นต่อไป (เปิดผ่านโดเมน ดูคู่มือหัวข้อ "ติดตั้งใต้โดเมนของหน่วยงาน")
 1. ตั้ง reverse proxy ของ ${HTTPS_HOST} ให้ส่ง ${BASE_PATH:-/} ไปที่ http://${app_ip:-<IP ของเครื่องนี้>}:${WEB_PORT:-3000} โดยไม่ตัด path
 2. เปิดพอร์ต ${WEB_PORT:-3000} ของเครื่องนี้ให้เฉพาะ IP ของเครื่อง reverse proxy
 3. เปิด ${PUBLIC_URL} ส่งรหัสเครื่องให้ผู้พัฒนาเพื่อขอ token key แล้ววางในกล่อง "เปิดใช้งานระบบ"
 ทดสอบจากเครื่องนี้ได้ที่ http://127.0.0.1:${WEB_PORT:-3000}${BASE_PATH:-}/login
============================================================
DONE
  exit 0
fi
cat <<DONE

 ขั้นต่อไป
 1. เปิดลิงก์ด้านบน จะเห็นกล่อง "เปิดใช้งานระบบ" พร้อม "รหัสเครื่อง" (HR-XXXX-XXXX-XXXX)
 2. ส่งรหัสเครื่องให้ผู้พัฒนาเพื่อขอ token key แล้ววางในกล่องนั้น
 3. ติดตั้งใบรับรอง health-rider-root-ca.crt ในโฟลเดอร์นี้ลงมือถือไรเดอร์ (ดูคู่มือ)
============================================================
DONE
