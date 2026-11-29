import errno
import os
import socket
import sys
from pathlib import Path

if os.listdir("/sys/class/net") != ["lo"]:
    raise SystemExit("unexpected network interface")
routes = Path("/proc/net/route").read_text().splitlines()[1:]
if any(line.split()[0] != "lo" for line in routes if line.strip()):
    raise SystemExit("non-loopback IPv4 route")
ipv6 = Path("/proc/net/ipv6_route")
if not ipv6.exists():
    raise SystemExit("IPv6 route evidence missing")
if any(line.split()[-1] != "lo" for line in ipv6.read_text().splitlines() if line.strip()):
    raise SystemExit("non-loopback IPv6 route")
if sys.argv[1] == "inert":
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        with socket.create_connection(listener.getsockname(), 2):
            conn, _ = listener.accept()
            conn.close()
elif sys.argv[1] == "postgres":
    with socket.create_connection(("127.0.0.1", 5432), 2):
        pass
else:
    raise SystemExit("unexpected probe mode")
print("loopback control OK")
for family, ip in [(socket.AF_INET, "192.0.2.1"), (socket.AF_INET6, "2001:db8::1")]:
    try:
        with socket.socket(family, socket.SOCK_STREAM) as sock:
            sock.settimeout(2)
            sock.connect((ip, 443))
    except OSError as exc:
        if exc.errno not in {errno.ENETUNREACH, errno.EHOSTUNREACH}:
            raise
        print(f"numeric egress denied family={family.name} errno={exc.errno}")
    else:
        raise SystemExit("unexpected external connection")
