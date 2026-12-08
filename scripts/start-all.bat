@echo off
setlocal
set ROOT=%~dp0..
echo [1/3] MySQL 8.4 baslatiliyor (127.0.0.1:3306)...
call "%ROOT%\scripts\start-mysql.bat"
timeout /t 3 /nobreak >nul

echo [2/3] JoBridge API + SOAP + gRPC baslatiliyor (localhost:3100)...
start "JoBridge Server" cmd /k "cd /d "%ROOT%\server" && npm start"

echo [3/3] JoBridge Vue arayuzu baslatiliyor (localhost:5173)...
start "JoBridge Web" cmd /k "cd /d "%ROOT%\web" && npm run dev"

echo Tum servisler baslatildi: http://localhost:5173
