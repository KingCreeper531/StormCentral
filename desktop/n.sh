/usr/bin/python3.12 notifier.py /tmp/bench/aw/n.log /tmp/bench/aw/n.cmd & sleep 1.5
gdbus call --session --timeout 5 --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.GetServerInformation
gdbus call --session --timeout 5 --dest org.freedesktop.Notifications --object-path /org/freedesktop/Notifications --method org.freedesktop.Notifications.Notify x 0 "" t b "[]" "{}" 5
kill %1
