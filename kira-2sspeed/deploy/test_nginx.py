"""Two servers behind the real configuration of nginx.sh, all on this machine. Needs nginx, openssl and curl:
    python3 -m unittest discover -s kira-2sspeed/deploy -p 'test_*.py'
"""
import base64
import hashlib
import http.server
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name('nginx.sh')
DOMAIN = 'speed.kira.id.vn'


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def backend(name, port, files):
    """Stands in for the containers of one server: says who it is, on the page and on the socket."""
    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'

        def log_message(self, *_):
            pass

        def do_GET(self):
            path = self.path.split('?')[0]
            if path == '/ws' and self.headers.get('Upgrade') == 'websocket':
                key = self.headers['Sec-WebSocket-Key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
                self.send_response(101)
                self.send_header('Upgrade', 'websocket')
                self.send_header('Connection', 'Upgrade')
                self.send_header('Sec-WebSocket-Accept', base64.b64encode(hashlib.sha1(key.encode()).digest()).decode())
                self.send_header('X-Server', name)
                self.end_headers()
                self.close_connection = True
                return
            body = files.get(path, b'')
            self.send_response(200 if path in files else 404)
            self.send_header('X-Server', name)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class Side:
    """One of the two servers."""

    def __init__(self, root, letter, files):
        self.letter, self.dir, self.files = letter, root / letter, files
        self.dir.mkdir()
        self.local, self.bridge, self.http, self.https = (free_port() for _ in range(4))
        self.up = backend(letter, self.local, files)
        self.conf = self.dir / 'nginx.conf'
        temp = ' '.join(f'{k}_temp_path {self.dir}/{k};' for k in ('client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'))
        self.conf.write_text(f'pid {self.dir}/pid; error_log {self.dir}/error.log; events {{}} '
                             f'http {{ access_log off; {temp} include {self.dir}/etc/sites-enabled/*; }}')

    def install(self, root, peer=None, **more):
        env = dict(os.environ, HERE=self.letter, PEER='127.0.0.1' if peer else '', PEER_PORT=str(peer.https if peer else 443), NGINX_DIR=str(self.dir / 'etc'),
                   NGINX_CONF=str(self.conf), CERT=f'{root}/cert.pem', KEY=f'{root}/key.pem', CA=f'{root}/ca.pem', HTTP=str(self.http), HTTPS=str(self.https),
                   LOCAL=f'127.0.0.1:{self.local}', BRIDGE=f'127.0.0.1:{self.bridge}', RELOAD=f'nginx -c {self.conf} -s reload' if (self.dir / 'pid').exists() else 'true', **more)
        return subprocess.run(['bash', SCRIPT], env=env, capture_output=True, text=True)

    def start(self):
        subprocess.run(['nginx', '-c', self.conf], check=True, capture_output=True)

    def stop(self):
        pid = self.dir / 'pid'
        if pid.exists():
            os.kill(int(pid.read_text()), signal.SIGTERM)

    def ask(self, path, sock=False):
        """Status and the server that answered, for a visitor who came in through this side."""
        args = ['curl', '-sS', '--noproxy', '*', '-o', '/dev/null', '-D', '-', '--max-time', '6', '--http1.1', '--cacert', self.dir.parent / 'ca.pem', '--resolve', f'{DOMAIN}:{self.https}:127.0.0.1']
        if sock:
            args += ['-H', 'Connection: Upgrade', '-H', 'Upgrade: websocket', '-H', 'Sec-WebSocket-Version: 13', '-H', 'Sec-WebSocket-Key: a2lyYS0yc3NwZWVkLWNpIQ==']
        out = subprocess.run([*args, f'https://{DOMAIN}:{self.https}{path}'], capture_output=True, text=True).stdout
        who = [line.split(':')[1].strip() for line in out.splitlines() if line.lower().startswith('x-server')]
        return int(out.split()[1]) if out else 0, who[0] if who else None


@unittest.skipUnless(shutil.which('nginx'), 'nginx is not installed')
class TwoServers(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)
        ssl = lambda *a: subprocess.run(['openssl', *a], cwd=self.root, check=True, capture_output=True)
        ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-subj', '/CN=test root', '-days', '2')
        ssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key.pem', '-out', 'req.pem', '-subj', f'/CN={DOMAIN}')
        (self.root / 'san').write_text(f'subjectAltName=DNS:{DOMAIN}')
        ssl('x509', '-req', '-in', 'req.pem', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', 'san', '-out', 'cert.pem')
        self.s = Side(self.root, 'S', {'/': b'page', '/assets/new.js': b'1'})
        self.m = Side(self.root, 'M', {'/': b'page', '/assets/old.js': b'1'})
        for side, peer in ((self.s, self.m), (self.m, self.s)):
            done = side.install(self.root, peer)
            self.assertEqual(0, done.returncode, done.stderr)
            side.start()
            self.addCleanup(side.stop)
        time.sleep(0.3)

    def test_a_room_is_found_from_either_side(self):
        for side in (self.s, self.m):
            for code, home in (('SABCD', 'S'), ('MABCD', 'M'), ('mabcd', 'M')):
                self.assertEqual((101, home), side.ask(f'/ws?room={code}', True), (side.letter, code))

    def test_new_rooms_go_to_singapore_and_to_milan_when_it_is_gone(self):
        for side in (self.s, self.m):
            for path in ('/ws', '/ws?room=', '/ws?room=QABCD'):
                self.assertEqual((101, 'S'), side.ask(path, True), (side.letter, path))
        self.s.up.shutdown()
        self.s.up.server_close()
        self.assertEqual((101, 'M'), self.s.ask('/ws', True))
        self.assertEqual((101, 'M'), self.m.ask('/ws', True))

    def test_the_page_comes_from_here_and_missing_files_from_the_other_side(self):
        self.assertEqual((200, 'S'), self.s.ask('/'))
        self.assertEqual((200, 'M'), self.m.ask('/'))
        self.assertEqual((200, 'M'), self.s.ask('/assets/old.js'))
        self.assertEqual((200, 'S'), self.m.ask('/assets/new.js'))
        self.assertEqual(404, self.s.ask('/assets/none.js')[0], 'no going round in circles')

    def test_the_page_survives_the_loss_of_the_containers_here(self):
        self.s.up.shutdown()
        self.s.up.server_close()
        self.assertEqual((200, 'M'), self.s.ask('/'))

    def test_one_server_alone_takes_everything(self):
        done = self.m.install(self.root)
        self.assertEqual(0, done.returncode, done.stderr)
        time.sleep(0.5)
        for code in ('', 'SABCD', 'MABCD'):
            self.assertEqual((101, 'M'), self.m.ask(f'/ws?room={code}', True))
        self.assertEqual((200, 'M'), self.m.ask('/'))

    def test_a_bad_change_is_taken_back(self):
        site = self.s.dir / 'etc/sites-available/kira-2sspeed'
        before = site.read_text()
        done = self.s.install(self.root, self.m, MAX_CONNS='many')
        self.assertNotEqual(0, done.returncode)
        self.assertEqual(before, site.read_text())
        self.assertEqual((200, 'S'), self.s.ask('/'))

    def test_it_does_not_fight_with_another_file_for_the_name(self):
        other = self.s.dir / 'etc/sites-available/other'
        other.write_text(f'server {{ listen 127.0.0.1:1; server_name {DOMAIN}; }}')
        (self.s.dir / 'etc/sites-enabled/other').symlink_to(other)
        done = self.s.install(self.root, self.m)
        self.assertNotEqual(0, done.returncode)
        self.assertIn('Another file', done.stderr)


if __name__ == '__main__':
    unittest.main()
