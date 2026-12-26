"""Isolated browser profile, real IndexedDB, Service Worker and Web Audio. No external API."""
import browser as app
import io
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright, expect


def wav(seconds):
    out = io.BytesIO()
    with wave.open(out, 'wb') as f:
        f.setparams((1, 2, 8000, 0, 'NONE', ''))
        f.writeframes(bytes(16000 * seconds))
    return dict(name='test.wav', mimeType='audio/wav', buffer=out.getvalue())


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=app.shutil.which('chromium'))
    c = browser.new_context(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True, reduced_motion='reduce')
    p = c.new_page()
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: errors.append(r.url) if r.url.startswith('https://') else None)
    p.add_init_script("""window.played=[];window.buzz=[]
        const start=AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start=function(...args){
            played.push(this.buffer.duration);return start.apply(this,args)
        }
        Object.defineProperty(navigator,'vibrate',{value:p=>{buzz.push(p);return true}})""")
    click, js = p.click, p.evaluate
    p.goto(app.url)
    p.wait_for_selector('#cal')
    js('navigator.serviceWorker.ready')
    p.reload()
    p.wait_for_selector('#cal')
    assert not js("performance.getEntriesByType('resource').some(e=>e.name.includes('studio.'))")
    # Navigation filters the entire page once. Only the lens transform moves.
    p.wait_for_function("""()=>getComputedStyle(document.querySelector('.nav-lens'))
      .backdropFilter.includes('forge-nav-lens')""")
    rail = p.locator('.nav-rail')
    box = rail.bounding_box()
    x, y = box['x'] + box['width']/10, box['y'] + box['height']/2
    js("""()=>{
      const shell=document.querySelector('.nav-shell'),lens=document.querySelector('.nav-lens')
      const map=document.querySelector('#forge-nav-lens feImage')
      const original=map.getAttribute('href')
      const start=lens.getBoundingClientRect().left
      window.checkOptics=()=>{
        if(getComputedStyle(shell).clipPath!=='none' ||
           !getComputedStyle(shell,'::before').backdropFilter.includes('blur(') ||
           !getComputedStyle(lens).backdropFilter.includes('forge-nav-lens') ||
           map.getAttribute('href')!==original) throw Error('Navigation optics changed')
        return lens.getBoundingClientRect().left-start
      }
    }""")
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + box['width']*.08, y, steps=24)
    p.wait_for_function("checkOptics()>12")
    assert rail.bounding_box() == box
    p.mouse.up()
    p.wait_for_function("Math.abs(checkOptics())<.2")
    print('Tokens checked', js("""async()=>{
      const {fields,applyTheme,presets}=await import('./themes.js')
      const html=document.documentElement,nav=document.querySelector('#nav .nav-lens')
      const css=getComputedStyle(html)
      for(const [k,[,v]] of Object.entries(fields)){
        const n=typeof v==='number'?38:'#ff1234'
        applyTheme({colors:{[k]:n},sections:{}})
        if(css.getPropertyValue('--p-'+k).trim()!==(n===38?'0.38':n))throw Error(k)
        checkOptics()
        if(k==='lens'){
          const style=getComputedStyle(nav)
          if(style.getPropertyValue('--ui-lens').trim()!==n||style.backgroundColor!=='rgba(0, 0, 0, 0)')
            throw Error('Opaque lens or missing tint')
        }
      }
      applyTheme({colors:{text:'#000000'},sections:{}})
      if(!html.hasAttribute('data-rescue'))throw Error('contrast')
      for(const t of Object.values(presets))applyTheme(t)
      applyTheme(presets.Original)
      if(html.hasAttribute('data-paint')||nav!==document.querySelector('#nav .nav-lens'))throw Error('reset')
      return Object.keys(fields).length
    }"""))
    click('[data-tab="4"]')
    click('#colors')
    click('[data-token=text]')
    p.fill('.paletteTools input','#000000')
    expect(p.locator('.contrast')).to_be_visible()
    click('[data-clear]')
    click('[data-index="9"]')
    click('[data-mode="2"]')
    p.select_option('[data-zone-select]', 'claude')
    p.fill('#studio input[type=search]', 'основной акцент')
    click('[data-token=accent]')
    p.fill('.paletteTools input','rgba(10,20,30,0.5)')
    click('[data-star]')
    click('[data-done]')
    click('[data-create]')
    p.fill('.naming input','Моя тема')
    click('.naming button')
    with p.expect_download() as dl:
        click('[data-export]')
    exported = dl.value.path().read_bytes()
    assert b'#0a141e80' in exported
    click('[data-copy-theme]')
    click('[data-rename]')
    p.fill('.naming input','Новая')
    click('.naming button')
    expect(p.locator('[data-current]')).to_have_text('Новая')
    click('[data-trash]')
    click('#confirm [value=ok]')
    expect(p.locator('[data-current]')).to_have_text('Original')
    upload = '#studio input[type=file]'
    def theme(data):
        p.set_input_files(upload, dict(name='theme.json',mimeType='application/json',buffer=data))
    theme(exported.replace(b'#0a141e80',b'url(evil)'))
    expect(p.locator('.advice')).to_contain_text('отклонена')
    theme(exported)
    expect(p.locator('[data-current]')).to_have_text('Моя тема 1')
    close = '#studio header button:first-child'
    click(close)
    click('[data-tab="0"]')
    for name in ['claude','chatgpt']:
        click('[data-ai='+name+']')
        p.wait_for_selector('#aiSpace')
        assert js("document.documentElement.style.getPropertyValue('--p-accent')")==('#0a141e80' if name=='claude' else '#ad3800')
        click('[data-action=back]')
    print('OK live colour, contrast, palettes, favourites, copy, rename, delete, import, export, isolated assistants')
    click('[data-tab="4"]')
    click('#sounds')
    click('summary:has-text("Коллекция")')
    for i, button in enumerate(p.locator('[data-tone]').all()):
        button.click()
        p.wait_for_function('n=>played.length===n',arg=i+1)
    assert js('played.length')==13
    click('[data-enable=sound]')
    click('[data-tone=Zen]')
    assert js('played.length')==13
    click('[data-enable=sound]')
    def slide(k,n):
        p.locator('[data-volume='+k+']').evaluate("""(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}""",n)
    slide('master',55)
    slide('timers',60)
    click('summary:has-text("Мои звуки")')
    p.set_input_files(upload,wav(11))
    expect(p.locator('.advice')).to_contain_text('до 10 секунд')
    p.set_input_files(upload,wav(1))
    sound=p.locator('.localTone')
    expect(sound).to_be_visible()
    key=sound.get_attribute('data-file')
    p.fill('.localTone input[aria-label]','Личный')
    p.locator('.localTone input[aria-label]').blur()
    slide(key,70)
    for k,tone in [('timer',key),('warning','Pulse'),('restStart','Digital'),('restEnd','Echo')]:
        p.select_option('[data-event='+k+'] select:not([data-vib])',tone,force=True)
    slide('timer',50)
    click('[data-event=timer] summary')
    p.select_option('[data-event=timer] [data-vib]','custom')
    p.fill('[data-event=timer] .pattern input','30, 20, 50')
    click('[data-play=timer]')
    p.wait_for_function('n=>played.length===n',arg=14)
    assert js('buzz.at(-1)')==[30,20,50]
    click(close)
    for button in ['#backup','#lite']:
        with p.expect_download() as backup:
            click(button)
        values=js("""async text=>{
          const {data,put}=await (await import('./backup.js')).inspect(text)
          const {audio:a,look:l}=data.settings
          return [l.selected,l.favorites[0],l.recent[0],a.master,a.timers,a.files[0].volume,a.files[0].name,a.events.timer.volume,put[0][1].type]
        }""",backup.value.path().read_text())
        assert values==['Моя тема 1','#0a141e80','#0a141e80',55,60,70,'Личный',50,'audio/wav'],values
    print('OK 13 previews, mute, master, group, file, event volume, custom vibration mock, WAV and both backup formats')
    js("async()=>await (await import('./core.js')).save(true)")
    c.set_offline(True)
    p.reload()
    p.wait_for_selector('#cal')
    assert js('document.documentElement.hasAttribute("data-light")')
    click('[data-tab="4"]')
    js("""async()=>{
      const {startRest,tick}=await import('./tools.js'),{state}=await import('./core.js')
      window.startRest=startRest
      window.expire=()=>{state.rest.end=Date.now()-1;tick()}
      startRest(8)
      state.rest.end=Date.now()+4200;tick();tick()
    }""")
    p.wait_for_function('n=>played.length===n',arg=2)
    js('expire()')
    p.wait_for_function('n=>played.length===n',arg=3)
    js("startRest(1,'timer')")
    p.wait_for_function('n=>played.length===n',arg=4)
    assert abs(js('played.at(-1)')-1)<.01
    print('OK offline restart, custom timer, automatic rest warning once and end signal')
    p.set_viewport_size(dict(width=320,height=660))
    click('#sounds')
    click('summary:has-text("Мои звуки")')
    click('.localTone .delete')
    click('#confirm [value=ok]')
    expect(sound).to_have_count(0)
    assert js("async k=>!(await (await import('./core.js')).media(k))",key)
    click('[data-reset]')
    click(close)
    click('#colors')
    click('[data-reset]')
    assert not js('document.documentElement.hasAttribute("data-paint")')
    assert js("document.querySelector('#studio').scrollWidth<=320")
    click(close)
    assert not errors,errors
    print('OK offline delete, reset, narrow viewport and no external transfers')
    browser.close()
app.server.shutdown()
