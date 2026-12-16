"""Original procedural rehearsal theatre. Keyframed rigs, no photo deformation."""
from functools import lru_cache
from pathlib import Path
from math import sin, cos, pi, ceil
import hashlib
import shutil
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W,H,FPS = 960,540,20
PALETTE = ["#64d8bd","#e99972","#95aaf1","#e2b45c","#cf93ca","#7dc6e8"]
COSTUMES={"桃桃":"#e6b45a","安安":"#ec875a","七七":"#62cbbc","小宇":"#829956",
          "小满":"#48639e","周野":"#638fe8","林溪":"#348b78","顾阳":"#699dd4",
          "沈岚":"#c2906a","严和":"#485772","玉兰":"#ab77ad","老程":"#718aa1"}
INK="#202332"
SKIN="#f3bb92"
MINT="#8ce6cb"


@lru_cache(maxsize=8)
def font(size):
    for name in ["/System/Library/Fonts/Hiragino Sans GB.ttc",
                 "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
                 "C:/Windows/Fonts/msyh.ttc"]:
        if Path(name).exists():
            return ImageFont.truetype(name,size)
    return ImageFont.load_default(size=size)


def theatre(title):
    y,x=np.mgrid[:H,:W]
    glow=np.exp(-((x-500)/390)**2-((y-310)/210)**2)
    img=Image.fromarray(np.stack([16+glow*44,24+glow*65,39+glow*70],-1).astype(np.uint8))
    d=ImageDraw.Draw(img)
    for i in range(28):
        xx=i*37-12
        top=190+int(sin(i*17)*48)+i%3*19
        d.rectangle((xx,top,xx+31,378),fill="#233545")
        for j in range(3):
            for k in range(8):
                if (i*7+j*27+k*13)%9<3:
                    dx,dy=xx+j*9+4,top+8+k*15
                    d.rectangle((dx,dy,dx+4,dy+5),fill="#a58d69" if k%2 else "#487483")
    d.rectangle((0,358,W,H),fill="#182331")
    for i in range(-7,8):
        d.line((480+i*68,358,480+i*130,495),fill="#273543")
    for dy in (372,398,434):
        d.line((0,dy,W,dy),fill="#273543")
    d.rounded_rectangle((34,24,148,57),10,fill="#224740")
    d.text((91,40),"表演排练",font=font(17),fill=MINT,anchor="mm")
    d.text((167,40),title[:25],fill="#dae6e6",font=font(18),anchor="lm")
    return img


def pose(d,cue,x,y,t,progress,volume,side,active):
    # Animate shoulder and elbow angles with fixed limb lengths.
    name=cue["actor"]
    seed=hashlib.sha256(cue["id"].encode()).digest()
    color=cue["costume"]
    motion,_,strength=cue["action"]
    mood,_,intensity=cue["expression"]
    if not active:
        motion,mood="静立","平静"
    m=sin(pi*progress)**.7*strength/100
    f=min(1,progress*6,(1-progress)*6)*intensity/100
    sway=sin(2*pi*progress)
    step=m if motion in ("向前一步","后退") else 0
    x+=side*step*(46 if motion=="向前一步" else -46)
    d.ellipse((x-79,y-7,x+79,y+10),fill="#101923")
    def stroke(p,q,w,fill):
        d.line((p,q),fill=fill,width=w)
        for a,b in (p,q):
            d.ellipse((a-w/2,b-w/2,a+w/2,b+w/2),fill=fill)
    for s in (-1,1):
        foot=(x+s*25+side*step*(12 if s==side else -24),y-7-(9*abs(sway)*step if s==side else 0))
        knee=(x+s*20+side*step*18,y-54)
        stroke((x+s*18,y-101),knee,25,"#333950")
        stroke(knee,foot,20,"#333950")
        stroke(foot,(foot[0]+side*12,foot[1]),12,"#b4c8d5")
    y+=2*sin(t*3+side)-step*4
    x+=side*m*8 if motion=="低头" else 0
    d.rounded_rectangle((x-41,y-189,x+41,y-91),22,fill=color)
    d.polygon([(x-15,y-185),(x+15,y-185),(x,y-159)],fill="#fff2dc")
    for s in (-1,1):
        shoulder=(x+s*35,y-170)
        upper,lower=69+2*sin(t*3),95+3*sin(t*3)
        amount=1-(1-m)**2
        if s==side and motion=="挥手":
            upper-=amount*59
            lower-=amount*(177+17*sin(15*t))
        elif s==side and motion=="指向前方":
            upper-=amount*62
            lower-=amount*110
        elif motion=="摊手":
            upper-=amount*32
            lower-=amount*128
        elif mood=="紧张":
            upper-=f*21
            lower+=f*47
        def extend(start,angle,length):
            rad=pi*angle/180
            return (start[0]+s*length*cos(rad),start[1]+length*sin(rad))
        elbow=extend(shoulder,upper,49)
        hand=extend(elbow,lower,45)
        stroke(shoulder,elbow,23,color)
        stroke(elbow,hand,17,SKIN)
        hx,hy=hand
        d.ellipse((hx-11,hy-13,hx+11,hy+10),fill=SKIN)
        if s==side and motion=="指向前方" and m>.12:
            stroke(hand,(hx+s*23,hy-4),7,SKIN)
        if s==side and motion=="挥手" and m>.2:
            for j in (-1,0,1):
                stroke((hx+j*6,hy-4),(hx+j*9,hy-21+abs(j)*4),5,SKIN)
    hx=x+(m*19*sin(11*progress) if motion=="摇头" else 0)
    hy=y-222 + (m*18*sin(10*progress) if motion=="点头" else 24*m if motion=="低头" else 0)
    if mood=="大笑": hy-=8*f
    if mood=="紧张":hx+=sin(t*35)*f*3
    hair=["#392c36","#222839","#54353a","#262637"][seed[2]%4]
    if name in ("林溪","顾阳","小满","周野","小宇","七七"): hair="#192132"
    if name in ("玉兰","老程"): hair="#b9c3cc"
    bun=name in ("小满","玉兰") or (name not in COSTUMES and seed[1]%2)
    if name in ("林溪","七七"):
        for sign in (-1,1):
            edge=hx+sign*44
            d.rounded_rectangle((edge-13,hy-33,edge+13,hy+(63 if name=="林溪" else 34)),12,fill=hair)
    if name=="桃桃":
        for sign in (-1,1):
            d.ellipse((hx+sign*43-20,hy-72,hx+sign*43+20,hy-32),fill=hair)
    if bun:
        d.ellipse((hx-side*42-23,hy-34,hx-side*42+23,hy+51),fill=hair)
    d.rounded_rectangle((hx-52,hy-63,hx+52,hy+28),35,fill=hair)
    d.ellipse((hx-48,hy-48,hx+48,hy+48),fill=SKIN)
    d.pieslice((hx-51,hy-65,hx+51,hy+18),180,347,fill=hair)
    if name in ("顾阳","安安"):
        for k in range(5):
            dx=hx-34+k*16
            d.ellipse((dx-15,hy-64-k%2*6,dx+16,hy-31),fill=hair)
    if bun: d.ellipse((hx-16,hy-78,hx+27,hy-48),fill=hair)
    eye_y=hy+2+(m*11 if motion=="低头" else 0)
    for s in (-1,1):
        ex=hx+s*19+side*4
        lift={"难过":-6,"生气":8,"紧张":-4,"怀疑":s*8}.get(mood,0)*f
        brow=eye_y-13-(12*f if mood=="惊讶" else 0)
        stroke((ex-8*s,brow+lift),(ex+8*s,brow-lift),4,INK)
        height=6+(7*f if mood=="惊讶" else 0)
        if (t+side*.8)%3.6<.12 or (mood=="大笑" and f>.2):
            d.arc((ex-7,eye_y-4,ex+7,eye_y+8),195,345,fill=INK,width=3)
        else:
            d.ellipse((ex-4,eye_y-height,ex+4,eye_y+height),fill=INK)
            d.ellipse((ex-2,eye_y-height+1,ex,eye_y-height+3),fill="white")
        if mood in ("微笑","大笑") and f>.18:
            d.ellipse((ex-8,eye_y+9,ex+7,eye_y+14),fill="#df8777")
    if name=="小宇":
        for sign in (-1,1):
            ex=hx+sign*19+side*4
            d.ellipse((ex-15,eye_y-14,ex+15,eye_y+14),outline=INK,width=2)
        d.line((hx-5+side*4,eye_y,hx+5+side*4,eye_y),fill=INK,width=2)
    if name in ("老程","严和"):
        d.arc((hx-40,hy-33,hx+40,hy+45),28,152,fill=hair,width=7)
    mx,my=hx+side*4,eye_y+20
    bend=f*{"微笑":8,"大笑":12,"难过":-8,"生气":-4,"怀疑":-3}.get(mood,0)
    width=12-(6*f if mood=="惊讶" else 0)
    opening=1+volume*11+f*(9 if mood in ("惊讶","大笑") else 0)
    points=[(mx+width*u,my-bend*u*u) for u in np.linspace(-1,1,15)]
    lower=[(a,b+(1-((a-mx)/width)**2)*opening) for a,b in reversed(points)]
    d.polygon(points+lower,fill="#672e36")
    d.line(points,fill="#672e36",width=2)
    if active:
        d.rounded_rectangle((x-32,y+41,x+32,y+43),1,fill=color)
    d.text((x,y+18),name[:12],font=font(17),anchor="mt",fill=MINT if active else "#9aafbc")


def encode(movie,wav,takes,title,sr):
    background=theatre(title)
    size=sr//FPS
    end=np.cumsum([len(t["sound"])+t["rest"] for t in takes])
    ids=list(dict.fromkeys(t["id"] for t in takes))
    wardrobe={}
    takes=[dict(t) for t in takes]
    for t in takes:
        key=t["id"]
        if t["actor"] in COSTUMES:
            wardrobe[key]=COSTUMES[t["actor"]]
        if key not in wardrobe:
            seed=hashlib.sha256(key.encode()).digest()
            used=list(wardrobe.values())[-(len(PALETTE)-1):]
            wardrobe[key]=next(PALETTE[(seed[0]+i)%len(PALETTE)] for i in range(len(PALETTE))
                               if PALETTE[(seed[0]+i)%len(PALETTE)] not in used)
        t["costume"]=wardrobe[key]
    cmd=[shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","pipe:0","-i",str(wav),"-c:v","libx264","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-c:a","aac","-movflags","+faststart",str(movie)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        for frame in range(ceil(int(end[-1])/size)):
            sample=frame*size
            i=int(np.searchsorted(end,sample,side="right"))
            cue=takes[i]
            local=int(sample-(end[i-1] if i else 0))
            p=min(1,local/max(1,len(cue["sound"])))
            chunk=cue["sound"][local:local+size]
            volume=min(1,float(np.mean(np.abs(chunk)))*13) if chunk.size else 0
            img=background.copy()
            d=ImageDraw.Draw(img)
            other=next((t for t in list(reversed(takes[:i]))+list(takes[i+1:]) if t["id"]!=cue["id"]),None)
            group=sorted([cue,other],key=lambda c:ids.index(c["id"])) if other else [cue]
            for j,person in enumerate(group):
                active=person is cue
                pose(d,person,480 if not other else (294 if not j else 666),393,frame/FPS,p,volume if active else 0,1 if not j else -1,active)
            label=" · ".join([cue["action"][0],cue["expression"][0],f"{i+1:02d} / {len(takes):02d}"])
            d.text((926,40),label,anchor="rm",font=font(17),fill=MINT)
            d.rounded_rectangle((28,442,932,512),16,fill="#0d141e")
            text=cue["text"].replace("\n"," ")
            start=min(int(p*len(text)//26)*26, max(0,(len(text)-1)//26)*26)
            d.text((480,476),cue["actor"][:8]+"　"+text[start:start+26],font=font(23),fill="#f1ede7",anchor="mm")
            d.line((43,522,917,522),fill="#30404e",width=3)
            d.line((43,522,43+874*sample/end[-1],522),fill=MINT,width=3)
            proc.stdin.write(img.tobytes())
        proc.stdin.close()
        if proc.wait()!=0:
            raise RuntimeError("FFmpeg 编码失败")
