## the app's first page

**01-first-page.png** The app as somebody sees it who has just installed it.

## turning notifications on

**02-asks.png** Notifications switched on in the settings: Android has to ask whether the app may.

Android asked.

**03-asked.png** The settings after the answer.

**04-test.png** The test notification, sent from the settings.

## Daily

**05-daily.png** Daily for Norman, Oklahoma, without a warning.

## Broadcast

**06-broadcast-upright.png** Broadcast with the phone upright: the clock and the gesture bar.

**07-broadcast-wide.png** Broadcast with the phone on its side.

## notifications in English

Android has, tornado, en:
```
android.title=String (Tornado Warning: Norman, OK)
android.text=String (Until 1:10 PM. Tornado Warning issued December 28 at 12:35PM CST until December 28 at 1:10PM CST by NWS Norman OK)
android.bigText=String (Until 1:10 PM. Tornado Warning issued December 28 at 12:35PM CST until December 28 at 1:10PM CST by NWS Norman OK)
android.title=String (Serial console enabled)
android.text=String (Performance is impacted. To disable, check bootloader.)
```

**08-lock-tornado-en.png** The tornado warning on the lock screen, as it comes (en).

**09-lock-tornado-en-open.png** The same, opened.

**10-shade-tornado-en.png** The same in the list pulled down from the top.

Android has, flood, en:
```
android.title=String (Flood Warning: Norman, OK)
android.text=String (Moderate flooding now: Canadian River at Purcell. Some buildings and roads near the river can be under water. Until Tue 2:37 PM. Never drive or walk through water on a road.)
android.bigText=String (Moderate flooding now: Canadian River at Purcell. Some buildings and roads near the river can be under water. Until Tue 2:37 PM. Never drive or walk through water on a road.)
android.title=String (Serial console enabled)
android.text=String (Performance is impacted. To disable, check bootloader.)
```

**11-lock-flood-en.png** The flood warning on the lock screen, as it comes (en).

**12-lock-flood-en-open.png** The same, opened.

**13-shade-flood-en.png** The same in the list pulled down from the top.

## widgets in English

**14-daily-tornado.png** Daily under the tornado warning.

**15-home-before.png** The home screen before.

**16-widget-list.png** The phone's list of widgets.

**17-widget-choice.png** The app's widgets, as the phone offers them.

**18-widgets-english.png** The app in English on an English phone.

The app is closed (no process).

What ran:
```
12-28 12:56:48.316  5260  5260 D WM-WorkerWrapper: Starting work for io.github.kingcreeper531.stormcentral.AlertsWorker
12-28 12:56:48.319  5260  5260 D WM-WorkerWrapper: Starting work for io.ionic.backgroundrunner.plugin.RunnerWorker
12-28 12:56:49.857  5260  5276 I WM-WorkerWrapper: Worker result SUCCESS for Work [ id=0babd0a1-6a45-454c-851c-cbb4b299d51d, tags={ io.github.kingcreeper531.stormcentral.AlertsWorker } ]
12-28 12:56:56.729  5260  5276 I WM-WorkerWrapper: Worker result SUCCESS for Work [ id=7a75e918-21b8-45b7-8828-a93f76ab72bb, tags={ io.ionic.backgroundrunner.plugin.RunnerWorker,io.github.kingcreeper5
```

The background runner had nothing to complain of.

**19-widget-own-check-en.png** The widget after Android's own check found the tornado warning, the app closed since before it was out (en). The phone's clock is 16 minutes ahead, and only Android's own check was given the warning.

Android has:
```
android.title=String (Tornado Warning: Norman, OK)
android.text=String (Until 1:14 PM. Tornado Warning issued December 28 at 12:39PM CST until December 28 at 1:14PM CST by NWS Norman OK)
android.bigText=String (Until 1:14 PM. Tornado Warning issued December 28 at 12:39PM CST until December 28 at 1:14PM CST by NWS Norman OK)
android.title=String (Tornado Warning: Norman, OK)
android.text=String (Until 1:12 PM. Tornado Warning issued December 28 at 12:37PM CST until December 28 at 1:12PM CST by NWS Norman OK)
android.bigText=String (Until 1:12 PM. Tornado Warning issued December 28 at 12:37PM CST until December 28 at 1:12PM CST by NWS Norman OK)
android.title=String (Serial console enabled)
android.text=String (Performance is impacted. To disable, check bootloader.)
```

This step stopped: Error: Command failed: adb shell cmd jobscheduler run -f -n androidx.work.systemjobscheduler io.github.kingcreeper531.stormcentral 41 Could not find job 41 in package io.github.kingcreeper531.stormcentral / namespace androidx.work.systemjobscheduler / user 0 

**20-stopped.png** Where it stopped.

## everything in Spanish on an English phone

**21-daily-spanish.png** Daily with the app in Spanish.

**22-widgets-spanish.png** The app in Spanish on an English phone.

The app is closed (no process).

What ran:
```
12-28 14:48:37.337  5816  5816 D WM-WorkerWrapper: Starting work for io.github.kingcreeper531.stormcentral.AlertsWorker
12-28 14:48:37.340  5816  5816 D WM-WorkerWrapper: Starting work for io.ionic.backgroundrunner.plugin.RunnerWorker
12-28 14:48:39.138  5816  5831 I WM-WorkerWrapper: Worker result SUCCESS for Work [ id=0babd0a1-6a45-454c-851c-cbb4b299d51d, tags={ io.github.kingcreeper531.stormcentral.AlertsWorker } ]
12-28 14:48:45.736  5816  5830 I WM-WorkerWrapper: Worker result SUCCESS for Work [ id=7a75e918-21b8-45b7-8828-a93f76ab72bb, tags={ io.ionic.backgroundrunner.plugin.RunnerWorker,io.github.kingcreeper5
```

The background runner had nothing to complain of.

**23-widget-own-check-es.png** The widget after Android's own check found the tornado warning, the app closed since before it was out (es). The phone's clock is 125 minutes ahead, and only Android's own check was given the warning.

Android has:
```
android.title=String (Aviso de tornado: Norman, OK)
android.text=String (Hasta la 1:17 p. m. Refúgiate ahora.)
android.bigText=String (Hasta la 1:17 p. m. Refúgiate ahora.)
android.title=String (Serial console enabled)
android.text=String (Performance is impacted. To disable, check bootloader.)
```

What ran:
```
12-28 16:19:42.331  6033  6033 D WM-WorkerWrapper: Starting work for io.github.kingcreeper531.stormcentral.AlertsWorker
12-28 16:19:42.335  6033  6033 D WM-WorkerWrapper: Starting work for io.ionic.backgroundrunner.plugin.RunnerWorker
12-28 16:19:43.607  6033  6049 I WM-WorkerWrapper: Worker result SUCCESS for Work [ id=0babd0a1-6a45-454c-851c-cbb4b299d51d, tags={ io.github.kingcreeper531.stormcentral.AlertsWorker } ]
12-28 16:19:50.771  6033  6047 I WM-WorkerWrapper: Worker result SUCCESS for Work [ id=7a75e918-21b8-45b7-8828-a93f76ab72bb, tags={ io.ionic.backgroundrunner.plugin.RunnerWorker,io.github.kingcreeper5
```

The background runner had nothing to complain of.

It says: "Avisos comprobados: 12:44 p.m.".

**24-widget-last-checked-es.png** The widget when nobody has read the list for the page for 215 minutes (es).

**25-widget-cannot-check-es.png** The widget for a new place while the weather service's list can't be had (es).

Android has, tornado, es:
```
android.title=String (Aviso de tornado: Norman, OK)
android.text=String (Hasta la 1:21 p. m. Refúgiate ahora.)
android.bigText=String (Hasta la 1:21 p. m. Refúgiate ahora.)
android.title=String (Serial console enabled)
android.text=String (Performance is impacted. To disable, check bootloader.)
```

**26-lock-tornado-es.png** The tornado warning on the lock screen, as it comes (es).

**27-lock-tornado-es-open.png** The same, opened.

**28-shade-tornado-es.png** The same in the list pulled down from the top.

Android has, flood, es:
```
android.title=String (Aviso de inundación: Norman, OK)
android.text=String (Inundación moderada ahora: Canadian River en Purcell. Algunos edificios y calles cerca del río pueden quedar bajo el agua. Hasta el martes a las 2:48 p. m. Nunca cruces una calle o carretera inundada, ni en auto ni a pie.)
android.bigText=String (Inundación moderada ahora: Canadian River en Purcell. Algunos edificios y calles cerca del río pueden quedar bajo el agua. Hasta el martes a las 2:48 p. m. Nunca cruces una calle o carretera inundada, ni en auto ni a pie.)
android.title=String (Serial console enabled)
android.text=String (Performance is impacted. To disable, check bootloader.)
```

**29-lock-flood-es.png** The flood warning on the lock screen, as it comes (es).

**30-lock-flood-es-open.png** The same, opened.

**31-shade-flood-es.png** The same in the list pulled down from the top.

Steps: app success, server success, emulator success
