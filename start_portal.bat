@echo off
title Voter Management Portal (मतदाता प्रबंधन पोर्टल)
echo ========================================================
echo     भारत निर्वाचन आयोग - निर्वाचक प्रबंधन पोर्टल
echo     Assembly: 23-रतनगढ़ ^| Part: 30-राजलदेसर
echo ========================================================
echo.
echo Starting Web Server on http://localhost:3000 ...
cd /d "%~dp0"

start http://localhost:3000
node server.js
pause
