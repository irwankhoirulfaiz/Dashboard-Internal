import re,sys
from html.parser import HTMLParser
VOID={'input','img','br','hr','meta','link','col'}
ATTR={'class':'className','for':'htmlFor','tabindex':'tabIndex','maxlength':'maxLength','colspan':'colSpan','rowspan':'rowSpan','autocomplete':'autoComplete','readonly':'readOnly','contenteditable':'contentEditable','viewbox':'viewBox','stroke-width':'strokeWidth','stroke-linecap':'strokeLinecap','stroke-linejoin':'strokeLinejoin','fill-rule':'fillRule','clip-rule':'clipRule','stroke-dasharray':'strokeDasharray','crossorigin':'crossOrigin','srcset':'srcSet','autofocus':'autoFocus','inputmode':'inputMode','accept-charset':'acceptCharset'}
BOOL={'disabled','checked','selected','readonly','hidden','multiple','required','autofocus'}
def camel(s): return re.sub(r'-([a-z])',lambda m:m.group(1).upper(),s)
def style_obj(v):
    items=[]
    for part in [p for p in v.split(';') if p.strip()]:
        if ':' not in part: continue
        k,val=part.split(':',1); k=k.strip(); val=val.strip()
        key=k if k.startswith('--') else camel(k)
        items.append(("'"+key+"'" if k.startswith('--') else key)+': '+"'"+val.replace("'","\\'")+"'")
    return '{{ '+', '.join(items)+' }}'
class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.o=[]; self.stack=[]; self.handlers=[]; self.skip_children=[]
    def handle_starttag(self,tag,attrs):
        if self.skip_children: self.skip_children.append(tag); return
        a=dict(attrs); parts=[]; i18n=a.get('data-i18n'); idv=a.get('id')
        for k,v in attrs:
            if k.startswith('on'): self.handlers.append((idv or tag,k,v)); continue
            if k=='data-i18n' or k=='data-i18n-html': continue
            if k in ('data-i18n-placeholder','data-i18n-title'):
                parts.append(('placeholder' if k.endswith('placeholder') else 'title')+"={t('"+v+"')}"); continue
            if k=='style': parts.append('style='+style_obj(v or '')); continue
            name=ATTR.get(k, k if k.startswith(('data-','aria-')) else camel(k) if k not in ('xmlns',) else k)
            if k in BOOL or v is None: parts.append(name+('' if k in BOOL or v is None else '=...')); continue
            vv=(v or '').replace('"','&quot;').replace('{','{').replace('\n',' ')
            parts.append(f'{name}="{vv}"')
        for nm in ('title','placeholder'):
            if any(p.startswith(nm+'={t(') for p in parts): parts=[p for p in parts if not p.startswith(nm+'="')]
        s='<'+tag+(' '+' '.join(parts) if parts else '')
        if tag in VOID: self.o.append(s+' />'); return
        self.o.append(s+'>'); self.stack.append(tag)
        if i18n: self.o.append("{t('"+i18n+"')}"); self.skip_children=[tag]
    def handle_endtag(self,tag):
        if self.skip_children:
            self.skip_children.pop()
            if self.skip_children: return
            if tag in self.stack: self.stack.pop(); self.o.append('</'+tag+'>')
            return
        if tag in VOID: return
        if self.stack: self.stack.pop()
        self.o.append('</'+tag+'>')
    def handle_data(self,d):
        if self.skip_children: return
        if not d.strip(): self.o.append(' ' if '\n' not in d else '\n'); return
        d=re.sub(r'\s+',' ',d).replace('{','{"{"}').replace('}','{"}"}')
        self.o.append(d)
    def handle_comment(self,d):
        if self.skip_children: return
        self.o.append('{/* '+d.strip().replace('*/','* /')+' */}')
    def handle_entityref(self,n): self.o.append('&'+n+';')
def convert(html):
    p=P(); p.feed(html); out=''.join(p.o); out=re.sub(r'\n\s*\n+','\n',out); return out,p.handlers
if __name__=='__main__':
    path,a,b,outp=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
    lines=open(path,encoding='utf8').read().split('\n')[a-1:b]
    frag='\n'.join(lines)
    jsx,h=convert(frag)
    open(outp,'w',encoding='utf8').write(jsx)
    print(len(jsx),'chars; handlers:',len(h))
    for x in h: print('  ',x[0],x[1],x[2][:60])
