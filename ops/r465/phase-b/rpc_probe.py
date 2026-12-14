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
        with_response(probe)
        print(probe["label"], flush=True)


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
    if response.status != probe["status"] or document.get("code") != probe["code"]:
        raise ValueError("unexpected RPC status or error code")
    if probe.get("marker") and not document.get("message", "").startswith(probe["marker"]):
        raise ValueError("RPC did not reach the expected business guard")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        sys.exit("BLOCK isolated RPC assertion")
