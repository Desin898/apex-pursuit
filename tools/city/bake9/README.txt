APEX PURSUIT - TOKYO CITY v2, OVERNIGHT BLENDER BAKE (Phase 9)
================================================================

What this does
--------------
Blender (Cycles, on your NVIDIA GPU) bakes the light of the whole Tokyo map onto every wall and roof
of the new city v2: soft shadows in the narrow streets, under balconies and awnings, light bounced
between buildings (by day), and the street lamps, shopfronts and signs (at night). It is step 5,
"lighting", of the look; the game uses the result with the new buildings, materials and windows.

What you need
-------------
- Blender 4.2 or newer, installed in C:\Program Files\Blender Foundation\ (you have 5.3: fine).
  No add-ons, no plugins, no internet: everything it needs is in this folder.
- About 2 GB free on the drive, and the PC plugged in.

Tonight
-------
1. Unzip this folder somewhere outside OneDrive is best (for example C:\ApexCityBake), so OneDrive
   doesn't upload the results while Blender writes them.
2. Optional but recommended (5 minutes): double-click  preview.bat
   It renders two test pictures of Shibuya on your GPU into the  out  folder. If they appear, the
   bake will work. The log (out\_log.txt) says "OPTIX" when the GPU is used.
3. Double-click  schedule_tonight.bat   (or run run_bake.bat yourself right away)
   It sets a Windows task that starts the bake at 00:00. Stay signed in (locking the screen is fine)
   and leave the PC on. While it runs, the PC's sleep timer is switched off; it goes back to
   30 minutes at the end.

How long
--------
178 chunks of 512 m, the ones nearest the race start first. Expect roughly 3 to 6 hours on an
RTX 3050. If it is still going in the morning you can close it: the next run carries on where it
stopped (finished chunks are skipped).

In the morning
--------------
- out\_log.txt shows each chunk and "ALLDONE" at the end.
- Zip the  out  folder and send it to me in the chat (or open this chat in the Claude desktop app
  with the folder connected and I will pick it up). I fold the light maps into the game.

Files
-----
run_bake.bat          the overnight job (Blender in the background, 30 chunks per run)
schedule_tonight.bat  puts run_bake.bat in Windows Task Scheduler for 00:00
preview.bat           two test renders (day and night) to check everything works
scripts\bake_v2.py    the Blender script
data\v2\              the city v2 geometry (made from PLATEAU 2025, CC BY 4.0, and OpenStreetMap, ODbL)
polyhaven\            CC0 textures and skies from polyhaven.com
out\                  the results: lm_<x>_<z>_<page>.png light maps, previews, logs

To cancel the scheduled task:  schtasks /delete /tn ApexCityBake /f
