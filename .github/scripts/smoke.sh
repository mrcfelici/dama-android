#!/bin/bash
# Avvia l'app su un emulatore e raccoglie eventuali crash
set -x
PKG=com.damavarianti.app
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
echo "=== primo avvio ==="
adb shell am start -W -n $PKG/.MainActivity
sleep 12
adb exec-out screencap -p > screen1.png
# accetta la richiesta notifiche come farebbe l'utente
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml ui1.xml >/dev/null 2>&1
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS
sleep 10
adb shell pidof $PKG || echo "PROCESSO NON ATTIVO dopo il primo avvio"
echo "=== secondo avvio ==="
adb shell am start -W -n $PKG/.MainActivity
sleep 15
adb shell pidof $PKG || echo "PROCESSO NON ATTIVO dopo il secondo avvio"
adb exec-out screencap -p > screen2.png
adb logcat -d -b crash > crash.txt
adb logcat -d > logcat.txt
echo "=== CRASH ==="
cat crash.txt
echo "=== LOG APP ==="
grep -iE "damavarianti|AndroidRuntime|FATAL|chromium" logcat.txt | tail -80
echo '=== CONSOLE JS ==='
grep -E 'CONSOLE|dama:' logcat.txt | tail -20
if grep -qE 'Uncaught' logcat.txt; then echo 'ERRORE JAVASCRIPT'; exit 1; fi
if grep -q 'FATAL EXCEPTION' crash.txt; then echo 'CRASH RILEVATO'; exit 1; fi
exit 0
