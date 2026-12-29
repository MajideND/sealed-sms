"""Regenerate project-owned PNG icons and iOS startup artwork (Pillow required)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1] / 'site' / 'pwa'
root.mkdir(exist_ok=True)
background = '#f6f5fb'
purple = '#6c4ce4'
font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

def mark(draw, center, size):
    x, y = center; r = size / 2
    draw.rounded_rectangle((x-r, y-r, x+r, y+r), radius=size*.28, fill=purple)
    box=(x-size*.28,y-size*.18,x+size*.28,y+size*.23)
    draw.rounded_rectangle(box,radius=size*.09,outline='white',width=max(2,round(size*.045)))
    draw.line([(x-size*.25,y-size*.13),(x,y+size*.055),(x+size*.25,y-size*.13)],fill='white',width=max(2,round(size*.045)))

for size in [180,192,512]:
    image=Image.new('RGB',(size,size),background)
    mark(ImageDraw.Draw(image),(size/2,size/2),size*.63)
    image.save(root / f'icon-{size}.png', optimize=True)

# CSS dimensions and pixel ratios for common iPhone and iPad display families.
devices=[(320,568,2),(375,667,2),(414,736,3),(375,812,3),(414,896,2),(390,844,3),(393,852,3),(402,874,3),(428,926,3),(430,932,3),(440,956,3),(768,1024,2),(810,1080,2),(820,1180,2),(834,1194,2),(834,1210,2),(1024,1366,2),(1032,1376,2)]
links=[]
for width,height,ratio in devices:
    for orientation in ['portrait','landscape']:
        w,h=(width*ratio,height*ratio) if orientation=='portrait' else (height*ratio,width*ratio)
        image=Image.new('RGB',(w,h),background);draw=ImageDraw.Draw(image)
        size=round(min(w,h)*.18)
        mark(draw,(w/2,h/2-size*.35),size)
        font=ImageFont.truetype(font_path,round(size*.31))
        draw.text((w/2,h/2+size*.48),'sealed.',font=font,fill='#252132',anchor='mt')
        name=f'startup-{w}x{h}.png';image.save(root/name,optimize=True)
        links.append(f'<link rel="apple-touch-startup-image" href="./pwa/{name}" media="(device-width: {width}px) and (device-height: {height}px) and (-webkit-device-pixel-ratio: {ratio}) and (orientation: {orientation})" />')
print('\n'.join(links))
