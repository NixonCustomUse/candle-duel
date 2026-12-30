import re
VOID={'img','input','br'}
def kids(h):
    """把一段 HTML 切成最上層的一個個元素"""
    out=[];d=0;st=None
    for m in re.finditer(r'<(/?)([a-zA-Z][\w-]*)\b[^>]*?(/?)>',h):
        if m[1]:
            d-=1
            if d==0:out.append(h[st:m.end()])
        else:
            if d==0:st=m.start()
            if m[2] in VOID or m[3]:
                if d==0:out.append(h[st:m.end()])
            else:d+=1
    return out
def board(p):
    t=open(p,encoding='utf-8').read();css=t[t.index('<style>')+7:t.index('</style>')]
    b=t[t.index('</helmet>')+9:t.index('</x-dc>')].strip()
    root=b[b.index('>')+1:b.rindex('</div>')];return css,kids(root)
