#!/usr/bin/env python3
"""Publica o SEO Livre (Astro) na Cloudflare: embute o dist/ no Worker + rotas /api/*.

Uso: npm run build && python3 deploy.py
URL: https://seo-livre.clarinsantista.workers.dev
"""
import base64, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(ROOT, 'dist')
ACCOUNT_ID = 'ad12291ee9a0c7f60bf431b4aaa601be'
WORKER_NAME = 'seo-livre'

if not os.path.isdir(DIST):
    print('dist/ não existe. Rode antes: npm install && npm run build', file=sys.stderr)
    sys.exit(1)

files = {}
for dirpath, _, names in os.walk(DIST):
    for n in names:
        full = os.path.join(dirpath, n)
        rel = '/' + os.path.relpath(full, DIST).replace(os.sep, '/')
        files[rel] = base64.b64encode(open(full, 'rb').read()).decode()

api = open(os.path.join(ROOT, 'worker', 'worker.js'), encoding='utf-8').read()

worker = f"""
const FILES = {json.dumps(files)};
const TYPES = {{'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.xml':'application/xml','.txt':'text/plain','.webmanifest':'application/manifest+json','.ico':'image/x-icon','.json':'application/json'}};
{api}
export default {{
  async fetch(req, env) {{
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return handleApi(req, url, env);
    let path = url.pathname;
    if (path === '/') path = '/index.html';
    else if (path.endsWith('/')) path += 'index.html';
    const b64 = FILES[path];
    if (!b64) return new Response('Página não encontrada.', {{ status: 404, headers: {{ 'content-type': 'text/plain; charset=utf-8' }} }});
    const ext = path.slice(path.lastIndexOf('.'));
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return new Response(bytes, {{ headers: {{
      'content-type': (TYPES[ext] || 'application/octet-stream') + '; charset=utf-8',
      'cache-control': path.endsWith('.html') || path.endsWith('.js') || path.endsWith('.webmanifest') ? 'no-cache' : 'public, max-age=3600',
      ...(path.startsWith('/icons/') ? {{ 'access-control-allow-origin': '*' }} : {{}}),
      'x-content-type-options': 'nosniff',
    }} }});
  }}
}};
"""

# Service bindings para auditar os outros sites do Washington em workers.dev
# (a Cloudflare bloqueia Worker buscar Worker da mesma conta pelo endereço público).
SITES_WASHINGTON = ['avaliacaoemsantos', 'crm-imobiliario-site', 'imoveis-nextjs', 'imoveis-washington-ciocci',
                    'landing-pages-corretores', 'laudoimovel', 'mundo-digital', 'peritoavaliador', 'seo-livre',
                    'site1', 'washington-trumpet-aulas']
BINDINGS = [{'type': 'service', 'name': 'SVC_' + s.replace('-', '_').upper(), 'service': s} for s in SITES_WASHINGTON]

code = """
async () => {
  const accountId = %s;
  const meta = { main_module: 'worker.js', compatibility_date: '2026-12-12', bindings: %s };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
  form.append('worker.js', new Blob([%s], { type: 'application/javascript+module' }), 'worker.js');
  const r = await cloudflare.request({ method: 'PUT', path: `/accounts/${accountId}/workers/scripts/%s`, body: form });
  const sub = await cloudflare.request({ method: 'POST', path: `/accounts/${accountId}/workers/scripts/%s/subdomain`, body: { enabled: true } });
  return { deploy: r.success, deployErrors: r.errors, subdomain: sub.success, subdomainErrors: sub.errors };
}
""" % (json.dumps(ACCOUNT_ID), json.dumps(BINDINGS), json.dumps(worker), WORKER_NAME, WORKER_NAME)

r = subprocess.run(
    ['/opt/hatch/bin/cloudflare', 'execute', '--arguments-json', json.dumps({'code': code})],
    capture_output=True, text=True, timeout=300,
)
print(r.stdout[-800:])
if r.returncode != 0:
    print(r.stderr[-800:], file=sys.stderr)
sys.exit(r.returncode)
