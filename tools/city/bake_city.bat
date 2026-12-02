@echo off
rem Apex Pursuit 7A: overnight bake of the Tokyo map's ground shadows (no internet needed).
rem 780 tiles, run in batches of 60; already-baked tiles are skipped, so it can be run again.
set ROOT=C:\Users\desin\OneDrive\Desktop\Apex- Blender
set BL="C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
set OUT=%ROOT%\bake\tokyo_out
if not exist "%OUT%" mkdir "%OUT%"
echo START %date% %time%>> "%OUT%\_log.txt"
for /L %%s in (0,60,779) do call :run %%s
for /L %%s in (0,60,779) do call :run %%s
echo ALLDONE %date% %time%>> "%OUT%\_log.txt"
goto :eof
:run
set /a E=%1+59
%BL% -b --factory-startup --python "%ROOT%\scripts\bake_city.py" -- %1 %E% 64 1024 >> "%OUT%\_stdout.txt" 2>&1
goto :eof
