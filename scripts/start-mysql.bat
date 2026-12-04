@echo off
set ROOT=%~dp0..
set MYSQL_BIN=C:\Program Files\MySQL\MySQL Server 8.4\bin
start "" "%MYSQL_BIN%\mysqld.exe" --basedir="C:\Program Files\MySQL\MySQL Server 8.4" --datadir="%ROOT%\.mysql\data" --port=3306 --bind-address=127.0.0.1 --mysqlx=0 --log-bin-trust-function-creators=1 --log-error="%ROOT%\.mysql\error.log"
echo MySQL starting on 127.0.0.1:3306
