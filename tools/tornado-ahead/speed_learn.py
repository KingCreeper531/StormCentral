import torch,time,torch.nn as nn
torch.set_num_threads(4)
def net(c,w=24):
    L=[]
    for a,b in ((c,w),(w,2*w),(2*w,3*w),(3*w,4*w)): L+=[nn.Conv2d(a,b,3,padding=1,bias=False),nn.BatchNorm2d(b),nn.ReLU(),nn.Conv2d(b,b,3,padding=1,bias=False),nn.BatchNorm2d(b),nn.ReLU(),nn.MaxPool2d(2)]
    return nn.Sequential(*L,nn.AdaptiveMaxPool2d(1),nn.Flatten(),nn.Dropout(.4),nn.Linear(4*w,1))
for size,c in ((64,16),(96,16)):
    m=net(c).to(memory_format=torch.channels_last); o=torch.optim.AdamW(m.parameters(),1e-3); x=torch.randn(64,c,size,size).to(memory_format=torch.channels_last); y=torch.rand(64,1).round()
    for i in range(25):
        if i==5:t=time.time()
        o.zero_grad(); nn.functional.binary_cross_entropy_with_logits(m(x),y).backward(); o.step()
    print(size,c,sum(p.numel() for p in m.parameters()),'params;',round(20*64/(time.time()-t)),'examples/s')
