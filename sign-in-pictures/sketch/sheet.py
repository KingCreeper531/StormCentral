import sys,glob
from PIL import Image,ImageDraw,ImageFont
F=lambda n:ImageFont.truetype(glob.glob('/usr/share/fonts/truetype/**/DejaVuSans-Bold.ttf',recursive=True)[0] if glob.glob('/usr/share/fonts/truetype/**/DejaVuSans-Bold.ttf',recursive=True) else glob.glob('/usr/share/fonts/truetype/**/*Bold.ttf',recursive=True)[0],n)
out,h,title,*rest=sys.argv[1:]; h=int(h);G=36
rows=[[]]
for a in rest:
  if a=='/': rows.append([]); continue
  f,l=a.split('=',1); i=Image.open(f).convert('RGB'); rows[-1].append((i.resize((round(i.width*h/i.height),h),Image.LANCZOS),l))
W=max(sum(i.width+G for i,_ in r)+G for r in rows); o=Image.new('RGB',(W,90+len(rows)*(h+76)+G),'#d5d8dd'); d=ImageDraw.Draw(o); d.text((G,26),title,font=F(38),fill='#111'); y=90
for r in rows:
  x=G
  for i,l in r: d.text((x,y+18),l,font=F(22),fill='#333'); o.paste(i,(x,y+56)); x+=i.width+G
  y+=h+76
o.save(out,optimize=True)
