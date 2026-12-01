@echo off
rem Apex Pursuit 6A: overnight bake of Hanagiri's ground shadows (no internet needed).
rem Runs Blender in the background in batches of 10 tiles; already-baked tiles are skipped.
set ROOT=C:\Users\desin\OneDrive\Desktop\Apex- Blender
set BL="C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
set OUT=%ROOT%\bake\out
if not exist "%OUT%" mkdir "%OUT%"
echo START %date% %time%>> "%OUT%\_log.txt"
for /L %%s in (0,10,69) do call :run %%s
rem a second pass picks up any tile a crashed run missed
for /L %%s in (0,10,69) do call :run %%s
echo ALLDONE %date% %time%>> "%OUT%\_log.txt"
goto :eof
:run
set /a E=%1+9
%BL% -b --factory-startup --python "%ROOT%\scripts\bake_hanagiri.py" -- %1 %E% 128 1024 >> "%OUT%\_stdout.txt" 2>&1
goto :eof
