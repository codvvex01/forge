"""Local-only fixtures. Playwright, Pillow, reportlab, python-docx, python-pptx, openpyxl."""
import io
import json
import shutil
import base64

from docx import Document
from pptx import Presentation
from openpyxl import Workbook
from PIL import Image
from reportlab.pdfgen.canvas import Canvas
from playwright.sync_api import sync_playwright, expect
import browser as app


def file(name, data, mime=''):
    return dict(name=name, buffer=data, mimeType=mime)


def fixtures():
    for fmt in ['png', 'jpeg', 'webp']:
        buf = io.BytesIO()
        Image.new('RGB', (2500, 123), 'orange').save(buf, fmt)
        yield file('photo.' + fmt, buf.getvalue(), 'image/' + fmt)
    buf = io.BytesIO()
    doc = Document()
    doc.add_heading('Пример', 1)
    doc.add_paragraph('Текст Word')
    doc.add_table(rows=1, cols=1).cell(0, 0).text = 'Таблица'
    doc.save(buf)
    yield file('notes.docx', buf.getvalue())
    buf = io.BytesIO()
    wb = Workbook()
    wb.active.append(['Таблица', 5, '=B1+1'])
    wb.save(buf)
    yield file('table.xlsx', buf.getvalue())
    buf = io.BytesIO()
    ppt = Presentation()
    ppt.slides.add_slide(ppt.slide_layouts[0]).shapes.title.text = 'Заголовок'
    ppt.save(buf)
    yield file('slides.pptx', buf.getvalue())
    buf = io.BytesIO()
    pdf = Canvas(buf)
    for n in range(2):
        pdf.drawString(50, 750, 'Page text '+str(n))
        pdf.showPage()
    pdf.save()
    yield file('book.pdf', buf.getvalue(), 'application/pdf')


def run(p):
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: print('console', m.text[:120]) if m.type == 'error' else None)
    def mock(route):
        if route.request.url.endswith('completions') and route.request.method == 'POST':
            data = route.request.post_data_json
            if isinstance(data['messages'][-1]['content'], list):
                app.sent.append(data)
                return route.fulfill(json={'choices': [{'message': {'content': 'Тест'}}]},
                                     headers={'Access-Control-Allow-Origin': app.origin})
        return app.mock(route)
    p.route(app.worker+'**', mock)
    p.goto(app.url)
    p.wait_for_selector('#cal')
    p.evaluate('async()=>await navigator.serviceWorker.ready.then(()=>true)')
    p.reload()
    p.evaluate("""async()=>{
      const db=await import('./ai/store.js')
      await db.setToken('test-session')
      await db.savePrefs('claude',{model:'claude-sonnet-5',enabled:true,memory:{facts:'сохранить'}})
      await db.savePrefs('chatgpt',{model:'gpt-6-luna'})
      const c=db.newChat('chatgpt',{model:'gpt-6-luna'})
      c.title='Другая история'
      await db.saveChat(c)
    }""")
    click, loc = p.click, p.locator
    click('[data-ai=claude]')
    expect(loc('.aiComposer textarea')).to_be_enabled()
    assert not p.evaluate("performance.getEntriesByType('resource').some(e=>/pdf|office/.test(e.name))")
    def attach(batch, photo=False):
        click('[data-action=attach]')
        choices = loc('.aiFileMenu button')
        with p.expect_file_chooser() as picker:
            choices.nth(1 if photo else 2).click()
        picker.value.set_files(batch)
    def wait(n):
        p.wait_for_function("""n=>document.querySelectorAll('.aiDraftFiles .aiChip').length===n||
            !!document.querySelector('#notice.visible')""", arg=n)
        if loc('.aiDraftFiles .aiChip').count() != n:
            raise AssertionError(loc('#notice').inner_text())
    photos = list(fixtures())
    attach(photos[:3], True)
    wait(3)
    expect(loc('[data-action=send]')).to_be_disabled()
    expect(loc('.aiFileNote')).to_contain_text('не подтвердил')
    loc('.aiInspect').first.click()
    loc('.aiPreview img').evaluate('el=>el.decode()')
    click('.aiPreview button')
    for _ in range(3):
        loc('.aiDrop').first.click()
    wait(0)
    attach(photos[3:])
    wait(4)
    for i, words in enumerate([['Текст Word','Таблица'], ['Таблица','=B1+1'], ['Заголовок'], ['Page text 0','Page text 1']]):
        loc('.aiInspect').nth(i).click()
        for word in words:
            expect(loc('.aiPreview pre')).to_contain_text(word)
        click('.aiPreview button')
    click('[data-action=send]')
    click('#confirm [value=cancel]')
    assert not app.sent
    click('[data-action=send]')
    click('#confirm [value=ok]')
    expect(loc('.aiReply')).to_have_count(1)
    p.wait_for_selector('.aiReply:not(.waiting)')
    assert all(term in app.sent[-1]['messages'][-1]['content'] for term in ['Текст Word','Таблица','Заголовок','Page text 1'])
    print('OK native documents, local image previews, consent and text delivery to mocked Worker')
    samples = dict(txt='один', md='# Заголовок', csv='a,b\n1,2', json='{"x":1}',
                   html='<script>window.injected=true</script>', css='body{}', js='window.injected=true',
                   ts='const x: number = 1', py='print(1)', xml='<data>1</data>')
    items = [file('test.'+k,v.encode()) for k,v in samples.items()]
    for i in range(0,len(items),4):
        chunk=items[i:i+4]
        attach(chunk)
        wait(len(chunk))
        click('[data-action=send]')
        click('#confirm [value=ok]')
        wait(0)
        expect(loc('[data-action=attach]')).to_be_enabled()
        assert 'test.' in app.sent[-1]['messages'][-1]['content']
    assert not p.evaluate('!!window.injected')
    for bad in [file('broken.pdf',b'no'),file('bad.json',b'{'),file('bad.docx',b'PK\x03\x04bad'),file('bad.txt',b'x','image/png')]:
        attach(bad)
        expect(loc('#notice.visible')).to_be_visible()
        assert loc('.aiDraftFiles .aiChip').count()==0
        p.evaluate("document.querySelector('#notice').className=''")
    print('OK ten text formats, MIME, malformed files, no script execution')
    app.models[0]['vision']=True
    click('[data-action=back]')
    click('[data-ai=claude]')
    attach(photos[:2],True)
    wait(2)
    click('[data-action=send]')
    click('#confirm [value=ok]')
    wait(0)
    expect(loc('[data-action=attach]')).to_be_enabled()
    parts=app.sent[-1]['messages'][-1]['content']
    assert len(parts)==3 and parts[0]['type']=='text'
    for part in parts[1:]:
        assert part['image_url']['url'].startswith('data:image/jpeg;base64,')
        raw=base64.b64decode(part['image_url']['url'].split(',')[1])
        im=Image.open(io.BytesIO(raw))
        assert im.width==2048 and len(raw)<=768*1024
    attach([photos[0]],True)
    wait(1)
    p.context.set_offline(True)
    p.reload()
    click('[data-ai=claude]')
    wait(1)
    expect(loc('.aiUser .aiChip')).to_have_count(16)
    loc('.aiUser .aiInspect').last.click()
    loc('.aiPreview img').evaluate('el=>el.decode()')
    click('.aiPreview button')
    loc('.aiUser .aiInspect').first.click()
    expect(loc('.aiPreview pre')).to_contain_text('Текст Word')
    click('.aiPreview button')
    print('OK simulated vision payload, compressed JPEGs, offline previews, drafts')
    for x in range(2):
        click('[data-action=new]')
        p.fill('.aiComposer textarea','Диалог '+str(x))
    click('[data-action=history]')
    expect(loc('[data-do=open]')).to_have_count(3)
    click('[data-do=sort]')
    loc('[data-do=open]').first.hover()
    p.mouse.down()
    p.wait_for_timeout(600)
    p.mouse.up()
    click('[data-do=select]')
    loc('[data-do=open]').nth(1).click()
    expect(loc('[data-do=remove]')).to_contain_text('2')
    click('[data-do=remove]')
    expect(loc('#confirm h2')).to_contain_text('2')
    click('#confirm [value=cancel]')
    expect(loc('[data-do=open]')).to_have_count(3)
    click('[data-do=remove]')
    click('#confirm [value=ok]')
    expect(loc('[data-do=open]')).to_have_count(1)
    click('[data-do=clearHistory]')
    click('#confirm [value=ok]')
    expect(loc('[data-do=open]')).to_have_count(0)
    assert p.evaluate("""async()=>{
      const db=await import('./ai/store.js')
      const count=await new Promise(ok=>{
       const req=indexedDB.open('kgrv-ai')
       req.onsuccess=()=>{const r=req.result.transaction('files').objectStore('files').count();r.onsuccess=()=>ok(r.result)}
      })
      return !count&&(await db.list('chatgpt')).length===1&&(await db.token())==='test-session'&&
        (await db.preferences('claude')).memory.facts==='сохранить'
    }""")
    # Stop an in-progress request without losing the source document, then retry.
    p.context.set_offline(False)
    click('.sheetClose')
    click('[data-action=back]')
    click('[data-ai=chatgpt]')
    expect(loc('.aiComposer textarea')).to_be_enabled()
    attach([file('retry.txt',b'retry')])
    wait(1)
    p.evaluate("""()=>{
      const f=window.fetch
      window.fetch=(url,options)=>{
       if(!String(url).endsWith('chat/completions'))return f(url,options)
       window.fetch=f
       window.uploading=true
       return new Promise((ok,no)=>options.signal.addEventListener('abort',()=>no(options.signal.reason)))
      }
    }""")
    click('[data-action=send]')
    click('#confirm [value=ok]')
    p.wait_for_function('()=>window.uploading')
    click('[data-action=stop]')
    expect(loc('.aiFailure')).to_contain_text('остановлена')
    click('[data-action=retry]')
    click('#confirm [value=ok]')
    expect(loc('[data-action=attach]')).to_be_enabled()
    assert 'retry.txt' in app.sent[-1]['messages'][-1]['content']
    expect(loc('.aiUser .aiChip')).to_have_count(1)
    # A model losing vision between selection and the final check cannot receive images.
    click('[data-action=back]')
    click('[data-ai=claude]')
    attach(photos[:1],True)
    wait(1)
    app.models[0]['vision']=False
    n=len(app.sent)
    click('[data-action=send]')
    click('#confirm [value=ok]')
    expect(loc('.aiFailure')).to_contain_text('не подтвердил')
    assert len(app.sent)==n
    # More than one history page, equal timestamps and a pinned item.
    assert p.evaluate("""async()=>{
      const db=await import('./ai/store.js')
      const chats=Array.from({length:86},(_,i)=>({title:'Чат '+i,draft:'',updated:40,
        created:1,messages:[],pinned:i===50,archived:false,effort:'',model:''}))
      await db.importChats('chatgpt',chats)
      for(const asc of [false,true]){
       let after,seen=new Set()
       do{
        const page=await db.historyPage('chatgpt',false,'чат ',asc,()=>true,after)
        if(!after&&!page.rows[0].pinned)return false
        for(const c of page.rows)seen.add(c.id)
        after=page.next
       }while(after)
       if(seen.size!==86)return false
      }
      return true
    }""")
    print('OK upload stop, retry, lost capability blocks images, paginated history in both orders')
    assert not errors,errors
    print('OK long press, bulk and full deletion, blob cleanup, session, memory and independent histories')


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        p=browser.new_page(viewport=dict(width=390,height=844),reduced_motion='reduce')
        run(p)
        browser.close()
    app.server.shutdown()
