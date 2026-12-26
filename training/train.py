# Trains the digit reader used in the browser. Usage: python train.py mnist.npz out_dir
import sys,json,numpy as np,torch,torch.nn as nn,torch.nn.functional as F,math,time
torch.manual_seed(0);np.random.seed(0);torch.set_num_threads(4)
d=np.load(sys.argv[1]);out=sys.argv[2]
xt=torch.tensor(d['x_train']).float().div(255)[:,None];yt=torch.tensor(d['y_train']).long()
xe=torch.tensor(d['x_test']).float().div(255)[:,None];ye=torch.tensor(d['y_test']).long()
xv,yv=xt[55000:],yt[55000:];xt,yt=xt[:55000],yt[:55000]   # validation: for calibration only
def aug(x):
    n=len(x);r=lambda a:(torch.rand(n)*2-1)*a
    a=r(.26);s=1+r(.12);asp=1+r(.12);sh=r(.25)
    c,si=torch.cos(a),torch.sin(a)
    M=torch.stack([torch.stack([c*s*asp,-si*s+sh,r(.09)],1),torch.stack([si*s,c*s/asp,r(.09)],1)],1)
    x=F.grid_sample(x,F.affine_grid(M,x.shape,align_corners=False),align_corners=False)
    u=torch.rand(n)[:,None,None,None]                      # pen thickness
    thick=F.max_pool2d(x,3,1,1);thin=-F.max_pool2d(-x,2,1,0);thin=F.pad(thin,(0,1,0,1))
    x=torch.where(u<.2,.6*thick+.4*x,torch.where(u>.85,.5*thin+.5*x,x))
    g=.6+torch.rand(n)[:,None,None,None]*.9
    x=(x.clamp(0,1)**g+torch.randn_like(x)*.04*torch.rand(n)[:,None,None,None]).clamp(0,1)
    return x
class Net(nn.Module):
    def __init__(s):
        super().__init__();s.c1=nn.Conv2d(1,16,3);s.c2=nn.Conv2d(16,16,3);s.c3=nn.Conv2d(16,32,3);s.f1=nn.Linear(800,64);s.f2=nn.Linear(64,10)
    def forward(s,x):
        x=F.relu(s.c1(x));x=F.max_pool2d(F.relu(s.c2(x)),2);x=F.max_pool2d(F.relu(s.c3(x)),2).flatten(1)
        return s.f2(F.dropout(F.relu(s.f1(x)),.3,s.training))
m=Net();E=10;B=256;opt=torch.optim.AdamW(m.parameters(),2e-3,weight_decay=1e-4)
sch=torch.optim.lr_scheduler.OneCycleLR(opt,6e-3,total_steps=E*(55000//B+1));t=time.time()
for e in range(E):
    m.train()
    for i in torch.randperm(55000).split(B):
        l=F.cross_entropy(m(aug(xt[i])),yt[i]);opt.zero_grad();l.backward();opt.step();sch.step()
    m.eval()
    with torch.no_grad():print(e,round(l.item(),4),'val',(m(xv).argmax(1)==yv).float().mean().item(),round(time.time()-t),flush=True)
with torch.no_grad():
    # temperature on augmented validation digits (closer to photos than clean ones)
    lo=m(aug(xv));Ts=np.arange(.5,3,.05);T=float(min(Ts,key=lambda T:F.cross_entropy(lo/T,yv).item()))
meta={'temperature':T,'layers':[]};blob=b''
sd=m.state_dict();q={}
for k,v in sd.items():
    s=float(v.abs().max()/127);w=torch.round(v/s).clamp(-127,127);q[k]=w*s
    meta['layers'].append({'name':k,'shape':list(v.shape),'scale':s,'offset':len(blob)});blob+=w.to(torch.int8).numpy().tobytes()
m.load_state_dict(q)
with torch.no_grad():
    p=torch.cat([m(b) for b in xe.split(1000)]);meta['testAccuracyInt8']=(p.argmax(1)==ye).float().mean().item()
meta['params']=sum(v.numel() for v in sd.values())
open(out+'/digits.bin','wb').write(blob);json.dump(meta,open(out+'/digits.json','w'))
print(T,meta['testAccuracyInt8'],meta['params'])
