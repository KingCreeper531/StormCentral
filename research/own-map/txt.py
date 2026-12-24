import sys,re,html
s=open(sys.argv[1],encoding='utf-8').read()
m=re.search(r'<main.*?</main>',s,re.S); s=m.group(0) if m else s
s=re.sub(r'<(script|style).*?</\1>','',s,flags=re.S); s=re.sub(r'<(h\d|p|li|tr|pre|div)[^>]*>','\n',s); s=re.sub(r'<[^>]+>','',s); s=html.unescape(s); print(re.sub(r'\n\s*\n+','\n',s))
