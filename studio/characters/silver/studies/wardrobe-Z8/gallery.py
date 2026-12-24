"""Offline wardrobe comparison. Pass Z7, Z8, 09B1, seated Z8 folders and output file."""
import base64,sys
from pathlib import Path
base,new,old_seat,seat,out=map(Path,sys.argv[1:])
ui=Path(__file__).with_name('gallery.html').read_text()
pages=[
 ('cut','半身','看翻领、胸前的收束和高腰线，留意上臂的菱纹。'),
 ('detail','织纹','看浅紫四角星暗纹和斜纹。两边使用同一盏主灯。'),
 ('full','全身','衣带上提，肩宽和腿长沿用原版。'),
 ('fit','体型','切到银色试衣层，比较胸腰起伏和大腿轮廓。'),
 ('side','侧面','比较胸背厚度、腰腹和上衣下摆。'),
 ('back','背面','看披风内衬、后腰和发尾。'),
 ('seated','画室','两版都使用 09B1 肤色，比较停笔时的肩部和袖子。')]
tabs=[];pairs=[]
for key,label,note in pages:
    tabs.append(f'<button data-view="{key}" aria-pressed="{str(key=="cut").lower()}">{label}</button>')
    files=[base/f'Z7-{key}.png',new/f'Z8-{key}.png'] if key!='seated' else [old_seat/'turn-0088.png',seat/'key88.png']
    html='<section id="'+key+'"'+(' hidden' if key!='cut' else '')+'>'
    for f,title in zip(files,['Z7　原版','Z8　星纹礼服']):
        src=base64.b64encode(f.read_bytes()).decode()
        html+=f'<figure><figcaption>{title}</figcaption><img alt="{title} · {label}" src="data:image/png;base64,{src}"></figure>'
    pairs.append(html+'<p>'+note+'</p></section>')
out.write_text(ui.replace('@tabs@',''.join(tabs)).replace('@pairs@',''.join(pairs)))
