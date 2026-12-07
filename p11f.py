p = r'D:\123\xqban-v2\server\test\run.mjs'
t = open(p, encoding='utf-8').read()
if 'round11-supervisor' not in t:
    t = t.replace("const r11 = await runSuite('round11.test.mjs');",
                  "const r11 = await runSuite('round11.test.mjs');\nconst sup11 = await runSuite('round11-supervisor.test.mjs');")
    t = t.replace("&& r11 === 0;", "&& r11 === 0 && sup11 === 0;")
open(p, 'w', encoding='utf-8').write(t)
print('ok')
