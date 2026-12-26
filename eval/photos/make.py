"""Fakes phone photos of completed sheets: MNIST *test* digits (never used in training) are
placed in the boxes, then the page gets perspective, uneven light, blur, noise and JPEG."""
import sys,json,io,numpy as np
from multiprocessing import Pool
from PIL import Image,ImageFilter
dir_,mnist=sys.argv[1],sys.argv[2];d=np.load(mnist);X,Y=d['x_test'],d['y_test'];by=[np.where(Y==k)[0] for k in range(10)]
K=json.load(open(dir_+'/kids.json'));S=8
def coeffs(dst,src):
    A=[];b=[]
    for (x,y),(u,v) in zip(dst,src):A+=[[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]];b+=[u,v]
    return np.linalg.solve(np.array(A,float),np.array(b,float))
def one(k):
    r=np.random.default_rng(1000+k['n']);p=np.asarray(Image.open(f"{dir_}/{k['op']}{k['seed']}.png").convert('RGB')).copy()
    colour=np.array([[25,30,45],[30,50,140],[70,70,75]][r.integers(3)])
    for ans,bs in zip(k['answers'],k['boxes']):
        for ch,b in zip(ans[::-1],bs[::-1]):
            g=Image.fromarray(X[r.choice(by[int(ch)])]);h=int(S*b['h']*r.uniform(.78,.98));g=g.resize((h,h),Image.BICUBIC);a=np.clip(np.asarray(g)/255.*1.25,0,1)[...,None]
            cx=int(S*(b['x']+b['w']/2+r.uniform(-.5,.5)));cy=int(S*(b['y']+b['h']/2+r.uniform(-.6,.6)));x,y=cx-h//2,cy-h//2
            q=p[y:y+h,x:x+h];p[y:y+h,x:x+h]=(q*(1-a)+colour*a).astype('uint8')
    H,W=p.shape[:2];w,h=1500,2000;j=lambda s:r.uniform(-s,s);m=95
    dst=[(m+j(70),m+j(70)),(w-m+j(70),m+j(70)),(w-m+j(70),h-m+j(70)),(m+j(70),h-m+j(70))]
    im=Image.fromarray(p).transform((w,h),Image.PERSPECTIVE,coeffs(dst,[(0,0),(W,0),(W,H),(0,H)]),Image.BICUBIC,fillcolor=tuple(int(v) for v in r.integers([90,60,40],[150,110,90])))
    im=im.filter(ImageFilter.GaussianBlur(r.uniform(.4,1.6)));a=np.asarray(im).astype('float32')
    gx,gy=np.meshgrid(np.linspace(-1,1,w),np.linspace(-1,1,h));light=(r.uniform(.72,.95)+j(.18)*gx+j(.18)*gy)[...,None]
    a=a*light*np.array([1,r.uniform(.94,1),r.uniform(.84,1)])+r.normal(0,r.uniform(2,7),a.shape)
    im=Image.fromarray(np.clip(a,0,255).astype('uint8'))
    if r.random()<.15:im=im.rotate(180)
    b=io.BytesIO();im.save(b,'JPEG',quality=int(r.integers(55,90)));open(f"{dir_}/{k['n']}.jpg",'wb').write(b.getvalue())
    Image.open(b).convert('RGBA').tobytes();open(f"{dir_}/{k['n']}.rgba",'wb').write(Image.open(b).convert('RGBA').tobytes())
if __name__=='__main__':
    with Pool(4) as P:P.map(one,K,4)
