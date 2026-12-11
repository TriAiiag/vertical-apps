"""Active socket controls in the verified Docker guest network namespace."""

import errno
import os
import socket
import sys
from pathlib import Path

TARGETS = ((socket.AF_INET, "192.0.2.1"), (socket.AF_INET6, "2001:db8::1"))


def need(condition, label):
    if not condition:
        raise SystemExit("BLOCK " + label)


def namespace_id():
    identity = os.stat("/proc/self/ns/net")
    return f"{identity.st_dev}:{identity.st_ino}"


def check_privileges():
    need(os.getuid() == os.geteuid() == 65534 and os.getgid() == os.getegid() == 65534
         and not os.getgroups(), "probe identity")
    status = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
    need(status.get("NoNewPrivs", "").strip() == "1" and all(
        int(status.get(key, "1").strip(), 16) == 0
        for key in ("CapInh", "CapPrm", "CapEff", "CapBnd", "CapAmb")
    ), "probe privilege drop")


def check_routes():
    # Query the kernel in the current namespace, not the host's sysfs mount.
    need([name for _, name in socket.if_nameindex()] == ["lo"], "unexpected network interface")
    routes = Path("/proc/net/route").read_text().splitlines()
    need(routes and routes[0].split()[:1] == ["Iface"], "IPv4 route table unreadable")
    need(not any(line.split()[0] != "lo" for line in routes[1:] if line.strip()), "non-loopback IPv4 route")
    ipv6 = Path("/proc/net/ipv6_route").read_text().splitlines()
    need(not any(line.split()[-1] != "lo" for line in ipv6 if line.strip()), "non-loopback IPv6 route")


def connect_loopback(address):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as connection:
        connection.settimeout(2)
        connection.connect(address)


def loopback(mode):
    if mode == "postgres":
        connect_loopback(("127.0.0.1", 5432))
        return
    need(mode == "inert", "probe phase")
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.settimeout(2)
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        connect_loopback(listener.getsockname())
        connection, _ = listener.accept()
        connection.close()


def denied(family, ip):
    try:
        connection = socket.socket(family, socket.SOCK_STREAM)
    except OSError as exc:
        raise SystemExit(f"BLOCK socket-{family.name} errno={exc.errno}") from None
    with connection:
        connection.settimeout(2)
        try:
            connection.connect((ip, 443))
        except OSError as exc:
            need(exc.errno in (errno.ENETUNREACH, errno.EHOSTUNREACH),
                 f"egress-{family.name} errno={exc.errno}")
            return exc.errno
    raise SystemExit("BLOCK unexpected external connection " + family.name)


def main():
    need(len(sys.argv) == 3 and sys.argv[1] in ("inert", "postgres"), "probe phase")
    mode, expected_namespace = sys.argv[1:]
    need(namespace_id() == expected_namespace, "probe namespace identity")
    check_privileges()
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (128 * 1024**2, 128 * 1024**2))
    resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
    check_routes()
    print("namespace identity verified")
    try:
        loopback(mode)
    except OSError as exc:
        raise SystemExit(f"BLOCK loopback errno={exc.errno}") from None
    print("loopback control OK")
    for family, ip in TARGETS:
        print(f"numeric egress denied family={family.name} errno={denied(family, ip)}")


if __name__ == "__main__":
    try:
        main()
    except OSError as exc:
        # Use only the kernel's numeric code. Exception text can contain paths.
        raise SystemExit(f"BLOCK probe OS error errno={exc.errno}") from None
