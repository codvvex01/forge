"""Exercise the training bridge through real UI + IndexedDB and a simulated SSE API."""
import json
import os
import shutil
from playwright.sync_api import sync_playwright, expect
import browser as app

prompt = 'Измени мою активную тренировочную программу: сделай по три подхода во всех упражнениях'
fence = chr(96)*3
command = dict(target='active', ops=[dict(op='set', sets=3)])
app.reply = fence+'kgrv\n'+json.dumps(command)+'\n'+fence

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    c = browser.new_context(viewport={'width': 390, 'height': 820}, is_mobile=True, has_touch=True)
    c.route(app.worker+'**', app.mock)
    c.on('page', lambda page: page.on('pageerror', lambda e: app.failures.append(str(e))))
    p = c.new_page()
    p.set_default_timeout(6500)
    click, loc, js = p.click, p.locator, p.evaluate
    p.goto(app.url)
    p.wait_for_selector('#cal')
    js("async()=>await navigator.serviceWorker.ready.then(()=>true)")
    p.reload()
    p.wait_for_selector('#cal')
    families = js("""async()=>Object.fromEntries(Object.entries((await import('./ai/models.js')).models)
        .map(([k,v])=>[k,v.map(x=>x[0])]))""")
    app.models[:] = [dict(id=m, efforts=['high']) for family in families.values() for m in family]
    assert len(app.models) == 17
    js("""async()=>{
      await (await import('./ai/store.js?v=kgrv-2-2-1')).setToken('test-session')
      const {state,id,saveMedia,today}=await import('./core.js')
      const row=structuredClone(state.programs[0].days[0])
      Object.assign(row.exercises[0].sets[0],{done:true,weight:55})
      state.history.push({...row,id:id(),date:today(),started:Date.now(),duration:45,notes:'PRIVATE_NOTE'})
      state.measurements.push({id:id(),date:today(),values:{mass:77},note:'PRIVATE_NOTE'})
      const key=id()
      state.photos.push({id:key,thumb:key+'-small',angle:'Спереди',date:today(),note:'PRIVATE_NOTE'})
      const blob=new Blob(['sentinel'])
      await saveMedia({put:[[key,blob],[key+'-small',blob]]})
    }""")

    def snapshot():
        return js("async()=>(await import('./core.js')).state")

    def send(text=prompt):
        p.fill('.aiComposer textarea', text)
        click('[data-action=send]')
        p.wait_for_selector('[data-apply]')

    def confirm(action):
        click(action)
        click('#confirm [value=ok]')

    original = snapshot()
    plan = original['programs'][0]
    for key, ids in families.items():
        click('[data-ai='+key+']')
        p.wait_for_selector('.aiComposer textarea')
        click('.aiHeader [data-action=settings]')
        for field in ['training', 'changes', 'historyAccess', 'progress', 'measurements']:
            click('[name='+field+']')
        confirm('[data-do=save]')
        for model in ids:
            click('[data-action=new]')
            expect(loc('.aiReply')).to_have_count(0)
            click('[data-action=model]')
            click('[data-id="'+model+'"]')
            expect(loc("dialog#sheet[open]")).to_have_count(0)
            send()
            sent = app.sent[-1]
            context = sent['messages'][0]['content']
            assert sent['model'] == model and plan['name'] in context and plan['id'] not in context
            assert 'PRIVATE_NOTE' not in context and 'measurements' not in context and 'historyTotal' not in context
            assert 'kgrv' in context and '"op":"set"' in context and snapshot() == original
            assert 'По вашему запросу' not in loc('.aiPlan').inner_text()
            app.check_size(p)
            if model != 'gpt-6.3-astra':
                click('[data-cancel]')
                expect(loc('.aiPlan')).to_contain_text('Предложение отменено')
        if key == 'claude':
            click('[data-action=back]')
    assert len(app.sent) == 17
    print('OK 17 simulated model responses, context minimization, preview and cancel')
    if os.getenv('PLAN_CAPTURE'):
        p.screenshot(path=os.environ['PLAN_CAPTURE'])
    click('[data-preview]')
    expect(loc('.aiPlanDetails')).to_contain_text('Было')
    expect(loc('.aiPlanDetails')).to_contain_text('Стало')
    app.check_size(p)
    confirm('[data-apply]')
    p.wait_for_selector('[data-undo]')
    changed = snapshot()
    assert len(changed['programs']) == 1 and changed['programs'][0]['id'] == plan['id']
    exercises = [e for d in changed['programs'][0]['days'] for e in d['exercises']]
    assert all(len([s for s in e['sets'] if not s['warmup']]) == 3 for e in exercises)
    assert {**changed, 'programs': original['programs']} == original
    click('[data-action=back]')
    click('[data-tab="1"]')
    total = sum(len(e['sets']) for e in exercises)
    expect(loc('.tr-totals strong').last).to_have_text(str(total))
    print('OK saved', total, 'sets in place, training tab refreshed, history and measurements intact')
    c.set_offline(True)
    p.reload()
    p.wait_for_selector('#cal')
    assert snapshot() == changed
    click('[data-ai=chatgpt]')
    confirm('[data-undo]')
    expect(loc('.aiPlan')).to_contain_text('восстановлено')
    assert snapshot() == original
    p.reload()
    p.wait_for_selector('#cal')
    assert snapshot() == original
    assert js("async()=>{const {state,media}=await import('./core.js');return (await media(state.photos[0].id)).text()}") == 'sentinel'
    c.set_offline(False)
    click('[data-ai=chatgpt]')
    expect(loc('.aiPlan')).to_contain_text('отменены')
    expect(loc('[data-apply],[data-undo]')).to_have_count(0)
    print('OK offline restart, durable undo, photo blob and replay prevention')
    click('[data-action=new]')
    app.reply = 'Сообщение без команды'
    send()
    expect(loc('.aiPlan')).to_contain_text('По вашему запросу')
    js("async()=>await (await import('./ai/store.js?v=kgrv-2-2-1')).savePrefs('chatgpt',{changes:false})")
    confirm('[data-apply]')
    expect(loc('.aiPlan')).to_contain_text('Доступ отключён')
    assert snapshot() == original
    js("async()=>await (await import('./ai/store.js?v=kgrv-2-2-1')).savePrefs('chatgpt',{changes:true})")
    other = c.new_page()
    other.goto(app.url)
    other.wait_for_selector('#cal')
    other.evaluate("""async()=>{const {state,save}=await import('./core.js')
        state.programs[0].name='Сторонняя правка';await save(true)}""")
    confirm('[data-apply]')
    expect(loc('.aiPlan')).to_contain_text('данные изменились')
    assert snapshot() == original
    p.reload()
    p.wait_for_selector('#cal')
    assert snapshot()['programs'][0]['name'] == 'Сторонняя правка'
    assert not app.failures, app.failures
    print('OK explicit local request, revoked consent and concurrent-tab conflict')
    browser.close()
