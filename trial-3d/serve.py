import http.server,os
os.chdir("./out-3d/site")
H=http.server.SimpleHTTPRequestHandler; H.extensions_map={**H.extensions_map,".mjs":"text/javascript",".pbf":"application/x-protobuf",".woff2":"font/woff2"}; H.log_message=lambda *a:None
http.server.ThreadingHTTPServer(("127.0.0.1",3290),H).serve_forever()
