"""Plays the built game in Chrome, in both languages and several screen sizes. Usage: python tests/browser.py <address>"""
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
            pg.goto(f'{URL}?lang={lang}'); pg.wait_for_selector('#go'); over = [wide()]
            pg.click('#go'); names = []; fits = True
            for i in range(10):
                names.append(pg.inner_text('.round h2') + pg.inner_text('.posters')); over.append(wide())
                box = pg.locator('[data-said="0"]').bounding_box()
                if w == 390: fits &= box['y'] + box['height'] <= h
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
            text = pg.inner_text('body'); check(not re.search(r'NaN|undefined|Infinity', text), f'{lang} {w}: report has no broken numbers'); check(pg.locator('.chart svg').count() == 6, f'{lang} {w}: six charts')
            pg.locator('.bar').first.hover(); check(pg.locator('.tip:not([hidden])').count() == 1, f'{lang} {w}: chart answers to the mouse')
            check(max(over) <= 0, f'{lang} {w}: nothing wider than the screen {max(over)}'); check(not errors, f'{lang} {w}: no errors {errors[:1]}'); c.close()
    # keyboard only
    pg = b.new_context().new_page(); pg.goto(URL + '?lang=en'); pg.focus('#go'); pg.keyboard.press('Enter'); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('Enter'); pg.wait_for_selector('#next')
    pg.keyboard.press('Enter'); check(pg.locator('.board .now').count() == 2 and pg.locator('[data-said]').count() == 2, 'playable with the keyboard alone'); b.close()
sys.exit(f'{len(problems)} problems' if problems else 0)
