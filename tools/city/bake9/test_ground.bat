@echo off
rem Apex Pursuit, Phase 10B: a 2-minute test of the street-light bake on your GPU (the start chunk only).
rem If out\ground\gl_-3_2.png appears and out\_log.txt says OPTIX or CUDA, tonight's bake will work.
setlocal
cd /d "%~dp0"
set "BL="
for /d %%D in ("C:\Program Files\Blender Foundation\Blender*") do if exist "%%~D\blender.exe" set "BL=%%~D\blender.exe"
if not defined BL (
  echo Blender was not found in C:\Program Files\Blender Foundation.
  pause
  exit /b 1
)
if not exist out\ground mkdir out\ground
echo Testing on the GPU, about 2 minutes...
"%BL%" -b --factory-startup --python "%~dp0scripts\bake_ground.py" -- one -3 2 32 48 512 160 > out\_ground_test.txt 2>&1
findstr /c:"ground -3_2" out\_log.txt
if exist "out\ground\gl_-3_2.png" (echo TEST OK: out\ground\gl_-3_2.png was made.) else (echo TEST FAILED: send me out\_ground_test.txt)
pause
endlocal
