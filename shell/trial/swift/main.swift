import Cocoa
import WebKit
// The smallest Mac app with the same page, to compare sizes.
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900), styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
let view = WKWebView(frame: .zero)
window.contentView = view
view.load(URLRequest(url: URL(string: "https://app.stormcentralwx.com/")!))
window.makeKeyAndOrderFront(nil)
app.run()
