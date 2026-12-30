"""Uses the built tool in Chrome like a visitor, in both languages and several screen sizes. Usage: python tests/browser.py <address>"""
import re, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1]
problems = []
def check(ok, what):
    print('ok  ' if ok else 'FAIL', what)
    if not ok: problems.append(what)
with sync_playwright() as p:
    try: b = p.chromium.launch(channel='chrome', args=['--no-sandbox'])
    except Exception: b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    first = {}
    for lang in ('en', 'de'):
        for w, h in ((320, 640), (390, 844), (768, 1024), (1440, 900)):
            c = b.new_context(viewport=dict(width=w, height=h), locale=lang); pg = c.new_page(); errors = []
            pg.on('pageerror', lambda e: errors.append(str(e)))
            wide = lambda: pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            # the tool
            number = lambda: int(pg.inner_text('#n'))
            def settled(): pg.wait_for_function("document.querySelector('#n').textContent !== '–' && !document.querySelector('.waiting')"); pg.wait_for_timeout(60)
            aboard = lambda: (pg.wait_for_timeout(2100), pg.locator('.p.on').count())[1]
            pg.goto(f'{URL}?lang={lang}'); settled(); over = [wide()]; check(aboard() == number(), f'{lang} {w}: travellers on the train = number shown')
            seen = []
            for m in (1, 5, 10, 20, 40): pg.fill('#r-change', str(m)); seen.append(number())
            check(seen == sorted(seen) and seen[0] < seen[-1], f'{lang} {w}: more time helps {seen}'); check(pg.locator('.p.on').count() == seen[-1], f'{lang} {w}: travellers follow the slider')
            pg.click('#place'); pg.fill('#find', 'koln hbf'); pg.wait_for_selector('.results button'); over.append(wide()); pg.keyboard.press('Enter'); settled(); check(pg.inner_text('#place b') == 'Köln Hbf', f'{lang} {w}: finds Köln Hbf without the umlaut')
            pg.click('#onto'); pg.click('[data-n="RE1"]'); pg.fill('#r-change', '4'); low = number(); pg.click('#tips [data-set^=change]'); check(number() > low and number() >= 85, f'{lang} {w}: the suggested time is safe ({low} to {number()})')
            pg.click('[data-way="1"]'); pg.fill('#r-late', '0'); on_time = number(); pg.fill('#r-late', '30'); check(number() < on_time, f'{lang} {w}: being late hurts ({on_time} to {number()})'); over.append(wide())
            pg.fill('#r-late', '6'); pg.fill('#r-change', '9'); here = number()
            link = pg.evaluate("new URLSearchParams({s:JSON.parse(localStorage.last).eva,n:'x',a:JSON.parse(localStorage.last).a,d:'RE1',c:'9',l:'6',h:'20'}).toString()")
            other = c.new_page(); other.goto(f'{URL}?lang={lang}#{link}'); other.wait_for_function("document.querySelector('#n').textContent !== '–'"); check(int(other.inner_text('#n')) == here, f'{lang} {w}: a shared link shows the same number'); other.close()
            pg.click('#save'); pg.click('[data-tab=mine]'); pg.wait_for_selector('.cards li[data-mood]'); usual = int(pg.inner_text('.num')); over.append(wide())
            for _ in range(12): pg.click('[data-late="1"]')
            check(int(pg.inner_text('.num')) < usual, f'{lang} {w}: saved change reacts to today’s delay')
            pg.reload(); pg.wait_for_selector('.cards li[data-mood]'); check(int(pg.inner_text('.num')) == usual, f'{lang} {w}: saved change stays, the delay does not')
            if w == 390:
                pg.evaluate('navigator.serviceWorker.ready'); pg.wait_for_timeout(500); pg.reload(); pg.wait_for_selector('.cards li[data-mood]'); pg.wait_for_timeout(500)
                c.set_offline(True); pg.reload(); pg.wait_for_selector('.cards li[data-mood]', timeout=8000); check(int(pg.inner_text('.num')) == usual, f'{lang}: a saved change works without internet'); c.set_offline(False)
            # the daily ten
            pg.click('[data-tab=play]'); pg.wait_for_selector('#go'); over.append(wide())
            pg.click('#go'); names = []; fits = True
            for i in range(10):
                names.append(pg.inner_text('.round h2') + pg.inner_text('.posters')); over.append(wide())
                box = pg.locator('[data-said="0"]').bounding_box()
                if w == 390: fits &= box['y'] + box['height'] <= h - 60
                before = pg.inner_text('.board .row:first-child b')
                pg.click(f'[data-said="{i % 2}"]'); over.append(wide())
                right = pg.locator('.verdict li').first.get_attribute('class') == 'ok'
                fits &= int(pg.inner_text('.board .row:first-child b')) == int(before) + right
                made = 'made' in pg.locator('.verdict').get_attribute('class')
                fits &= right == (made == (i % 2 == 1))
                if i == 3 and w == 390:                       # leaving in the middle keeps the answers
                    pg.wait_for_timeout(100); pg.reload(); pg.wait_for_selector('[data-said]'); check(pg.locator('.board .row:first-child li.ok, .board .row:first-child li.no').count() == 4, f'{lang}: game goes on after reload'); continue
                pg.click('#next')
            over.append(wide()); rows = pg.locator('.end tbody tr').count()
            check(rows == 10, f'{lang} {w}: result lists ten changes'); check(fits, f'{lang} {w}: answers counted correctly and buttons on screen')
            first.setdefault(lang, names); check(first[lang] == names, f'{lang} {w}: same daily game')
            total = pg.locator('.end td.ok').count(); score = sum(int(x) for x in pg.locator('.score b').all_inner_texts()); check(total == score, f'{lang} {w}: score agrees with the list')
            pg.reload(); check(pg.locator('.end tbody tr').count() == 10, f'{lang} {w}: finished game is remembered')
            pg.click('#more'); check(pg.locator('[data-said]').count() == 2 and pg.inner_text('.round h2') + pg.inner_text('.posters') not in names, f'{lang} {w}: another game has new changes')
            pg.goto(f'{URL}data.html?lang={lang}'); pg.wait_for_selector('.chart svg'); over.append(wide())
            text = pg.inner_text('body'); check(not re.search(r'NaN|undefined|Infinity', text), f'{lang} {w}: report has no broken numbers'); check(pg.locator('.chart svg').count() == 7, f'{lang} {w}: seven charts')
            pg.locator('.bar').first.hover(); check(pg.locator('.tip:not([hidden])').count() == 1, f'{lang} {w}: chart answers to the mouse')
            pg.goto(f'{URL}planner.html?lang={lang}'); pg.wait_for_selector('#list li'); over.append(wide())
            check(pg.locator('#list li').count() == 10, f'{lang} {w}: planner lists ten connections'); worst = pg.inner_text('#list li:first-child')
            pg.select_option('#station', label='Köln Hbf'); check(pg.locator('.where').count() == 0 and pg.inner_text('#list li:first-child') != worst, f'{lang} {w}: planner shows one station')
            saved = lambda: sum(float(x.split('width:')[1].rstrip('%;')) for x in pg.eval_on_selector_all('#list .won', 'e => e.map(x => x.getAttribute("style"))'))
            pg.fill('#extra', '1'); one = saved(); pg.fill('#extra', '5'); check(saved() > one, f'{lang} {w}: more minutes save more connections'); over.append(wide())
            text = pg.inner_text('body'); check(not re.search(r'NaN|undefined|Infinity', text), f'{lang} {w}: planner has no broken numbers')
            with pg.expect_download() as d: pg.click('#csv')
            check(open(d.value.path(), encoding='utf-8-sig').read().count('Köln Hbf') >= 3, f'{lang} {w}: planner table downloads')
            check(max(over) <= 0, f'{lang} {w}: nothing wider than the screen {max(over)}'); check(not errors, f'{lang} {w}: no errors {errors[:1]}'); c.close()
    # keyboard only
    pg = b.new_context().new_page(); pg.goto(URL + '?lang=en#play'); pg.focus('#go'); pg.keyboard.press('Enter'); pg.wait_for_selector('[data-said]'); pg.focus('[data-said]'); pg.keyboard.press('Enter'); pg.wait_for_selector('#next')
    pg.keyboard.press('Enter'); check(pg.locator('.board .now').count() == 2 and pg.locator('[data-said]').count() == 2, 'daily ten works with the keyboard alone')
    pg.goto(URL + '?lang=en#check'); pg.wait_for_function("document.querySelector('#n')?.textContent > ''"); pg.focus('#r-change'); pg.keyboard.press('ArrowRight'); check(pg.input_value('#r-change') == '13', 'sliders work with the arrow keys'); b.close()
sys.exit(f'{len(problems)} problems' if problems else 0)
