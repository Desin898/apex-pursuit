@echo off
rem Apex Pursuit, Phase 9: the overnight Blender bake of Tokyo's light (city v2).
rem Runs Blender in the background, chunk after chunk, nearest the race start first.
rem Already-baked chunks are skipped, so you can run this again any time: it carries on.
setlocal
cd /d "%~dp0"
set BL=
for /d %%D in ("C:\Program Files\Blender Foundation\Blender*") do if exist "%%D\blender.exe" set BL="%%D\blender.exe"
if "%BL%"=="" (
  echo Blender was not found in C:\Program Files\Blender Foundation. Install Blender 4.2 or newer.
  pause
  exit /b 1
)
if not exist out mkdir out
echo START %date% %time% >> out\_log.txt
rem keep the PC awake while it bakes (put back to 30 minutes at the end)
powercfg -change -standby-timeout-ac 0
rem 30 chunks per Blender run, twice over (the second pass picks up anything that failed)
for /L %%p in (1,1,2) do (
  for /L %%s in (0,30,209) do call :run %%s
)
powercfg -change -standby-timeout-ac 30
echo ALLDONE %date% %time% >> out\_log.txt
endlocal
goto :eof
:run
set /a E=%1+29
%BL% -b --factory-startup --python "%~dp0scripts\bake_v2.py" -- bake %1 %E% 128 256 >> out\_stdout.txt 2>&1
goto :eof
