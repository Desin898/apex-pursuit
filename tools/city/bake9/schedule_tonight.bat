@echo off
rem Schedules run_bake.bat for 00:00 tonight (Windows Task Scheduler, task "ApexCityBake").
rem Leave the PC on and plugged in, and stay signed in (locking the screen is fine).
schtasks /create /tn "ApexCityBake" /tr "\"%~dp0run_bake.bat\"" /sc once /st 00:00 /f
if errorlevel 1 (
  echo Could not create the task. Right-click this file and choose "Run as administrator".
) else (
  echo Scheduled: Blender will start baking at 00:00. Results go to "%~dp0out".
  echo To cancel:  schtasks /delete /tn ApexCityBake /f
)
pause
