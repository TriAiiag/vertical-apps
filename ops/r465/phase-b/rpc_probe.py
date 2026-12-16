"""Probe the disposable PostgREST listener from the database network namespace."""
import http.client
import json
import os
import sys
import time


def main():
    if os.getuid() != 65534 or os.stat("/proc/self/ns/net").st_ino != int(sys.argv[1]):
        raise ValueError("network namespace or uid mismatch")
    probes = json.load(sys.stdin)
    for _ in range(25):
        conn = http.client.HTTPConnection("127.0.0.1", 3000, timeout=2)
        try:
            conn.request("GET", "/")
            response = conn.getresponse()
            if response.status == 200:
                break
        except OSError:
            pass
        finally:
            conn.close()
        time.sleep(1)
    else:
        raise ValueError("listener did not load public schema")
    for probe in probes:
        try:
            with_response(probe)
        except AssertionMismatch as exc:
            print(f"FAIL|{probe['label']}|{exc.status}|{exc.code}", flush=True)
            return 3
        print(probe["label"], flush=True)
    return 0


class AssertionMismatch(ValueError):
    def __init__(self, status, code):
        self.status = status if isinstance(status, int) and 100 <= status <= 599 else 500
        self.code = code if isinstance(code, str) and code in {
            "42501", "P0001", "PGRST202", "PGRST203", "PGRST301"} else "-"
        super().__init__("RPC response assertion mismatch")


def with_response(probe):
    headers = {"Content-Type": "application/json"}
    if probe["token"]:
        headers["Authorization"] = "Bearer " + probe["token"]
    conn = http.client.HTTPConnection("127.0.0.1", 3000, timeout=5)
    try:
        conn.request("POST", "/rpc/" + probe["rpc"], json.dumps(probe["body"]), headers)
        response = conn.getresponse()
        document = json.loads(response.read(65536))
    finally:
        conn.close()
    if not isinstance(document, dict):
        raise AssertionMismatch(response.status, None)
    if response.status != probe["status"] or document.get("code") != probe["code"]:
        raise AssertionMismatch(response.status, document.get("code"))
    if probe.get("marker") and not (isinstance(document.get("message"), str)
            and document["message"].startswith(probe["marker"])):
        raise AssertionMismatch(response.status, document.get("code"))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        sys.exit("BLOCK isolated RPC assertion")
