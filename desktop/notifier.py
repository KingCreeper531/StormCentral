"""A desktop's notifications: writes down each, and does what a file says ("click 3", "dismiss 3")."""
import json, sys, time, os
import dbus, dbus.mainloop.glib, dbus.service
from gi.repository import GLib
N="org.freedesktop.Notifications"; log=open(sys.argv[1],"a",buffering=1); cmd=sys.argv[2]; pos=0
def say(**k): log.write(json.dumps({"at":time.time(),**k})+"\n")
class D(dbus.service.Object):
    n=0
    @dbus.service.method(N,in_signature="susssasa{sv}i",out_signature="u")
    def Notify(self,app,rep,icon,title,body,actions,hints,timeout):
        if rep: i=int(rep)
        else: D.n+=1; i=D.n
        say(do="show",id=i,replaces=int(rep),title=str(title),body=str(body),urgency=int(hints.get("urgency",1)),timeout=int(timeout),silent=bool(hints.get("suppress-sound",False)),actions=[str(a) for a in actions]); return dbus.UInt32(i)
    @dbus.service.method(N,in_signature="u")
    def CloseNotification(self,i): say(do="close",id=int(i)); self.NotificationClosed(i,3)
    @dbus.service.method(N,out_signature="as")
    def GetCapabilities(self): return ["body","actions","persistence","sound"]
    @dbus.service.method(N,out_signature="ssss")
    def GetServerInformation(self): return ("fake","test","1","1.2")
    @dbus.service.signal(N,signature="uu")
    def NotificationClosed(self,i,r): pass
    @dbus.service.signal(N,signature="us")
    def ActionInvoked(self,i,k): pass
dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
bus=dbus.SessionBus(); name=dbus.service.BusName(N,bus); d=D(bus,"/org/freedesktop/Notifications")
def look():
    global pos
    if os.path.exists(cmd):
        t=open(cmd).read()[pos:]; pos+=len(t)
        for l in t.split("\n"):
            w=l.split()
            if len(w)==2:
                i=dbus.UInt32(int(w[1]))
                if w[0]=="click": d.ActionInvoked(i,"default")
                d.NotificationClosed(i,2); say(do=w[0],id=int(i))
    return True
GLib.timeout_add(100,look); GLib.MainLoop().run()
