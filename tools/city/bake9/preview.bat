@echo off
rem Renders two test pictures of Shibuya (day and night) with Cycles on your GPU, into out\.
rem A quick check (a few minutes) that Blender, the GPU and the files all work before tonight.
cd /d "%~dp0"
set BL=
for /d %%D in ("C:\Program Files\Blender Foundation\Blender*") do if exist "%%D\blender.exe" set BL="%%D\blender.exe"
if not exist out mkdir out
%BL% -b --factory-startup --python "%~dp0scripts\bake_v2.py" -- preview -3 2 -1388.6 1304.4 -1379.5 1265.7 128
%BL% -b --factory-startup --python "%~dp0scripts\bake_v2.py" -- preview -3 2 -1388.6 1304.4 -1379.5 1265.7 256 night
echo Done: open out\preview_-3_2_day.png and out\preview_-3_2_night.png
type out\_log.txt
pause
