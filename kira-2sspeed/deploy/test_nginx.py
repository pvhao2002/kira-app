"""nginx.sh and nginx.conf on a real nginx, with other ports. Needs nginx, openssl and curl. From the repo root:
    python3 -m unittest discover -s kira-2sspeed/deploy -p 'test_*.py'
"""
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

HERE = Path(__file__).parent
DOMAIN = 'speed.kira.id.vn'


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Container(http.server.BaseHTTPRequestHandler):
    """Stands in for the UI container."""
    protocol_version = 'HTTP/1.1'

    def log_message(self, *_):
        pass

    def do_GET(self):
        wants = f"{self.headers.get('Connection')} {self.headers.get('Upgrade')}"
        self.send_response(101 if self.path == '/ws' and wants == 'upgrade websocket' else 200)
        self.send_header('X-Host', self.headers.get('Host', ''))
        self.send_header('Connection', 'Upgrade' if self.path == '/ws' else 'close')
        self.send_header('Upgrade' if self.path == '/ws' else 'Content-Length', 'websocket' if self.path == '/ws' else '0')
        self.end_headers()
        self.close_connection = True


class Site(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, True)
        self.etc = self.root / 'etc'
        for d in ('etc/sites-available', 'etc/sites-enabled', 'deploy'):
            (self.root / d).mkdir(parents=True)
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key', '-out', 'cert', '-days', '2', '-subj', f'/CN={DOMAIN}',
                        '-addext', f'subjectAltName=DNS:{DOMAIN}'], cwd=self.root, check=True, capture_output=True)
        up = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Container)
        threading.Thread(target=up.serve_forever, daemon=True).start()
        self.addCleanup(up.server_close)
        self.addCleanup(up.shutdown)
        self.http, self.https = free_port(), free_port()
        site = (HERE / 'nginx.conf').read_text()
        for a, b in (('listen 80;', f'listen 127.0.0.1:{self.http};'), ('listen 443 ', f'listen 127.0.0.1:{self.https} '), ('127.0.0.1:4212', f'127.0.0.1:{up.server_port}'),
                     ('/etc/ssl/cloudflare/kira.id.vn.pem', f'{self.root}/cert'), ('/etc/ssl/cloudflare/kira.id.vn.key', f'{self.root}/key')):
            self.assertIn(a, site)
            site = site.replace(a, b)
        shutil.copy(HERE / 'nginx.sh', self.root / 'deploy')
        self.site = self.root / 'deploy/nginx.conf'
        self.site.write_text(site)
        temp = ' '.join(f'{k}_temp_path {self.root}/{k};' for k in ('client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'))
        self.main = self.root / 'main.conf'
        self.main.write_text(f'pid {self.root}/pid; error_log {self.root}/error.log; events {{}} http {{ access_log off; {temp} include {self.etc}/sites-enabled/*; }}')
        subprocess.run(['nginx', '-c', self.main], check=True, capture_output=True)
        self.addCleanup(lambda: os.kill(int((self.root / 'pid').read_text()), signal.SIGTERM))

    def install(self):
        done = subprocess.run(['bash', self.root / 'deploy/nginx.sh'], capture_output=True, text=True, env=dict(
            os.environ, NGINX_DIR=str(self.etc), NGINX_TEST=f'nginx -t -c {self.main}', NGINX_RELOAD=f'nginx -c {self.main} -s reload'))
        time.sleep(0.3)
        return done

    def ask(self, url, *more):
        out = subprocess.run(['curl', '-sS', '--noproxy', '*', '-o', '/dev/null', '-D', '-', '--max-time', '5', '--http1.1', '--cacert', self.root / 'cert', '--resolve',
                              f'{DOMAIN}:{self.https}:127.0.0.1', '--resolve', f'{DOMAIN}:{self.http}:127.0.0.1', *more, url], capture_output=True, text=True).stdout.splitlines()
        return (int(out[0].split()[1]) if out else 0), dict(line.split(': ', 1) for line in out[1:] if ': ' in line)

    def serves(self):
        return self.ask(f'https://{DOMAIN}:{self.https}/')[0] == 200

    def test_page_and_socket_come_through(self):
        self.assertEqual(0, self.install().returncode)
        self.assertEqual((200, DOMAIN), (lambda a: (a[0], a[1]['X-Host']))(self.ask(f'https://{DOMAIN}:{self.https}/')))
        self.assertEqual(101, self.ask(f'https://{DOMAIN}:{self.https}/ws', '-H', 'Connection: Upgrade', '-H', 'Upgrade: websocket')[0])
        code, headers = self.ask(f'http://{DOMAIN}:{self.http}/a?b=c')
        self.assertEqual((301, f'https://{DOMAIN}/a?b=c'), (code, headers['Location']))

    def test_nothing_happens_when_nothing_changed(self):
        self.assertIn('in place', self.install().stdout)
        self.assertIn('up to date', self.install().stdout)
        self.site.write_text(self.site.read_text().replace('60s', '61s'))
        self.assertIn('in place', self.install().stdout)

    def test_a_site_that_nginx_refuses_is_taken_back(self):
        good = self.site.read_text()
        self.site.write_text('nonsense')
        self.assertEqual(1, self.install().returncode)
        self.assertEqual([], [*self.etc.glob('*/*')])
        self.site.write_text(good)
        self.assertEqual(0, self.install().returncode)
        self.site.write_text('nonsense')
        self.assertEqual(1, self.install().returncode)
        self.assertEqual(good, (self.etc / 'sites-enabled/kira-2sspeed').read_text())
        self.assertTrue(self.serves())

    def test_a_site_with_the_same_name_is_left_alone(self):
        other = self.etc / 'sites-available/other'
        other.write_text(f'server {{ listen 127.0.0.1:{free_port()}; server_name a.example {DOMAIN}; }}')
        (self.etc / 'sites-enabled/other').symlink_to(other)
        done = self.install()
        self.assertEqual(1, done.returncode)
        self.assertIn('sites-enabled/other', done.stderr)
        self.assertFalse((self.etc / 'sites-enabled/kira-2sspeed').exists())


if __name__ == '__main__':
    unittest.main()
