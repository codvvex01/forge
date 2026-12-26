"""Local PWA tests. Intercept every Worker request, never spend real credits."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import os
from pathlib import Path
import shutil
import threading
from playwright.sync_api import sync_playwright, expect


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        # Serve the production subpath. Simulate an edge with stale home.js
        # at the old URL, even for a brand new browser profile.
        if not self.path.startswith('/kagirov/'):
            return self.send_error(404)
        self.path = self.path[len('/kagirov'):]
        if self.path == '/home.js':
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.end_headers()
            self.wfile.write(b'export function home(el){el.innerHTML="<button id=cal></button>"}')
            return
        super().do_GET()

    def log_message(self, *args):
        pass


os.chdir(Path(__file__).resolve().parents[1])
server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}'
url = origin + '/kagirov/'
worker = 'https://kgrv-ai.kagirovvv768.workers.dev/v1/'
status = dict(active=True, expires_at=None, requests_today=2, limits={'requests_per_day': 12})
models = [dict(id='claude-sonnet-5', efforts=['high', 'extra']), dict(id='gpt-6-luna', efforts=[]), dict(id='other')]
sent = []
failures = []
mode = 'ok'
reply = """# План
<script>window.xss=true</script>
![слежение](https://example.invalid/a)
[опасно](javascript:alert(1))

| Вес | Повторы |
|---|---|
| 12 | 8 |

> Отдых

- Шаг 1

$\\frac{1}{2}$

```js
const x = '<img src=x onerror=alert(1)>'
```
```kgrv
{"name":"Новая","days":[{"weekday":1,"name":"Сила","exercises":[{"name":"Планка","sets":2,"reps":40,"rest":60}]}]}
```"""


def mock(route):
    req = route.request
    path = req.url[len(worker):]
    headers = {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization,Content-Type',
               'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Cache-Control': 'no-store'}
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers=headers)
    if path == 'activate':
        assert 'authorization' not in req.headers
        assert req.method == 'POST'
        if req.post_data_json == {'code': 'test-only'}:
            return route.fulfill(status=201, json={'token': 'test-session', 'subscription_id': 'id', 'expires_at': None}, headers=headers)
        return route.fulfill(status=400, json={'error': 'bad_code', 'message': 'never show this'}, headers=headers)
    assert req.headers['authorization'] == 'Bearer test-session'
    if path == 'status':
        return route.fulfill(json=status, status=401 if mode == 'revoked' else 200, headers=headers)
    if path == 'models':
        return route.fulfill(json={'object': 'list', 'data': models}, headers=headers)
    if path == 'logout':
        assert req.method == 'POST'
        return route.fulfill(json={'ok': True}, headers=headers)
    assert path == 'chat/completions' and req.method == 'POST'
    sent.append(req.post_data_json)
    assert len(req.post_data_buffer) <= 24000
    if mode in (413, 429, 503):
        return route.fulfill(status=mode, json={'error': 'mock'}, headers=headers)
    response = reply[reply.index('```kgrv'):] if req.post_data_json['messages'][-1]['content']=='Создай новую программу' else reply
    chunks = [json.dumps({'choices': [{'delta': {'content': t}}]}) for t in (response[:5], response[5:])]
    body = ''.join('data: '+chunk+'\r\n\r\n' for chunk in chunks+['[DONE]'])
    return route.fulfill(body=body, content_type='text/event-stream', headers=headers)


def check_size(page):
    assert page.evaluate("""() => [...document.querySelectorAll('html,#aiSpace,.aiGate,.aiScroll,.aiHeader,.home header,.aiFooter')]
        .every(el=>el.scrollWidth<=el.clientWidth+1)""")


def exercise(page):
    global mode
    page.set_default_timeout(6000)
    page.on('pageerror', lambda e: failures.append(str(e)))
    page.on('console', lambda m: failures.append('credential leak') if 'test-session' in m.text or 'test-only' in m.text else None)
    page.route(worker+'**', mock)
    page.goto(url)
    click, loc = page.click, page.locator
    def fill(selector, value):
        if selector.startswith('.aiComposer'):
            expect(loc('dialog#confirm[open],dialog#sheet[open]')).to_have_count(0)
        page.fill(selector, value)
    def check_header():
        page.wait_for_selector('#cal')
        buttons = loc('.home header .row button')
        assert buttons.evaluate_all("bs=>bs.map(b=>b.getAttribute('aria-label'))") == ['Календарь', 'Claude', 'ChatGPT']
        for key in ['claude', 'chatgpt']:
            logo = loc(f'[data-ai={key}] img')
            expect(logo).to_be_visible()
            logo.evaluate('el=>el.decode()')
            click(f'[data-ai={key}]')
            expect(loc('#aiSpace[open] [name=promo]')).to_be_visible()
            click('[data-action=back]')
    check_header()
    assert page.evaluate('async()=> (await navigator.serviceWorker.ready).scope') == url
    page.reload()
    check_header()
    assert page.evaluate('!!navigator.serviceWorker.controller')
    assert loc('#nav .nav-lens').is_visible()
    for i, title in enumerate(['Тренировки', 'Прогресс', 'Дневник', 'Профиль'], 1):
        click(f'[data-tab="{i}"]')
        expect(loc('#content h1')).to_have_text(title)
    click('[data-tab="0"]')
    click('#cal')
    click('.sheetClose')
    print('OK 5 tabs, dock and calendar')
    # Seed a non-empty local history, a measurement and both photo sizes.
    page.evaluate("""async()=>{
      const {state,saveMedia,id,today}=await import('./core.js')
      const row=structuredClone(state.programs[0].days[0])
      row.exercises[0].sets[0].done=true
      row.exercises[0].sets[0].weight=20
      state.history.push({...row,id:id(),date:today(),started:Date.now(),duration:45,notes:'PRIVATE_NOTE'})
      state.measurements.push({id:id(),date:today(),values:{mass:77},note:'PRIVATE_NOTE'})
      const key=id()
      state.photos.push({id:key,thumb:key+'-small',angle:'Спереди',date:today(),note:'PRIVATE_NOTE'})
      const blob=await new Promise(r=>document.createElement('canvas').toBlob(r,'image/jpeg'))
      await saveMedia({put:[[key,blob],[key+'-small',blob]]})
    }""")
    original = page.evaluate("async()=>JSON.stringify((await import('./core.js')).state)")
    click('[data-ai=claude]')
    check_size(page)
    fill('[name=promo]', 'invalid')
    click('.aiGate form button')
    expect(loc('.aiStatus')).to_contain_text('Проверьте промокод')
    fill('[name=promo]', 'test-only')
    click('.aiGate form button')
    click('[data-action=model]')
    expect(loc('[data-do=model]:enabled')).to_have_count(1)
    click('[data-id=claude-sonnet-5]')
    click('[data-action=effort]')
    expect(loc('[data-do=effort]')).to_have_count(2)
    click('[data-value=high]')
    fill('.aiComposer textarea', 'Мой план')
    click('[data-action=send]')
    page.wait_for_selector('.aiReply table')
    check_size(page)
    post = sent[-1]
    assert post['model'] == 'claude-sonnet-5' and post['reasoning_effort'] == 'high'
    assert post['stream'] and post['max_tokens'] == 2048 and 'Сила и объём' not in str(post)
    assert not loc('.aiText script,.aiText img,.aiText a:not([href^="https://"]),.aiText iframe').count()
    for selector in ['math', 'table', 'blockquote', 'li', '.hljs-keyword', 'h1']:
        assert loc('.aiText '+selector).count(), selector
    if os.getenv('CAPTURE'):
        page.screenshot(path=os.environ['CAPTURE'])
    expect(loc('[data-apply]')).to_have_count(0)
    click('.aiHeader [data-action=settings]')
    click('[name=changes]')
    click('[data-do=save]')
    click('#confirm [value=ok]')
    fill('.aiComposer textarea','Создай новую программу')
    click('[data-action=send]')
    click('[data-preview]')
    expect(loc('.aiPlanDetails')).to_contain_text('Планка')
    click('[data-apply]')
    click('#confirm [value=cancel]')
    assert original == page.evaluate("async()=>JSON.stringify((await import('./core.js')).state)")
    click('[data-apply]')
    click('#confirm [value=ok]')
    page.wait_for_selector('[data-undo]')
    assert original == page.evaluate("""async()=>{
      const v=structuredClone((await import('./core.js')).state)
      if(v.programs.pop().name!=='Новая')throw Error()
      return JSON.stringify(v)
    }""")
    print('OK activation, dynamic model and effort, SSE, XSS, LaTeX, code, preview and confirm')
    click('.aiHeader [data-action=settings]')
    expect(loc('.aiPanel')).to_contain_text('Осталось запросов сегодня — 10')
    expect(loc('.aiPanel')).to_contain_text('Конфиденциальность')
    expect(loc('.aiPanel')).to_contain_text('triklz27.ru')
    click('[name=training]')
    click('[name=measurements]')
    click('[name=enabled]')
    fill('[name=goals]', 'Тест цели')
    click('[data-do=save]')
    click('#confirm [value=ok]')
    mode = 429
    fill('.aiComposer textarea', 'Сравни мою программу и замеры')
    click('[data-action=send]')
    expect(loc('.aiFailure')).to_contain_text('Лимит')
    assert 'Сила и объём' in str(sent[-1]) and 'Тест цели' in str(sent[-1])
    assert 'PRIVATE_NOTE' not in str(sent[-1]) and 'mass' in str(sent[-1])
    mode = 503
    click('[data-action=retry]')
    expect(loc('.aiFailure')).to_contain_text('временно')
    mode = 'ok'
    click('[data-action=retry]')
    expect(loc('.aiReply table')).to_have_count(2)
    expect(loc('.aiUser')).to_have_count(3)
    fill('.aiComposer textarea', 'черновик')
    click('[data-action=history]')
    fill('[aria-label=Поиск]', 'сравни')
    click('[data-do=more]')
    fill('.aiPanel input', 'Моя история')
    click('[data-do=rename]')
    click('[data-do=more]')
    click('[data-do=pin]')
    click('[data-do=more]')
    click('[data-do=archive]')
    click('[data-do=archive]')
    expect(loc('[data-do=open]')).to_contain_text('Моя история')
    click('[data-do=more]')
    click('[data-do=archive]')
    click('[data-do=main]')
    with page.expect_download() as downloaded:
        click('[data-do=export]')
    raw = downloaded.value.path().read_text()
    assert all(s not in raw for s in ['test-session', 'test-only', 'Тест цели', 'Сила и объём'])
    loc('.aiPanel [type=file]').set_input_files(downloaded.value.path())
    click('#confirm [value=ok]')
    expect(loc('[data-do=open]')).to_have_count(2)
    loc('[data-do=more]').last.click()
    click('[data-do=delete]')
    click('#confirm [value=ok]')
    expect(loc('[data-do=open]')).to_have_count(1)
    click('.sheetClose')
    click('[data-action=back]')
    click('[data-ai=chatgpt]')
    expect(loc('.aiComposer textarea')).to_have_value('')
    click('[data-action=model]')
    click('[data-id=gpt-6-luna]')
    assert not loc('[data-action=effort]').is_visible()
    print('OK consent, history, archive, pin, transfer, retry and assistant isolation')
    page.evaluate("""() => {
      const original=window.fetch
      window.fetch=(url,options)=>{
        if(!url.endsWith('chat/completions'))return original(url,options)
        window.fetch=original
        const stream=new ReadableStream({start(controller){
          controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Часть"}}]}\\n\\n'))
          options.signal.addEventListener('abort',()=>controller.error(new DOMException('abort','AbortError')))
        }})
        return Promise.resolve(new Response(stream,{headers:{'Content-Type':'text/event-stream'}}))
      }
    }""")
    fill('.aiComposer textarea', 'Стоп')
    click('[data-action=send]')
    expect(loc('.aiReply .aiText')).to_have_text('Часть')
    click('[data-action=stop]')
    expect(loc('.aiFailure')).to_contain_text('остановлена')
    fill('.aiComposer textarea', 'Вопрос')
    click('[data-action=send]')
    page.wait_for_selector('.aiReply table')
    assert 'reasoning_effort' not in sent[-1] and 'Тест цели' not in str(sent[-1])
    assert len(sent[-1]['messages']) == 2
    loc('[data-action=again]').last.click()
    click('#confirm [value=ok]')
    page.wait_for_selector('.aiReply table')
    expect(loc('.aiUser').last).to_contain_text('Вопрос')
    loc('[data-action=edit]').last.click()
    click('#confirm [value=ok]')
    expect(loc('.aiComposer textarea')).to_have_value('Вопрос')
    fill('.aiComposer textarea', 'Правка')
    count = len(sent)
    models[1]['id'] = 'unlisted'
    click('[data-action=send]')
    expect(loc('.aiFailure')).to_contain_text('недоступна')
    assert len(sent) == count
    models[1]['id'] = 'gpt-6-luna'
    click('[data-action=back]')
    page.context.set_offline(True)
    page.reload()
    click('[data-ai=claude]')
    expect(loc('.aiComposer textarea')).to_have_value('черновик')
    expect(loc('.aiConnection')).to_contain_text('Нет интернета')
    page.wait_for_selector('.aiReply table')
    assert loc('[data-action=send]').is_disabled()
    fill('.aiComposer textarea', 'без сети')
    click('[data-action=back]')
    click('[data-tab="1"]')
    expect(loc('#content h1')).to_have_text('Тренировки')
    click('[data-tab="0"]')
    click('[data-tab="3"]')
    loc('.dj-tabs button').last.click()
    expect(loc('.dj-tile img')).to_have_attribute('src', re.compile('^blob:'))
    loc('.dj-tile img').evaluate('img=>img.decode()')
    assert original == page.evaluate("""async()=>{
      const {state,media}=await import('./core.js')
      const v=structuredClone(state)
      if(!await media(v.photos[0].id)||v.programs.pop().name!=='Новая')throw Error()
      return JSON.stringify(v)
    }""")
    click('[data-tab="0"]')
    page.context.set_offline(False)
    page.reload()
    click('[data-ai=claude]')
    expect(loc('.aiComposer textarea')).to_have_value('без сети')
    expect(loc('[data-action=effort]')).to_contain_text('Высокий')
    # Simulate another tab revoking consent between opening a chat and sending.
    page.evaluate("""async()=> (await import('./ai/store.js')).savePrefs('claude',{enabled:false,training:false})""")
    before = len(sent)
    click('[data-action=send]')
    expect(loc('#notice')).to_contain_text('Настройки передачи данных изменились')
    expect(loc('.aiPrivacy')).to_have_count(0)
    assert before == len(sent)
    click('[data-action=send]')
    expect(loc('.aiReply table')).to_have_count(3)
    assert 'Сила и объём' not in str(sent[-1]) and 'Тест цели' not in str(sent[-1])
    click('[data-action=back]')
    assert not page.evaluate("""async()=> (await Promise.all((await caches.keys()).map(async k=>
        (await (await caches.open(k)).keys()).some(r=>r.url.includes('workers.dev')||r.headers.has('authorization'))))).some(Boolean)""")
    print('OK cancel, offline PWA restart, drafts, model preference, cache isolation')
    status['expires_at'] = 1
    click('[data-ai=chatgpt]')
    expect(loc('.aiStatus')).to_contain_text('истекла')
    click('[data-action=back]')
    status['expires_at'] = None
    click('[data-ai=chatgpt]')
    fill('.aiComposer textarea', 'Вопрос')
    count = len(sent)
    mode = 'revoked'
    click('[data-action=send]')
    expect(loc('.aiFailure')).to_contain_text('недействительна')
    assert len(sent) == count
    click('[data-action=back]')
    mode = 'ok'
    click('[data-ai=claude]')
    fill('[name=promo]', 'test-only')
    click('.aiGate form button')
    page.wait_for_selector('.aiComposer')
    click('.aiHeader [data-action=settings]')
    click('[data-do=logout]')
    click('#confirm [value=ok]')
    expect(loc('.aiStatus')).to_contain_text('завершена')
    assert page.evaluate("async()=>!(await (await import('./ai/store.js')).token())")
    assert not failures, failures
    print('OK expiry, revocation, logout; no page errors')


def check_startup(browser):
    page = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True)
    page.set_default_timeout(6000)
    page.on('pageerror', lambda e: failures.append(str(e)))
    page.route(worker+'**', mock)
    page.goto(url)
    page.wait_for_selector('#cal')
    # Upgrade a v1 database containing a session, archive, message and draft.
    page.evaluate("""() => new Promise((ok,no)=>{
      const req=indexedDB.open('kgrv-ai',1)
      req.onupgradeneeded=()=>{
        const db=req.result
        const prefs=db.createObjectStore('prefs')
        prefs.put('test-session','session')
        const chats=db.createObjectStore('chats',{keyPath:'id'})
        chats.createIndex('assistant','key')
        const messages=db.createObjectStore('messages')
        for(const [key,model] of [['claude','claude-sonnet-5'],['chatgpt','gpt-6-luna']]){
          for(let i=0;i<1000;i++){
            const id=key+i
            chats.add({id,key,model,effort:'',updated:i,created:1,rev:1,count:1,
                       draft:'Черновик '+i,title:'Диалог',archived:i===999})
          }
          messages.add({role:'user',time:1,content:'Сохранено'},[key+'998',0])
        }
      }
      req.onsuccess=()=>{req.result.close();ok()}
      req.onerror=()=>no(req.error)
    })""")
    # Hold both network reads open. No generation while access is pending.
    page.evaluate("""()=>{
      const original=window.fetch
      window.calls=[]
      window.fetch=async (url,options)=>{
        const path=String(url).split('/').pop()
        if(['status','models'].includes(path)){
          calls.push(path)
          await window.hold
        }
        return original(url,options)
      }
    }""")
    for key in ['claude', 'chatgpt']:
        ms = page.evaluate("""key=>{
          window.calls=[]
          window.hold=new Promise(ok=>window.release=ok)
          const t=performance.now()
          document.querySelector('[data-ai='+key+']').click()
          if(!document.querySelector('#aiSpace[open] .aiComposer'))throw Error('late shell')
          return performance.now()-t
        }""", key)
        expect(page.locator('.aiComposer textarea')).to_have_value('Черновик 998')
        expect(page.locator('.aiText')).to_have_text('Сохранено')
        expect(page.locator('[data-action=send]')).to_be_disabled()
        expect(page.locator('.aiFooter')).not_to_contain_text('triklz27.ru')
        expect(page.locator('.aiName')).not_to_contain_text('Тест')
        assert page.evaluate("document.querySelector('.aiFooter').lastElementChild.matches('.aiComposer')")
        assert sorted(page.evaluate("window.calls")) == ['models','status']
        page.evaluate("window.release()")
        expect(page.locator('[data-action=send]')).to_be_enabled()
        print(f'OK {key} synchronous open handler {ms:.1f} ms, v1 data preserved, parallel checks')
        page.click('[data-action=back]')
    assert not failures, failures
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        check_startup(browser)
        mobile = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True, reduced_motion='reduce')
        try:
            exercise(mobile)
        except Exception:
            print(failures, mobile.locator('body').inner_text()[-800:])
            raise
        for width, height in [(320, 568), (360, 800), (430, 932), (844, 390), (1366, 850)]:
            mobile.set_viewport_size(dict(width=width, height=height))
            check_size(mobile)
            mobile.click('[data-action=local]')
            check_size(mobile)
            mobile.click('[data-action=back]')
            check_size(mobile)
            mobile.click('[data-ai=chatgpt]')
        print('OK viewport checks')
        desktop = browser.new_page(viewport=dict(width=1280,height=800))
        desktop.set_default_timeout(5000)
        desktop.route(worker+'**', mock)
        desktop.goto(url)
        desktop.click('[data-ai=chatgpt]')
        desktop.click('[data-action=local]')
        expect(desktop.locator('.aiComposer textarea')).to_be_enabled()
        # Switch in the same event loop turn as an edit. The old editor must
        # stop accepting keystrokes while IndexedDB commits the draft.
        assert desktop.evaluate('''()=>{
            const old=document.querySelector('.aiComposer textarea')
            old.value='Офлайн'
            old.dispatchEvent(new Event('input'))
            document.querySelector('[data-action=new]').click()
            return !old.isConnected || old.disabled
        }''')
        expect(desktop.locator('.aiComposer textarea')).to_have_value('')
        desktop.click('[data-action=history]')
        desktop.click('[data-do=open]')
        expect(desktop.locator('.aiComposer textarea')).to_have_value('Офлайн')
        desktop.keyboard.press('Escape')
        expect(desktop.locator('#aiSpace')).to_have_count(0)
        print('OK desktop, new chat, draft and keyboard exit')
        browser.close()
    server.shutdown()
