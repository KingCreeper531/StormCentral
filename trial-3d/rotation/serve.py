import functools
import http.server

H = http.server.SimpleHTTPRequestHandler
H.extensions_map = {**H.extensions_map, ".mjs": "text/javascript", ".pbf": "application/x-protobuf", ".woff2": "font/woff2"}
http.server.ThreadingHTTPServer(("127.0.0.1", 3291), functools.partial(H, directory="out-3d/site")).serve_forever()
