"""خادم ثابت بسيط لعرض نسخة الويب من التطبيق (مع MIME الصحيح لملفات wasm)."""
import http.server, socketserver, mimetypes

mimetypes.add_type('application/wasm', '.wasm')

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory='build/web', **kw)

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(('0.0.0.0', 8090), H) as s:
    print('Serving on 8090')
    s.serve_forever()
