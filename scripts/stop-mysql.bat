@echo off
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqladmin.exe" -u root -h 127.0.0.1 --protocol=TCP shutdown
echo MySQL stopped.
