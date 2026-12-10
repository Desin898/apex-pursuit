@echo off
rem Schedules run_ground.bat for 00:00 tonight (Windows Task Scheduler, task "ApexGroundBake").
rem Leave the PC on and plugged in, and stay signed in (locking the screen is fine).
schtasks /create /tn "ApexGroundBake" /tr "\"%~dp0run_ground.bat\"" /sc once /st 00:00 /f
if errorlevel 1 (
  echo Could not create the task. Right-click this file and choose "Run as administrator".
) else (
  echo Scheduled: Blender will start baking the street light at 00:00. Results go to "%~dp0out\ground".
  echo To cancel:  schtasks /delete /tn ApexGroundBake /f
)
pause
