"""Build a small launch site from a shared catalog and previously downloaded assets."""
import gzip,hashlib,html,json,shutil,sqlite3,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parent
DIST=ROOT/'dist'
DATA=json.loads((ROOT/'content/catalog.json').read_text(encoding='utf8'))
ARCHIVE=ROOT.parent/'n8n-public-build/archive.sqlite3'
def build():
    DIST.mkdir(exist_ok=True);assets=DIST/'assets';assets.mkdir(exist_ok=True)
    manifest=[]
    if ARCHIVE.exists():
        c=sqlite3.connect(ARCHIVE)
        fonts={'regular.woff2':'https://n8n.io/assets/fonts/baumer/uniwidth/n8n-baumer-uniwidth-regular.woff2',
               'medium.woff2':'https://n8n.io/assets/fonts/baumer/uniwidth/n8n-baumer-uniwidth-medium.woff2',
               'mono.woff2':'https://n8n.io/assets/fonts/baumer/uniwidth/n8n-baumer-mono-regular.woff2'}
        requested={**fonts,**{a['id']+'.svg':'https://n8n.io/nodes/'+a['id']+'.svg' for a in DATA['integrations'] if not a.get('runtime') or a['id']=='webhook'}}
        for name,url in requested.items():
            row=c.execute("SELECT body FROM urls WHERE url=? AND state='saved'",(url,)).fetchone()
            if not row:raise RuntimeError('Missing downloaded design asset: '+url)
            body=gzip.decompress(row[0]);(assets/name).write_bytes(body)
            manifest.append({'file':'assets/'+name,'source':url,'sha256':hashlib.sha256(body).hexdigest()})
        c.close()
    else:
        manifest=json.loads((ROOT/'asset-provenance.json').read_text())
        for item in manifest:
            if not (DIST/item['file']).exists():raise RuntimeError('Retain the extracted dist/assets files for standalone rebuilding.')
    (ROOT/'asset-provenance.json').write_text(json.dumps(manifest,indent=2))
    (DIST/'catalog.json').write_text(json.dumps(DATA,ensure_ascii=False),encoding='utf8')
    for name in ('app.js','styles.css','backend-client.js'):shutil.copyfile(ROOT/'src'/name,DIST/name)
    for file in (ROOT/'src/assets').glob('*.svg'):shutil.copyfile(file,assets/file.name)
    shutil.copytree(ROOT/'src/assets/brand',assets/'brand',dirs_exist_ok=True)
    shutil.copyfile(ROOT/'src/site.webmanifest',DIST/'site.webmanifest')
    base=[('/',DATA['description'],'Design clear, connected workflows.'),('/product/','A workflow you can follow','Build, inspect and organize your automations.'),('/pricing/','Start building. Grow with confidence.','Explore the workspace preview and plan your next step.'),('/integrations/','Your tools. Connected.','Browse the launch integration catalog.'),('/workflows/','Start with a workflow. Make it yours.','Explore workflow blueprints for useful everyday tasks.'),('/docs/','Your first workflow starts here.','A practical guide to the workspace preview.'),('/contact/','Let’s build something useful.','Prepare your enquiry for our team.'),('/privacy/','Privacy','How this preview handles your data.'),('/terms/','Terms','Preview terms and limitations.'),('/login/','Welcome back','Open your local workspace preview.'),('/signup/','Build your first workflow','Create your local workspace preview.'),('/reset-password/','Account access','Learn how preview workspace access works.'),('/onboarding/','Make yourself at home','Set up your preview workspace.'),('/app/','Overview','Your workspace at a glance.'),('/app/workflows/','Your workflows','Manage the blueprints saved in this browser.'),('/app/editor/new/','Workflow editor','Design and validate a workflow blueprint.'),('/app/connections/','Connections','Plan the connections your workflow needs.'),('/app/executions/','Validation history','Inspect local workflow validation results.'),('/app/settings/','Workspace settings','Manage your local workspace.'),('/app/billing/','Usage and billing','Preview usage and subscription information.')]
    base += [('/app/operations/','Operations','Inspect execution health and account activity.'),('/app/support/','Support','Manage saved support conversations.')]
    base += [('/app/webhooks/','Webhook triggers','Manage signed inbound workflow triggers.')]
    base += [('/app/schedules/','Scheduled workflows','Manage hourly workflow schedules.')]
    base += [('/integrations/'+a['id']+'/',a['name']+' integration',a['description']) for a in DATA['integrations']]
    base += [('/workflows/'+w['id']+'/',w['name'],w['description']) for w in DATA['workflows']]
    shell=(ROOT/'src/index.html').read_text(encoding='utf8')
    for route,title,desc in base:
        target=DIST/route.strip('/')/'index.html';target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(shell.replace('{{TITLE}}',html.escape(title+' | '+DATA['brand'])).replace('{{DESCRIPTION}}',html.escape(desc,quote=True)).replace('{{FALLBACK}}',f'<main class="container section"><h1>{html.escape(title)}</h1><p>{html.escape(desc)}</p><a href="/">Home</a> · <a href="/integrations/">Integrations</a> · <a href="/workflows/">Workflows</a></main>'),encoding='utf8')
    shutil.copyfile(DIST/'index.html',DIST/'404.html')
    (DIST/'robots.txt').write_text('User-agent: *\nDisallow: /app/\nDisallow: /login/\nDisallow: /signup/\n')
    (ROOT/'route-manifest.json').write_text(json.dumps([r[0] for r in base],indent=2))
    print(f"Built {len(base)} routes using {len(DATA['integrations'])} tool records, {len(DATA['workflows'])} workflow records and {len(manifest)} reused assets.")
if __name__=='__main__':
    build()
    import sys
    script='build-standalone.mjs' if '--standalone' in sys.argv else 'build-worker.mjs'
    subprocess.run(['node',str(ROOT/'scripts'/script)],check=True,cwd=ROOT)
