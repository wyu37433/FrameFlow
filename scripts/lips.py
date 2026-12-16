"""Local single-shot dialogue correction. Models and audio stay on this Mac."""
import sys,os,json,math,wave,subprocess,shutil
from pathlib import Path
import numpy as np
import cv2
import torch
from scipy.signal import resample_poly
from scipy.ndimage import gaussian_filter1d
from scipy.io.wavfile import read

ROOT=Path(__file__).resolve().parents[1]/".runtime/lips"
FPS=25
def load_models(wav,count):
    from diffusers import AutoencoderKL, UNet2DConditionModel
    from transformers import WhisperModel,WhisperFeatureExtractor
    torch.set_num_threads(5)
    torch.manual_seed(28)
    device="mps" if torch.backends.mps.is_available() else "cpu"
    dtype=torch.float16 if device=="mps" else torch.float32
    sr,pcm=read(wav)
    audio=resample_poly(pcm.astype(np.float32)/32768.,16000,sr)
    extractor=WhisperFeatureExtractor.from_pretrained(ROOT/"whisper",local_files_only=True)
    enc=WhisperModel.from_pretrained(ROOT/"whisper",local_files_only=True).encoder.eval()
    mel=extractor(audio,sampling_rate=16000,return_tensors="pt").input_features
    feats=torch.stack(enc(mel,output_hidden_states=True).hidden_states,dim=2)[0,:math.ceil(len(audio)/320)]
    pad=feats.new_zeros((12,*feats.shape[1:]))
    feats=torch.cat([pad[:4],feats,pad],dim=0)
    chunks=torch.stack([feats[i*2:i*2+10].reshape(-1,384) for i in range(count)])
    pos=torch.arange(chunks.size(1)).float()[:,None]*torch.exp(-math.log(10000)*torch.arange(0,384,2)/384)
    chunks[:,:,::2]+=pos.sin()
    chunks[:,:,1::2]+=pos.cos()
    del enc,mel
    vae=AutoencoderKL.from_pretrained(ROOT/"vae",local_files_only=True,use_safetensors=True).eval().to(device,dtype)
    state=torch.load(ROOT/"muse/unet.pth",map_location="cpu",weights_only=True)
    with torch.device("meta"):
        unet=UNet2DConditionModel.from_config(json.loads((ROOT/"muse/config.json").read_text()))
    unet.load_state_dict(state,assign=True)
    unet.eval().to(device,dtype)
    def run(crops,indices):
        x=torch.from_numpy(np.stack(crops)[:,:,:,::-1].copy()).permute(0,3,1,2).to(device,dtype)/127.5-1
        masked=x.clone()
        masked[:,:,128:,:]=-1
        z=vae.encode(torch.cat([masked,x])).latent_dist.mode()*vae.config.scaling_factor
        latent=torch.cat(z.chunk(2),dim=1)
        steps=torch.zeros((len(crops),),device=device,dtype=torch.long)
        pred=unet(latent,steps,encoder_hidden_states=chunks[indices].to(device,dtype)).sample
        out=vae.decode(pred/vae.config.scaling_factor).sample
        if not torch.isfinite(out).all():raise ValueError("model")
        return ((out.float().clamp(-1,1)+1)*127.5).round().byte().permute(0,2,3,1).cpu().numpy()[:,:,:,::-1]
    return run

def detected_faces(detector,frame):
    h,w=frame.shape[:2]
    scale=min(1,960/max(h,w))
    small=cv2.resize(frame,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA)
    detector.setInputSize((small.shape[1],small.shape[0]))
    faces=detector.detect(small)[1]
    if faces is None:return []
    result=[]
    for row in faces:
        x,y,bw,bh,ex1,ey1,ex2,ey2,nx,ny,mx1,my1,mx2,my2=row[:14]/scale
        if bw<58 or abs(ex2-ex1)<bw*.24 or abs(ey1-ey2)>bw*.24:continue
        eye=(ey1+ey2)/2
        mouth=(my1+my2)/2
        size=max(1.09*bw,1.01*bh,(mouth-eye)*2.55)
        cx=(nx+x+bw/2)/2
        top=mouth-size*.716
        box=[cx-size*.5,top,cx+size*.5,top+size,(mx1+mx2)/2,mouth]
        if box[0]>=0 and top>=0 and box[2]<w and box[3]<h:result.append(box)
    return sorted(result,key=lambda b:b[4])

def track(detector,frames,plan):
    tracks=np.zeros((len(frames),6))
    slots=[]
    for i,frame in enumerate(frames):
        at=i/FPS
        slot=next((t["slot"] for t in plan["timeline"] if t["start"]<=at<t["end"] and t["voice"]),-1)
        slots.append(slot)
        if slot<0:continue
        boxes=detected_faces(detector,frame)
        if len(boxes)!=len(plan["people"]):continue
        if len(boxes)==2 and not boxes[0][4]<frame.shape[1]/2<boxes[1][4]:continue
        tracks[i]=boxes[slot]
    for slot in range(len(plan["people"])):
        indices=np.flatnonzero(np.array(slots)==slot)
        if not len(indices):continue
        valid=indices[tracks[indices,2]>0]
        if len(valid)<len(indices)*.92: raise ValueError("faces")
        for i in indices:
            if tracks[i,2]==0:
                j=valid[np.argmin(abs(valid-i))]
                if abs(j-i)>2:raise ValueError("faces")
                tracks[i]=tracks[j]
        for seq in np.split(indices,np.flatnonzero(np.diff(indices)>1)+1):
            if len(seq)>1:
                if (abs(np.diff(tracks[seq,4]))>frame.shape[1]*.13).any():raise ValueError("faces")
                tracks[seq]=gaussian_filter1d(tracks[seq],.72,axis=0,mode="nearest")
    return tracks.round().astype(int)

def blend(frame,box,patch):
    x,y,u,v,mx,my=box
    src=frame[y:v,x:u]
    target=cv2.resize(patch,(u-x,v-y),interpolation=cv2.INTER_CUBIC)
    yy,xx=np.ogrid[y:v,x:u]
    dist=((xx-mx)/((u-x)*.295))**2+((yy-my-(v-y)*.023)/((v-y)*.202))**2
    weight=np.clip((1.03-dist)*1.75,0,1)
    weight=(weight**2*(3-2*weight))[:,:,None]
    ring=(dist>.72)&(dist<1.13)
    delta=np.clip(src[ring].mean(0)-target[ring].mean(0),-22,22)
    src[:]=np.clip(src*(1-weight)+(target+delta)*weight,0,255).astype('uint8')

@torch.inference_mode()
def main(video,wav,manifest,out):
    plan=json.loads(Path(manifest).read_text())
    with wave.open(wav) as w:
        seconds=w.getnframes()/w.getframerate()
    if not .15<seconds<=15.001:raise ValueError("duration")
    capture=cv2.VideoCapture(video)
    total=int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    fps=capture.get(cv2.CAP_PROP_FPS)
    if fps<=0 or not .45<total/fps<30:raise ValueError("duration")
    count=math.ceil(seconds*FPS)
    # Never accelerate or decelerate the user's voice. Retime the visual track only.
    fit=min(total,round(plan["duration"]*fps))
    mapping=np.minimum(total-1,np.floor(np.arange(count)*fit/(FPS*plan["duration"]))).astype(int)
    frames=[]
    for n in range(int(mapping[-1])+1):
        ok,frame=capture.read()
        if not ok:raise ValueError("decode")
        if n not in mapping:continue
        h,w=frame.shape[:2]
        if max(h,w)>1280:
            a=1280/max(h,w)
            frame=cv2.resize(frame,(round(w*a/2)*2,round(h*a/2)*2),interpolation=cv2.INTER_AREA)
        for _ in range(int((mapping==n).sum())):frames.append(frame.copy())
    capture.release()
    det=cv2.FaceDetectorYN.create(str(ROOT/"yunet.onnx"),"",(320,320),.73,.3,500)
    boxes=track(det,frames,plan)
    indices=np.flatnonzero(boxes[:,2]>0).tolist()
    if indices:
        print("model",len(indices),flush=True)
        apply=load_models(wav,count)
        for start in range(0,len(indices),6):
            group=indices[start:start+6]
            crops=[]
            for i in group:
                x,y,u,v=boxes[i,:4]
                crops.append(cv2.resize(frames[i][y:v,x:u],(256,256),interpolation=cv2.INTER_LANCZOS4))
            for i,patch in zip(group,apply(crops,group)):
                blend(frames[i],boxes[i],patch)
            print("sync",min(start+6,len(indices)),len(indices),flush=True)
    h,w=frames[0].shape[:2]
    cmd=[shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg","-loglevel","error","-f","rawvideo","-pix_fmt","bgr24","-s",f"{w}x{h}","-r",str(FPS),"-i","pipe:0","-i",wav,"-map","0:v","-map","1:a","-vcodec","libx264","-crf","17","-preset","veryfast","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k","-movflags","+faststart",out]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        for frame in frames:proc.stdin.write(frame.tobytes())
        proc.stdin.close()
        if proc.wait():raise ValueError("encode")
    print("done",len(indices),count,flush=True)
if __name__=="__main__":main(*sys.argv[1:])
