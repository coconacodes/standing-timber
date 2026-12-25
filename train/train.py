# Trains the joist finder on drawn ceilings, on one small graphics card (4 GB is enough).
# pip install torch torchvision pillow numpy onnx
# python train/train.py pictures/a,pictures/b 6000 joists           (folders, steps, name)
# python train/train.py pictures/a,pictures/b 9000 better joists.pt (carry on from an earlier model)
# Starts from MobileNetV3-Small, taught on ImageNet. It downloads those weights from pytorch.org the first time.
import torch, torch.nn as nn, torch.nn.functional as F, numpy as np, glob, sys, time, random, json
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
torch.manual_seed(1); random.seed(1); np.random.seed(1)
def block(a,b,s=1,d=1): return nn.Sequential(nn.Conv2d(a,b,3,s,d,d,bias=False),nn.BatchNorm2d(b),nn.ReLU(inplace=True))
class Net(nn.Module): # MobileNetV3-Small, taught on ImageNet photos, with a small decoder on top
    def __init__(s,c=(16,16,24,48,96),base=None):
        super().__init__()
        from torchvision.models import mobilenet_v3_small
        m=mobilenet_v3_small(); 
        if base: m.load_state_dict(torch.hub.load_state_dict_from_url('https://download.pytorch.org/models/'+base,check_hash=True)) # 10 MB, kept after the first time
        f=m.features; s.a=f[0]; s.b=f[1]; s.c=f[2:4]; s.d=f[4:9]; s.e=f[9:12]
        s.u4=block(c[4]+c[3],64); s.u3=block(64+c[2],40); s.u2=block(40+c[1],24); s.u1=nn.Sequential(block(24+c[0],24),block(24,24)); s.out=nn.Conv2d(24,1,1)
        s.register_buffer('m',torch.tensor([.485,.456,.406]).view(1,3,1,1)); s.register_buffer('v',torch.tensor([.229,.224,.225]).view(1,3,1,1))
    def forward(s,x):
        x=(x-s.m)/s.v
        a=s.a(x);b=s.b(a);c=s.c(b);d=s.d(c);e=s.e(d); up=lambda t:F.interpolate(t,scale_factor=2.0,mode='bilinear',align_corners=False)
        t=s.u4(torch.cat([up(e),d],1));t=s.u3(torch.cat([up(t),c],1));t=s.u2(torch.cat([up(t),b],1));t=s.u1(torch.cat([up(t),a],1)); return up(s.out(t))
if __name__=='__main__':
    dirs,steps,name=sys.argv[1].split(','),int(sys.argv[2]),sys.argv[3]
    files=[f for d in dirs for f in sorted(glob.glob(d+'/*.jpg'))]
    N=len(files); X=np.empty((N,240,320,3),np.uint8); Y=np.empty((N,240,320),np.uint8); ok=np.zeros(N,bool) # one block, filled in place
    def load(i):
        im=Image.open(files[i]).convert('RGB'); m=Image.open(files[i][:-3]+'png').convert('L')
        if im.size!=(320,240): im=im.resize((320,240),Image.BOX); m=m.resize((320,240),Image.BOX)
        X[i]=im; Y[i]=m; ok[i]=X[i].std()>6
    with ThreadPoolExecutor(4) as p: list(p.map(load,range(N)))
    X=torch.from_numpy(X); Y=torch.from_numpy(Y); good=torch.from_numpy(np.flatnonzero(ok))
    n=len(good); hold=good[::20]; keep=good[torch.arange(n)%20!=0]; print(n,'pictures',flush=True)
    dev='cuda'; start=sys.argv[4] if len(sys.argv)>4 else None; net=Net(base=None if start else 'mobilenet_v3_small-047dcff4.pth').to(dev)
    if start: net.load_state_dict(torch.load(start,weights_only=True))
    Y=(Y>127); import gc; gc.collect(); print(sum(p.numel() for p in net.parameters()),'weights',flush=True); torch.backends.cudnn.benchmark=False
    B=32; scaler=torch.amp.GradScaler('cuda'); enc=[p for m in (net.a,net.b,net.c,net.d,net.e) for p in m.parameters()]; ids={id(p) for p in enc}; opt=torch.optim.AdamW([{'params':enc,'k':.3},{'params':[p for p in net.parameters() if id(p) not in ids],'k':1}],lr=2e-3,weight_decay=1e-3); t0=time.time(); step=int(sys.argv[5]) if len(sys.argv)>5 else 0; first=step; run=0; import subprocess; burst=time.time()
    heat=lambda:int(subprocess.run(['nvidia-smi','--query-gpu=temperature.gpu','--format=csv,noheader'],capture_output=True,text=True,timeout=20).stdout.strip() or 0)
    def aug(x,y):
        x=x.float()/255; y=y.float()
        if random.random()<.5: x,y=x.flip(3),y.flip(3)
        if random.random()<.5: x,y=x.flip(2),y.flip(2)
        k=random.uniform(.55,1); h=int(240*k); w=int(320*k); i=random.randint(0,240-h); j=random.randint(0,320-w); x=F.interpolate(x[:,:,i:i+h,j:j+w],(224,320),mode='bilinear',align_corners=False,antialias=True); y=F.interpolate(y[:,:,i:i+h,j:j+w],(224,320),mode='bilinear',align_corners=False,antialias=True)
        if random.random()<.5: x,y=x.transpose(2,3),y.transpose(2,3)
        b=len(x); r=lambda a,z,c=1:torch.empty(b,c,1,1,device=dev).uniform_(a,z)
        x=(x*r(.7,1.3,3)).clamp(0,1).pow(r(.5,1.9)); g=x.mean(1,keepdim=True); s=(torch.rand(b,1,1,1,device=dev)<.25).float(); x=x*(1-s)+g*s
        lo=F.interpolate(torch.rand(b,1,4,4,device=dev),x.shape[2:],mode='bicubic',align_corners=False); x=x*(1+(lo-.5)*r(0,1.4)) # uneven light
        if random.random()<.35: q=random.choice([2,3]); x=F.interpolate(F.avg_pool2d(x,q),x.shape[2:],mode='bilinear',align_corners=False)
        x=(x+torch.randn_like(x)*r(0,.07)).clamp(0,1); return x,y
    while True:
        if step%40==0 and step>first and (time.time()-burst>60 or heat()>64): # keep the laptop cool
            torch.cuda.synchronize(); rest=time.time(); time.sleep(25)
            while heat()>54 and time.time()-rest<150: time.sleep(5)
            burst=time.time()
        el=(time.time()-t0)/60
        if step>=steps: break
        for g in opt.param_groups: g['lr']=2e-3*g['k']*min(1,step/100+.05)*(0.5*(1+np.cos(np.pi*step/steps))+.01)
        idx=keep[torch.randint(len(keep),(B,))]; x,y=aug(X[idx].to(dev).permute(0,3,1,2).contiguous(),Y[idx].to(dev)[:,None])
        with torch.autocast('cuda'): z=net(x.contiguous(memory_format=torch.contiguous_format))
        z=z.float(); p=z.sigmoid()
        loss=F.binary_cross_entropy_with_logits(z,y)+1-(2*(p*y).sum((1,2,3))+30)/(p.sum((1,2,3))+y.sum((1,2,3))+30)
        loss=loss.mean(); opt.zero_grad(); scaler.scale(loss).backward(); scaler.unscale_(opt); nn.utils.clip_grad_norm_(net.parameters(),2.); scaler.step(opt); scaler.update(); step+=1; run=run*.98+loss.detach()*.02
        if step%500==0: torch.save(net.state_dict(),name+'.pt')
        if step in (20,100) or step%250==0: print(f'{el:.1f} min step {step} loss {float(run)/(1-.98**(step-first)):.3f} {heat()} C',flush=True)
    net.eval()
    with torch.no_grad(): i=u=0
    for k in range(0,len(hold),20):
        with torch.no_grad(): p=net(X[hold[k:k+20]].to(dev).permute(0,3,1,2).float()[:,:,8:232]/255)>0
        y=Y[hold[k:k+20]].to(dev)[:,None,8:232]; i+=(p&y).sum().item(); u+=(p|y).sum().item()
    print('held-out overlap',round(i/u,3)); torch.save(net.state_dict(),name+'.pt')
    net=net.cpu()
    class Out(nn.Module):
        def __init__(s): super().__init__(); s.n=net
        def forward(s,x): return s.n(x).sigmoid()
    torch.onnx.export(Out(),torch.rand(1,3,224,320),name+'.onnx',input_names=['photo'],output_names=['joists'],dynamic_axes={'photo':{2:'h',3:'w'},'joists':{2:'h',3:'w'}},opset_version=17,dynamo=False)
    import os; print(name,os.path.getsize(name+'.onnx'),'bytes')
