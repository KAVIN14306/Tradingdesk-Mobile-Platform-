#!/usr/bin/env bash
# Makes the extra private IPs (added in the Oracle console) usable by this server, and keeps them after a reboot.
# Usage:  sudo bash scripts/setup-secondary-ips.sh 10.0.0.21 10.0.0.22 10.0.0.23
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
[ "$#" -ge 1 ] || { echo "Give at least one private IP, for example: sudo bash $0 10.0.0.21 10.0.0.22"; exit 1; }
IFACE=$(ip -o -4 route show to default | awk '{print $5}' | head -1)
PREFIX=$(ip -o -4 addr show dev "$IFACE" | awk '{print $4}' | head -1 | cut -d/ -f2)
echo "Interface $IFACE, subnet prefix /$PREFIX"
LIST="/etc/tradingdesk-ips.list"; touch "$LIST"
for ip in "$@"; do
  [[ "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "Not an IPv4 address: $ip"; exit 1; }
  grep -qx "$ip" "$LIST" || echo "$ip" >> "$LIST"
done
cat > /usr/local/bin/tradingdesk-ips <<SCRIPT
#!/usr/bin/env bash
IFACE=\$(ip -o -4 route show to default | awk '{print \$5}' | head -1)
while read -r ip; do [ -n "\$ip" ] && { ip addr show dev "\$IFACE" | grep -q "inet \$ip/" || ip addr add "\$ip/$PREFIX" dev "\$IFACE"; }; done < $LIST
SCRIPT
chmod +x /usr/local/bin/tradingdesk-ips
cat > /etc/systemd/system/tradingdesk-ips.service <<UNIT
[Unit]
Description=TradingDesk secondary IPs
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/bin/tradingdesk-ips
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable --now tradingdesk-ips.service
echo; echo "IPs now on $IFACE:"; ip -o -4 addr show dev "$IFACE" | awk '{print "  " $4}'
