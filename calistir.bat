@echo off
cd /d "%~dp0"
echo ITU Onkosul Diyagrami baslatiliyor...
python -m pip install -r requirements.txt -q
python server.py
pause
