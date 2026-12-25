"""Rasterize the Orbit geometry for Windows, Chromium and touch icons."""
from math import atan2, hypot, pi, cos, sin
from pathlib import Path
from struct import pack
from zlib import compress, crc32

root = Path(__file__).resolve().parent.parent
def chunk(tag, data):
    return pack(">I",len(data))+tag+data+pack(">I",crc32(tag+data))

def png(n, tray=False):
    # Optical compensation for Windows small-icon sizes.
    stroke=max(1.25,n*.055)/2
    radius=n*.375
    edge=pi/9
    data=bytearray()
    for j in range(n):
        data.append(0)
        for i in range(n):
            x,y=i+.5-n/2,j+.5-n/2
            r=hypot(x,y)
            d=abs(r-radius)
            if edge<atan2(-y,x)<pi/2-edge:
                d=hypot(max(x,-y)-radius*cos(edge),min(x,-y)-radius*sin(edge))
            a=round(255*min(1,max(0,.5+max(stroke-d,n*.105-r))))
            data.extend((255,255,255,a) if tray else (a,a,a,255))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',pack('>IIBBBBB',n,n,8,6,0,0,0))+chunk(b'IDAT',compress(data,9))+chunk(b'IEND',b'')

sizes=[16,20,24,32,40,48,64,128,256]
ico=pack('<HHH',0,1,len(sizes))
payload=b''
for n in sizes:
    b=png(n)
    ico+=pack('<BBBBHHII',n%256,n%256,0,0,1,32,len(b),6+16*len(sizes)+len(payload))
    payload+=b
    if n in (16,32,48,128):
        (root/f'extensions/browser/icons/{n}.png').write_bytes(b)
(root/'src-tauri/icon.ico').write_bytes(ico+payload)
(root/'src-tauri/icon.png').write_bytes(png(256))
(root/'src-tauri/tray.png').write_bytes(png(32,True))
(root/'public/apple-touch-icon.png').write_bytes(png(180))
for n in (192,512):
    (root/f'public/icon-{n}.png').write_bytes(png(n))
