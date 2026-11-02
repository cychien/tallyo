#!/bin/sh
# First boot of the ClickHouse host (Terraform user_data, ignored after creation). Lightsail runs user
# data with sh after a preamble of its own, so the body is written out and run with bash.
cat > /root/tallyo-clickhouse-init <<'TALLYO_INIT'
#!/bin/bash
set -euo pipefail

# Data disk: the one disk that is not the root disk (/dev/xvdf to the API, NVMe on Nitro). Format once,
# mount at /var/lib/clickhouse before the package creates it.
root_disk=/dev/$(lsblk -no PKNAME "$(findmnt -no SOURCE /)")
DEVICE=
for _ in $(seq 1 60); do
  DEVICE=$(lsblk -dnpo NAME,TYPE | awk -v root="$root_disk" '$2 == "disk" && $1 != root { print $1; exit }')
  [ -n "$DEVICE" ] && break
  sleep 5
done
[ -n "$DEVICE" ] || { echo "The data disk never appeared" >&2; exit 1; }
if ! blkid "$DEVICE" >/dev/null 2>&1; then mkfs.ext4 -L chdata "$DEVICE"; fi
mkdir -p /var/lib/clickhouse
grep -q "LABEL=chdata" /etc/fstab || echo "LABEL=chdata /var/lib/clickhouse ext4 defaults,noatime,nofail 0 2" >> /etc/fstab
mount -a
findmnt /var/lib/clickhouse >/dev/null

apt-get update
apt-get install -y apt-transport-https ca-certificates curl gnupg
curl -fsSL 'https://packages.clickhouse.com/rpm/lts/repodata/repomd.xml.key' | gpg --dearmor -o /usr/share/keyrings/clickhouse-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/clickhouse-keyring.gpg] https://packages.clickhouse.com/deb stable main" > /etc/apt/sources.list.d/clickhouse.list
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y \
  clickhouse-server=${clickhouse_version} clickhouse-client=${clickhouse_version} clickhouse-common-static=${clickhouse_version}
apt-mark hold clickhouse-server clickhouse-client clickhouse-common-static

mkdir -p /etc/clickhouse-server/certs
cat > /etc/clickhouse-server/certs/origin.pem <<'PEM'
${origin_cert}
PEM
cat > /etc/clickhouse-server/certs/origin.key <<'PEM'
${origin_key}
PEM
chown -R clickhouse:clickhouse /etc/clickhouse-server/certs /var/lib/clickhouse
chmod 600 /etc/clickhouse-server/certs/origin.key

cat > /etc/clickhouse-server/config.d/tallyo.xml <<'XML'
${config_xml}
XML

# tallyo_owner runs migrations and creates the role users (pnpm ch:migrate); default is local only.
cat > /etc/clickhouse-server/users.d/tallyo.xml <<'XML'
<clickhouse>
  <users>
    <default>
      <networks replace="replace"><ip>::1</ip><ip>127.0.0.1</ip></networks>
      <access_management>0</access_management>
    </default>
    <tallyo_owner>
      <password_sha256_hex>${owner_password_sha256}</password_sha256_hex>
      <networks><ip>::/0</ip></networks>
      <access_management>1</access_management>
      <named_collection_control>1</named_collection_control>
      <profile>default</profile>
      <quota>default</quota>
    </tallyo_owner>
  </users>
</clickhouse>
XML

systemctl enable clickhouse-server
systemctl restart clickhouse-server
TALLYO_INIT
chmod 700 /root/tallyo-clickhouse-init
/bin/bash /root/tallyo-clickhouse-init
rm -f /root/tallyo-clickhouse-init
