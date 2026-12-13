---
name: neurogolf-solver
description: "[OFF-DOMAIN — scoped to the NeuroGolf2026 Kaggle competition; do not trigger for Jayeon OS / vertical-apps repository tasks] Systematic methodology for solving ARC-AGI NeuroGolf 2026 Kaggle competition tasks. Use when working on the NeuroGolf2026 project, adding new rules, debugging score drops, or expanding the solver."
---

# NeuroGolf ARC-AGI Solver — Complete Autonomous Playbook

<!-- OFF-DOMAIN GUARD (2026-11-20): this skill is a legitimate task-specific
     capability for the NeuroGolf2026 Kaggle project. It is NOT superseded, but its
     instructions must not be applied to Jayeon OS / vertical-apps repository work
     (the rule_solver.py / batch_router.py references below belong to the separate
     NeuroGolf project checkout, not this repository). -->

## The One Rule That Never Changes
**NEVER replace `detect_and_solve_rule()`. NEVER hardcode colors or positions.**  
Every session starts by reading this file and the AGENTS.md, then runs `batch_router.py` to record the current score. Every session ends by verifying score >= baseline.

---

## AUTONOMOUS LOOP (Run This Every Session)

### Step 0: Orient
```powershell
# 1. Record baseline
$env:PYTHONIOENCODING="utf-8"
c:\Users\srami\TriAiiag_Jayeon_oS\TriageGeist_Project\.venv\Scripts\python.exe batch_router.py
# Note the "Successfully solved & verified: X/400" number

# 2. Check what the search engine currently knows
c:\Users\srami\TriAiiag_Jayeon_oS\TriageGeist_Project\.venv\Scripts\python.exe search_engine.py
# Note how many tasks are found (currently 28 safe programs)
```

### Step 1: Add One New Rule From The Priority List Below
Pick the FIRST unchecked rule from the Priority Queue, implement it, verify.

### Step 2: Run Verification
```powershell
c:\Users\srami\TriAiiag_Jayeon_oS\TriageGeist_Project\.venv\Scripts\python.exe batch_router.py
```
- Score improved? → Commit and move to next rule.
- Score dropped? → Revert immediately (`git checkout rule_solver.py`).

### Step 3: Submit if Score Improved
Only upload `submission.zip` if it beats the previous Kaggle submission score.

---

## PRIORITY QUEUE: Rules From Basic to Advanced

This is the ordered list of every generalizable rule to implement. Work top to bottom. Each rule includes: what it does, the NumPy detector pseudocode, and the ONNX safety classification.

### TIER 1 — Already Implemented ✓
These are already in `rule_solver.py` and produce the 348 score:
- [x] `flip_h` — Horizontal flip
- [x] `flip_v` — Vertical flip
- [x] `flip_hv` — Both flips
- [x] `rotate_90`, `rotate_180`, `rotate_270` — Rotations
- [x] `transpose` — Matrix transpose
- [x] `anti_diag_0`, `anti_diag_1` — Anti-diagonal reflections
- [x] `bbox_extract` — Crop to bounding box of non-zero pixels
- [x] `gravity_down`, `gravity_up` — Slide non-zero pixels vertically
- [x] `concat_h`, `concat_v` — Concatenate input with flipped version
- [x] `mirror_4quad` — 4-quadrant mirror
- [x] `upscale_x2`, `upscale_x3`, `upscale_x4` — Pixel repeat upscaling
- [x] `tile_NxM` — Tile the input grid
- [x] `fractal` — Fractal expansion
- [x] `extract_largest_object` — Crop to largest connected component
- [x] `extract_smallest_object` — Crop to smallest connected component

---

### TIER 2 — Implement Next (Target: +10 tasks each)

#### [ ] `gravity_left` / `gravity_right`
Slide all non-zero pixels left or right within each row.
```python
# NumPy detector:
pred = np.zeros_like(inp)
for row in range(h):
    vals = inp[row, :][inp[row, :] != 0]
    if direction == 'left':
        pred[row, :len(vals)] = vals
    else:
        pred[row, w-len(vals):] = vals
```
PyTorch: Use `_get_col_shifts(x)` analogous to how `AdaptiveGravity('down')` uses `_get_row_shifts`.

#### [ ] `rotate_90_ccw` / `transpose_anti`
Two remaining 90-degree variants that test for `np.rot90(inp, k=3)` and `np.flip(inp.T, 1)`.

#### [ ] `remove_background`
Detect the most frequent color as background, set it to 0. Dynamically computed from frequency histogram.
```python
# NumPy detector:
vals, counts = np.unique(inp, return_counts=True)
bg = vals[np.argmax(counts)]
pred = np.where(inp == bg, 0, inp)
```
PyTorch: Use `x[:, freq_argmax, :, :]` mask to zero out the dominant channel.

#### [ ] `fill_hollow`
Fill enclosed empty regions inside colored shapes with the surrounding color.
```python
# NumPy detector: uses scipy.ndimage.binary_fill_holes on each color mask
import scipy.ndimage
pred = inp.copy()
for c in np.unique(inp):
    if c == 0: continue
    mask = (inp == c)
    filled = scipy.ndimage.binary_fill_holes(mask)
    pred[filled & (inp == 0)] = c
```
PyTorch: Use iterative `F.max_pool2d` to flood-fill inward from borders. **Already partially implemented as `AdaptiveFillHollow` — just needs to be wired into `analyze_task()` and `SIZE_ADAPTIVE_TYPES`.**

---

### TIER 3 — Medium Complexity (Target: +30 tasks, reach ~75 total)

#### [ ] `sort_objects_by_size`
Re-arrange connected components left-to-right or top-to-bottom sorted by pixel count.
```python
# Safety: ONNX-safe — sizes computed dynamically from connected components
```

#### [ ] `complete_symmetry`
Detect that the grid has a partial horizontal or vertical axis of symmetry and mirror the non-empty half to fill the empty half.
```python
# NumPy detector:
left = inp[:, :w//2]
right = inp[:, w//2:]
if np.array_equal(left, np.flip(right, 1)):  # It IS symmetric — detect partial
    ...
```

#### [ ] `object_count_to_size`
Output a grid whose dimensions equal the count of objects (1×N or N×1). 

#### [ ] `crop_to_largest_color`
Detect the non-background color that has the most pixels, crop to its bounding box. Fully dynamic.

#### [ ] `overlay_objects`
Detect that the output is two grids superimposed (one placed on top of the other). The first non-zero pixel from either grid wins.

#### [ ] `tile_pattern_detect`
Detect that the grid is a repeating tile pattern and extract one tile.

---

### TIER 4 — Advanced Composition (Target: +60 tasks, reach ~135 total)

These require `search_engine.py` to chain 2-3 rules together. Ensure all TIER 2 and TIER 3 rules are in `search_engine.py`'s `STATIC_OPS` list so the BFS can discover compositions automatically.

Key compositions the search engine will discover:
- `bbox_extract` → `rotate_90` → `tile_2x2`
- `extract_largest_object` → `fill_hollow`
- `remove_background` → `extract_largest_object` → `upscale_x2`
- `gravity_down` → `bbox_extract`
- `flip_h` → `bbox_extract` → `concat_v`

**Action**: After implementing each Tier 3 rule, add it to `STATIC_OPS` in `search_engine.py` and re-run. Every new rule multiplies the number of compositions available.

---

### TIER 5 — Algorithmic Rules (Target: +80 tasks, reach ~215 total)

#### [ ] `draw_line_h` / `draw_line_v`
Extend each non-zero pixel horizontally or vertically until it hits another non-zero pixel or the grid boundary.
```python
# PyTorch: Use cumulative max/sum along axis to "cast a ray" from each pixel.
```

#### [ ] `connected_component_recolor`
Recolor each unique connected component with a unique index (1, 2, 3...). Fully dynamic — uses `_connected_components()`.

#### [ ] `sort_rows_by_weight`
Sort rows by their number of non-zero pixels. Uses `torch.sort` on row sums.

#### [ ] `sort_cols_by_weight`
Same but for columns.

#### [ ] `periodic_extend`
Detect that the grid is a partial repetition of a smaller tile and extend it to fill the full output size.

#### [ ] `cellular_automaton_step`
One step of Conway's Game of Life rules using a fixed 3×3 `nn.Conv2d` (sum neighbors, apply threshold). Fully differentiable and ONNX-exportable.

---

### TIER 6 — Expert Level (Target: +80 tasks, reach ~295 total)

These require `AdaptiveMerge` — a module that routes input through two separate rule pipelines and combines the results:

```python
class AdaptiveMerge(nn.Module):
    """Applies path_A and path_B in parallel, overlays results."""
    def __init__(self, path_A: nn.Module, path_B: nn.Module):
        super().__init__()
        self.path_A = path_A
        self.path_B = path_B
    def forward(self, x):
        out_A = self.path_A(x)
        out_B = self.path_B(x)
        # Where A has content (non-background), use A; else use B
        a_has = (out_A[:, 0:1, :, :] < 0.5).float()  # 1 where A is non-bg
        return out_A * a_has + out_B * (1 - a_has)
```

With `AdaptiveMerge`, the search engine can discover programs like:
- `[ExtractLargestObject → Rotate90]` MERGE `[ExtractSmallestObject → Upscale2]`

#### [ ] `masked_apply`
Apply a rule only to pixels of a specific (dynamically detected) color. The color is chosen adaptively (e.g., the least frequent non-background color).

#### [ ] `object_relative_translate`
Move objects relative to each other (e.g., align all objects to the topmost object's position).

---

### TIER 7 — Toward 350+ (Target: Reach 350 tasks)

At this point, you need to expand from single programs to **Program Trees** — the search engine must explore not just sequences but branching structures.

**Upgrade `search_engine.py` to support:**
1. Pruning: If output size == input size, skip `upscale`/`tile`/`crop` rules.
2. Parallelism: Use `multiprocessing.Pool` for fast BFS.
3. Depth budget: Limit search to depth 4 max, but use heuristic pre-filters.
4. Caching: Cache intermediate grid states to avoid re-computing identical subtrees.

---

## HOW TO IMPLEMENT A RULE (Template)

### 1. NumPy Detector (add to `analyze_task()` in `rule_solver.py`)
```python
# Check [RULE_NAME]
valid = True
for ex in train_examples:
    inp = np.array(ex['input'])
    out = np.array(ex['output'])
    pred = <your numpy logic here>
    if not np.array_equal(pred, out):
        valid = False; break
if valid:
    return None, {"type": "rule_name"}  # Return None model, type only — adaptive model built below
```

### 2. PyTorch Module (add as a class in `rule_solver.py`)
```python
class AdaptiveRuleName(nn.Module):
    def __init__(self):
        super().__init__()
        self.dummy = nn.Parameter(torch.zeros(1))  # REQUIRED for ONNX export

    def forward(self, x):
        # x is [B, 10, 30, 30] one-hot tensor
        # --- Your tensor logic here ---
        result = ...
        return result + self.dummy * 0.0  # REQUIRED: keeps dummy in graph
```

### 3. Register (add to `_get_adaptive_model()` and `SIZE_ADAPTIVE_TYPES`)
```python
# In SIZE_ADAPTIVE_TYPES set:
SIZE_ADAPTIVE_TYPES = {
    ...,
    'rule_name',  # Add here
}

# In _get_adaptive_model():
elif rule_type == 'rule_name':
    return AdaptiveRuleName()
```

### 4. Add to search_engine.py `STATIC_OPS`
```python
STATIC_OPS = [
    ...,
    RuleName(),  # Add corresponding Op subclass here
]
```

### 5. Verify
```powershell
c:\Users\srami\TriAiiag_Jayeon_oS\TriageGeist_Project\.venv\Scripts\python.exe batch_router.py
```

---

## KEY PRINCIPLES (Never Forget)

| Principle | Why |
|---|---|
| Use `_connected_components()` for object logic | Already implemented, ONNX-safe, iterative max-pool |
| Use `torch.argmax`/`torch.sort` for ranking | Deterministic, no loops, ONNX-compatible |
| Use `F.conv2d` with fixed weights for neighbor counting | Standard CNN trick, fully ONNX-safe |
| Use `torch.einsum` for permutation matrices | Fast, differentiable, handles dynamic sizes |
| Never use Python `for` loops in `forward()` | Breaks ONNX export tracing |
| Never use `.item()` or `.numpy()` in `forward()` | Breaks ONNX export tracing |
| Always add `self.dummy = nn.Parameter(torch.zeros(1))` | Required for ONNX export to recognize the module |

---

## WHAT AN AI SESSION SHOULD DO AUTONOMOUSLY

When you open a new session, follow this exact protocol:
1. Read AGENTS.md
2. Run `batch_router.py` — record score
3. Pick the **first unchecked rule** in TIER 2 → TIER 3 → ... above
4. Implement it (NumPy detector + PyTorch module + register + add to search engine)
5. Run `search_engine.py` to see new tasks discovered
6. Run `batch_router.py` — compare score
7. If improved: celebrate and move to next rule
8. If not improved: revert and try the next rule in the list
9. Never stop before running `batch_router.py` to verify
