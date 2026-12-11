"""Offline A2 regression oracles. Docker, sudo and external sockets are mocked."""

import contextlib
import errno
import importlib
import io
import json
import socket
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import host


class ProbeTests(unittest.TestCase):
    def setUp(self):
        self.net = importlib.import_module("net")

    def test_real_inert_loopback(self):
        self.net.loopback("inert")

    def test_database_loopback_uses_postgres_port(self):
        with patch.object(self.net.socket, "socket") as make_socket:
            self.net.loopback("postgres")
        connection = make_socket.return_value.__enter__.return_value
        connection.connect.assert_called_once_with(("127.0.0.1", 5432))

    def test_each_numeric_family_must_return_kernel_denial(self):
        for family, ip in self.net.TARGETS:
            for code in (errno.ENETUNREACH, errno.EHOSTUNREACH):
                with self.subTest(family=family, code=code):
                    with patch.object(self.net.socket, "socket") as make_socket:
                        connection = make_socket.return_value
                        connection.connect.side_effect = OSError(code, "synthetic")
                        self.assertEqual(self.net.denied(family, ip), code)
                        connection.connect.assert_called_once_with((ip, 443))

    def test_timeout_refusal_and_family_absence_are_red(self):
        for code in (errno.ETIMEDOUT, errno.ECONNREFUSED, errno.EAFNOSUPPORT):
            with self.subTest(code=code), patch.object(self.net.socket, "socket") as make_socket:
                connection = make_socket.return_value
                connection.connect.side_effect = OSError(code, "synthetic")
                with self.assertRaisesRegex(SystemExit, "egress-AF_INET"):
                    self.net.denied(socket.AF_INET, "192.0.2.1")

    def test_socket_creation_failure_is_red(self):
        with patch.object(self.net.socket, "socket", side_effect=OSError(errno.ENETUNREACH, "synthetic")):
            with self.assertRaisesRegex(SystemExit, "socket-AF_INET"):
                self.net.denied(socket.AF_INET, "192.0.2.1")

    def test_successful_external_connect_is_red(self):
        with patch.object(self.net.socket, "socket"):
            with self.assertRaisesRegex(SystemExit, "unexpected external connection"):
                self.net.denied(socket.AF_INET6, "2001:db8::1")

    def test_interface_and_route_checks_are_fail_closed(self):
        with patch.object(self.net.socket, "if_nameindex", return_value=[(1, "lo"), (2, "eth0")]):
            with self.assertRaisesRegex(SystemExit, "network interface"):
                self.net.check_routes()
        for route_path, fixture, label in (
            ("/proc/net/route", "Iface\neth0 00000000\n", "IPv4 route"),
            ("/proc/net/ipv6_route", "00000000000000000000000000000000 00 eth0\n", "IPv6 route"),
        ):
            with self.subTest(label=label):
                def read_route(path):
                    return fixture if path.as_posix() == route_path else "Iface\n" if path.as_posix().endswith("/route") else ""
                with patch.object(self.net.socket, "if_nameindex", return_value=[(1, "lo")]):
                    with patch.object(self.net.Path, "read_text", read_route):
                        with self.assertRaisesRegex(SystemExit, label):
                            self.net.check_routes()

    def test_missing_ipv6_route_file_is_red(self):
        def read_route(path):
            if path.as_posix().endswith("ipv6_route"):
                raise FileNotFoundError
            return "Iface\n"
        with patch.object(self.net.socket, "if_nameindex", return_value=[(1, "lo")]):
            with patch.object(self.net.Path, "read_text", read_route):
                with self.assertRaises(FileNotFoundError):
                    self.net.check_routes()

    def test_privilege_drop_failures_are_red(self):
        local_id = {"getuid": 65534, "geteuid": 65534, "getgid": 65534, "getegid": 65534}
        for uid, groups, status, label in (
            (0, [], "", "probe identity"),
            (65534, [0], "", "probe identity"),
            (65534, [], "NoNewPrivs: 0\n", "probe privilege drop"),
            (65534, [], "NoNewPrivs: 1\nCapInh: 0\nCapPrm: 1\nCapEff: 0\nCapBnd: 0\nCapAmb: 0\n", "probe privilege drop"),
        ):
            with self.subTest(uid=uid, groups=groups, label=label), contextlib.ExitStack() as stack:
                for method, value in (local_id | {"geteuid": uid, "getgroups": groups}).items():
                    stack.enter_context(patch.object(self.net.os, method, return_value=value, create=True))
                stack.enter_context(patch.object(self.net.Path, "read_text", return_value=status))
                with self.assertRaisesRegex(SystemExit, label):
                    self.net.check_privileges()

    def test_nonroot_privilege_receipt_is_accepted(self):
        status = "\n".join(["NoNewPrivs: 1"] + [f"{key}: 0" for key in
                           ("CapInh", "CapPrm", "CapEff", "CapBnd", "CapAmb")])
        ids = {"getuid": 65534, "geteuid": 65534, "getgid": 65534, "getegid": 65534, "getgroups": []}
        with contextlib.ExitStack() as stack:
            for method, value in ids.items():
                stack.enter_context(patch.object(self.net.os, method, return_value=value, create=True))
            stack.enter_context(patch.object(self.net.Path, "read_text", return_value=status))
            self.net.check_privileges()

    def test_namespace_mismatch_precedes_any_network_operation(self):
        with patch.object(sys, "argv", ["net.py", "inert", "4:55"]):
            with patch.object(self.net, "namespace_id", return_value="4:66"):
                with patch.object(self.net, "check_routes") as routes:
                    with patch.object(self.net, "loopback") as loopback:
                        with self.assertRaisesRegex(SystemExit, "namespace identity"):
                            self.net.main()
        routes.assert_not_called()
        loopback.assert_not_called()


class HarnessTests(unittest.TestCase):
    proof = (
        b"namespace identity verified\nloopback control OK\n"
        b"numeric egress denied family=AF_INET errno=101\n"
        b"numeric egress denied family=AF_INET6 errno=113\n"
    )

    def run_probe(self, reply):
        with patch.object(host, "namespace_id", side_effect=["4:1", "4:2", "4:2"]):
            with patch.object(host, "out", return_value=reply) as out:
                with contextlib.redirect_stdout(io.StringIO()):
                    host.run_network_probe("inert", 124)
        return out

    def test_host_probe_enters_only_the_bound_network_namespace(self):
        out = self.run_probe(self.proof)
        args, = out.call_args.args
        self.assertEqual(args[:4], ["sudo", "-n", "/usr/bin/nsenter", "--net=/proc/124/ns/net"])
        self.assertEqual(args[-6:], ["/usr/bin/python3", "-I", "-S", "-", "inert", "4:2"])
        self.assertFalse(any(arg.startswith(("--mount", "--pid", "--user", "--all", "--env")) for arg in args))
        self.assertIn("--clear-groups", args)
        self.assertIn("--bounding-set=-all", args)
        self.assertIn("--no-new-privs", args)
        self.assertEqual(out.call_args.kwargs["timeout"], 10)
        self.assertEqual(out.call_args.kwargs["env"], {"PATH": "/usr/bin:/bin", "LC_ALL": "C"})

    def test_host_namespace_is_rejected_before_starting_probe(self):
        with patch.object(host, "namespace_id", side_effect=["4:1", "4:1"]):
            with patch.object(host, "out") as out:
                with self.assertRaisesRegex(SystemExit, "guest network namespace equals host"):
                    host.run_network_probe("inert", 124)
        out.assert_not_called()

    def test_guest_namespace_change_invalidates_green_probe(self):
        with patch.object(host, "namespace_id", side_effect=["4:1", "4:2", "4:3"]):
            with patch.object(host, "out", return_value=self.proof):
                with self.assertRaisesRegex(SystemExit, "guest network namespace changed"):
                    host.run_network_probe("inert", 124)

    def test_duplicate_family_wrong_errno_and_missing_line_fail(self):
        for reply in (
            self.proof.replace(b"AF_INET6", b"AF_INET"),
            self.proof.replace(b"errno=113", b"errno=111"),
            self.proof.replace(b"loopback control OK\n", b""),
        ):
            with self.subTest(reply=reply), self.assertRaisesRegex(SystemExit, "probe receipt"):
                self.run_probe(reply)

    def test_step_diagnostics_never_print_raw_output_or_arguments(self):
        result = subprocess.CompletedProcess(
            [], 127, b"synthetic stdout credential", b"executable file not found synthetic stderr credential",
        )
        with patch.object(host, "proc", return_value=result):
            with self.assertRaises(SystemExit) as failed:
                host.out(["/untrusted/credential"], step="inert network probe")
        self.assertEqual(str(failed.exception), "BLOCK inert network probe rc=127 reason=executable-not-found")

    def test_step_timeout_does_not_echo_command_or_sensitive_output(self):
        with patch.object(host, "proc", side_effect=subprocess.TimeoutExpired(["secret"], 10)):
            with self.assertRaisesRegex(SystemExit, "^BLOCK inert network probe reason=timeout$"):
                host.out(["secret"], step="inert network probe", timeout=10)

    def assert_owned_cleanup(self, leave_container=False):
        cid = "1" * 64
        guest = {
            "State": {"Pid": 321, "Running": True},
            "RestartCount": 0,
            "Image": host.CONFIG,
            "HostConfig": {
                "NetworkMode": "none", "Privileged": False, "PortBindings": None,
                "Binds": None, "CapAdd": None, "SecurityOpt": ["no-new-privileges:true"],
                "Memory": 128 * 1024**2, "Tmpfs": {}, "NanoCpus": 10**9,
                "PublishAllPorts": False, "Devices": [], "ReadonlyRootfs": True,
                "CapDrop": ["ALL"],
            },
            "NetworkSettings": {"Networks": {"none": {}}, "Ports": {}},
            "Mounts": [],
            "Config": {"User": "65534:65534", "Healthcheck": {"Test": ["NONE"]}, "Entrypoint": ["/bin/sh"]},
        }
        replies = [cid.encode(), json.dumps([guest]).encode(), json.dumps([guest]).encode(), b""]
        missing = subprocess.CompletedProcess([], 127, b"", b"/__r465_missing_binary__: not found")
        output = io.StringIO()
        with patch.object(host, "preflight"):
            final = [cid] if leave_container else []
            with patch.object(host, "owned", side_effect=[[], [cid], [cid], final]) as owned:
                with patch.object(host, "docker", side_effect=replies) as docker:
                    with patch.object(host, "proc", return_value=missing):
                        with patch.object(host, "run_network_probe", side_effect=SystemExit("simulated probe failure")) as probe:
                            expected = "owned container remains" if leave_container else "simulated probe failure"
                            with contextlib.redirect_stdout(output), self.assertRaisesRegex(SystemExit, expected):
                                host.start_and_test("inert")
        probe.assert_called_once_with("inert", 321)
        launch = docker.call_args_list[0].args
        for flag in ("--network", "--pull=never", "--no-healthcheck", "--read-only", "--cap-drop", "--cpus=1", "--memory=128m"):
            self.assertIn(flag, launch)
        for flag, value in (("--network", "none"), ("--cap-drop", "ALL"), ("--user", "65534:65534"),
                            ("--entrypoint", "/bin/sh"), ("--security-opt", "no-new-privileges:true")):
            self.assertEqual(launch[launch.index(flag) + 1], value)
        self.assertIn(host.IMAGE, launch)
        self.assertFalse({"--mount", "--volume", "--publish", "-p", "--privileged"}.intersection(launch))
        self.assertEqual(docker.call_args_list[-1].args, ("rm", "-f", cid))
        self.assertEqual(owned.call_count, 4)
        self.assertEqual("verified cleanup inert" in output.getvalue(), not leave_container)

    def test_probe_failure_still_removes_and_checks_owned_guest(self):
        self.assert_owned_cleanup()

    def test_owned_container_remaining_cannot_report_cleanup(self):
        self.assert_owned_cleanup(leave_container=True)


if __name__ == "__main__":
    unittest.main()
