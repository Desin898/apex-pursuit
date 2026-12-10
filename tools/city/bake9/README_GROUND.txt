APEX PURSUIT - TOKYO STREET LIGHT, OVERNIGHT BLENDER BAKE (Phase 10B)
=====================================================================

What this does
--------------
Last night's bake lit the walls and roofs. Tonight Blender (Cycles, on your RTX 3050) bakes the
light that falls on the streets and pavements of every Tokyo chunk:
- the pools under the street lamps (baked on their own, so they come out clean),
- the glow of lit shopfronts, signs, vending machines and paper lanterns,
- the soft darkening of narrow streets and under bridges (sky light).
The game then lights the roads, kerbs, pavements and road paint with it.

Before bed (3 minutes)
----------------------
1. Double-click  test_ground.bat  : it bakes the start chunk only (about 2 minutes) and says
   TEST OK or TEST FAILED.
2. Then EITHER double-click  run_ground.bat  to start now (leave the window open),
   OR double-click  schedule_ground.bat  to start it at 00:00.
   Leave the PC on and plugged in, lid open, signed in (locking the screen is fine).

How long
--------
178 chunks, the ones nearest the race start first. Roughly 3 to 5 hours on an RTX 3050.
If it is still going in the morning you can close it: run_ground.bat again carries on where it
stopped (finished chunks are skipped). A chunk the GPU crashes on is retried, then done on the
processor at the end.

In the morning
--------------
Nothing to send: the results are in  out\ground  (that folder is already shared with me in the
Claude desktop app). out\_log.txt shows each chunk and "GROUND ALLDONE" at the end. Just tell me
it has finished.

Files (new)
-----------
run_ground.bat        the overnight job (one chunk per Blender run)
test_ground.bat       the 2-minute GPU test
schedule_ground.bat   puts run_ground.bat in Windows Task Scheduler for 00:00
scripts\bake_ground.py  the Blender script (uses scripts\bake_v2.py from last night)
data\v2\glow_*.npy      vending machines and lanterns (positions, made from the game's prop data)
out\ground\           the results: gl_<x>_<z>.png (light map), raw_<x>_<z>.npz (full-precision passes,
                      kept for the Godot version), done_<x>_<z>.txt

To cancel the scheduled task:  schtasks /delete /tn ApexGroundBake /f
