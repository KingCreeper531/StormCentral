cd /tmp/bench/aw; exec xvfb-run -a -s "-screen 0 1400x900x24" dbus-run-session -- node "$@"
