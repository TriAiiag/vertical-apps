#!/usr/bin/env python3
"""r63 full-run driver — 593-shot coding pass (reset #10 archival copy).
Chunked foreground execution, per-shot fsync checkpoint, quota-aware."""
import argparse, json, os, re, subprocess, sys, time

sys.path.insert(0, "/home/z/my-project/scripts")
import r63_instrument as INST

BASE = "/home/z/my-project"
G2 = f"{BASE}/g2-work"
SHOTS = f"{G2}/shots"
CKPT = f"{G2}/run-coded-r63.jsonl"
STATUS = f"{G2}/run-status.json"
RETRY_DIR = f"{G2}/raw"
os.makedirs(RETRY_DIR, exist_ok=True)

def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)

def load_state():
    run = json.load(open(f"{G2}/run-input.json"))["shots"]
    done = set()
    if os.path.exists(CKPT):
        for line in open(CKPT):
            try:
                done.add(json.loads(line)["shot_id"])
            except json.JSONDecodeError:
                pass
    return run, done

def call_vlm(shot_path, prompt):
    tmp = f"{RETRY_DIR}/last.json"
    try:
        r = subprocess.run(["z-ai", "vision", "-p", prompt, "-i", shot_path, "-o", tmp],
                           capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        return None, False, "timeout"
    if r.returncode != 0:
        err = (r.stderr or r.stdout or "")[-300:]
        quota = bool(re.search(r"429|rate.?limit|quota", err, re.I))
        return None, quota, err
    try:
        d = json.load(open(tmp))
        if "choices" not in d:
            err = json.dumps(d)[:300]
            quota = bool(re.search(r"429|rate.?limit|quota", err, re.I))
            return None, quota, err
        return d["choices"][0]["message"]["content"], False, None
    except Exception as e:
        return None, False, f"parse: {e}"

class QuotaDry(Exception):
    pass

def code_shot(shot_id):
    img = os.path.join(SHOTS, shot_id)
    prompt = INST.PROMPT
    last_err = None
    for attempt in range(3):
        content, quota, err = call_vlm(img, prompt)
        if quota:
            raise QuotaDry(err)
        if content is None:
            last_err = err
            time.sleep(5)
            continue
        try:
            obj = INST.parse_content(content)
        except Exception as e:
            last_err = f"json: {e}"
            prompt = INST.PROMPT + "\n\n" + INST.HYGIENE_RETRY
            continue
        errs = INST.validate(obj)
        if errs:
            last_err = "schema: " + "; ".join(errs[:4])
            prompt = INST.PROMPT + "\n\n" + INST.HYGIENE_RETRY
            continue
        kept, anti_extra, adj_log = INST.adjudicate(shot_id, obj["dark_pattern"])
        anti = list(dict.fromkeys(list(obj.get("anti_pattern", [])) + anti_extra))
        return {
            "shot_id": shot_id,
            "instrument": INST.INSTRUMENT_ID,
            "codes": {
                "session_state": obj["session_state"],
                "ui_language": obj["ui_language"],
                "account_ui_visible": obj["account_ui_visible"],
                "status_bar_visible": obj["status_bar_visible"],
                "system_overlay_present": obj["system_overlay_present"],
                "branding_visibility": obj["branding_visibility"],
                "app_guess": obj["app_guess"],
                "trust_flags": obj["trust_flags"],
                "anti_pattern": anti,
                "confidence": obj["confidence"],
                "evidence": obj["evidence"],
            },
            "raw_dark_pattern": obj["dark_pattern"],
            "dark_pattern": kept,
            "adjudication_log": adj_log,
            "attempts": attempt + 1,
            "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
    raise RuntimeError(f"{shot_id}: {last_err}")

def write_status(count, total, state, extra=None):
    st = {"count": count, "total": total, "state": state,
          "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    if extra:
        st.update(extra)
    with open(STATUS, "w") as f:
        json.dump(st, f, indent=2)
        f.flush(); os.fsync(f.fileno())

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-shots", type=int, default=24)
    ap.add_argument("--max-seconds", type=int, default=500)
    ap.add_argument("--pace-seconds", type=float, default=20.0)
    args = ap.parse_args()

    run, done = load_state()
    total = len(run)
    todo = [s for s in run if s not in done]
    log(f"checkpoint {len(done)}/{total}; {len(todo)} remaining")
    if not todo:
        write_status(len(done), total, "complete")
        log("RUN COMPLETE")
        return

    t0 = time.time()
    coded = 0
    consecutive_quota = 0
    backoffs = [60, 120, 240]
    for shot_id in todo:
        if coded >= args.max_shots or time.time() - t0 > args.max_seconds:
            log(f"chunk limit reached ({coded} coded, {int(time.time()-t0)}s)")
            break
        try:
            row = code_shot(shot_id)
        except QuotaDry as e:
            consecutive_quota += 1
            wait = backoffs[min(consecutive_quota - 1, len(backoffs) - 1)]
            log(f"QUOTA HIT ({consecutive_quota}/5): {str(e)[:100]} — backoff {wait}s")
            write_status(len(done) + coded, total, "quota_backoff",
                         {"consecutive": consecutive_quota})
            if consecutive_quota >= 5:
                write_status(len(done) + coded, total, "quota_dry")
                log("quota window dry — exiting clean, checkpoint stands")
                return
            time.sleep(wait)
            continue
        except RuntimeError as e:
            log(f"SKIP-FAIL {shot_id}: {str(e)[:160]} (retry next chunk)")
            continue
        consecutive_quota = 0
        with open(CKPT, "a") as f:
            f.write(json.dumps(row) + "\n")
            f.flush(); os.fsync(f.fileno())
        coded += 1
        dp = "DP!" if row["dark_pattern"] else ("raw" if row["raw_dark_pattern"] else "  ")
        log(f"[{len(done)+coded}/{total}] {dp:>3} {shot_id[:44]:<46} {row['codes']['ui_language'][:8]:<8} {row['codes']['confidence'][:3]}")
        write_status(len(done) + coded, total, "running")
        if args.pace_seconds > 0 and (coded < args.max_shots):
            time.sleep(args.pace_seconds)

    write_status(len(done) + coded, total, "chunk_done")
    log(f"chunk complete: +{coded} this chunk, {len(done)+coded}/{total} total")

if __name__ == "__main__":
    main()
