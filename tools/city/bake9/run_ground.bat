@echo off
rem Apex Pursuit, Phase 10B: the overnight Blender bake of the light on Tokyo's streets.
rem One chunk per Blender run, so a GPU crash only loses that chunk.
rem Finished chunks are skipped, so you can run this again any time: it carries on.
setlocal
cd /d "%~dp0"
set "BL="
for /d %%D in ("C:\Program Files\Blender Foundation\Blender*") do if exist "%%~D\blender.exe" set "BL=%%~D\blender.exe"
if not defined BL goto :noblender
if not exist out mkdir out
if not exist out\ground mkdir out\ground
echo GROUND START %date% %time% >> out\_log.txt
echo Using %BL%
echo Baking the street light. This window stays open for hours. Do not close it. Do not close the laptop lid.
echo Progress: count the done_*.txt files in out\ground. There are 178 chunks in all.
powercfg -change -standby-timeout-ac 0
powercfg -change -standby-timeout-dc 0
powercfg -change -hibernate-timeout-ac 0
powercfg -change -hibernate-timeout-dc 0
set APEX_CPU=0
call :pass
call :pass
rem last resort for any chunk the GPU keeps crashing on: the processor (slow)
set APEX_CPU=1
call :pass
powercfg -change -standby-timeout-ac 30
powercfg -change -standby-timeout-dc 15
echo GROUND ALLDONE %date% %time% >> out\_log.txt
echo All done.
pause
endlocal
goto :eof
:pass
for /L %%s in (0,1,199) do call :run %%s
goto :eof
:noblender
echo Blender was not found in C:\Program Files\Blender Foundation.
pause
exit /b 1
:run
if exist "out\ground\done_all.txt" goto :eof
"%BL%" -b --factory-startup --python "%~dp0scripts\bake_ground.py" -- bake %1 %1 32 48 512 160 >> out\_ground_stdout.txt 2>&1
goto :eof
