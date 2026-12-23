#!/bin/bash
# build.sh OUT [extra flags]
O=$1; shift
F="-Oz -ffast-math -fno-math-errno -fno-exceptions -fno-rtti -fno-asynchronous-unwind-tables -fno-unwind-tables -std=c++17 -fno-stack-protector -fcf-protection=none -U_FORTIFY_SOURCE -D_FORTIFY_SOURCE=0 -fno-pie -fno-plt -fwhole-program -fno-ident -fno-threadsafe-statics -fmerge-all-constants -fno-align-functions -fno-trapping-math $*"
link() { g++ t.o -o t.elf -no-pie -nostartfiles -nodefaultlibs -Wl,-T,link.ld -Wl,-rpath-link,"$(g++ -print-search-dirs | sed -n 's/^libraries: =//p')" -Wl,--as-needed -Wl,-z,norelro,--hash-style=sysv,--build-id=none,--no-eh-frame-hdr,-O1,--sort-common -lGL -lX11 -lm -lc 2> >(grep -v RWX >&2); }
[ -n "$PASSES" ] || head -c 300 /dev/zero > imports.bin
g++ $F -c tiny.cpp -o t.o -w || exit 1
for pass in ${PASSES:-1 2 3}; do
  link || exit 1
  [ -n "$PASSES" ] && break
  python3 - <<'P'
import struct,subprocess,re
r=subprocess.run(['readelf','-rW','t.elf'],capture_output=True,text=True).stdout
S=sorted((int(m[1],16),m[2].split('@')[0]) for m in re.finditer(r'^([0-9a-f]+) .*GLOB_DAT\s+[0-9a-f]+ (\S+)',r,re.M))
got=int(re.search(r'(\w+) \w GOT0',subprocess.run(['nm','t.elf'],capture_output=True,text=True).stdout)[1],16)
assert [a for a,_ in S]==[got+8*i for i in range(len(S))],(hex(got),S[:3])
o=b''
for _,n in S:
    h=0
    for c in n.encode(): h=((h^c)*0x2F0B4C00+(h>>9))&0xffffffff
    o+=struct.pack('<I',h)[:3]
assert len({o[i:i+3] for i in range(0,len(o),3)})==len(S)
open('imports.bin','wb').write(o); open('imports.txt','w').write('\n'.join(n for _,n in S))
P
  g++ $F -c tiny.cpp -o t.o -w || exit 1
done
cp t.elf $O
python3 - $O <<'P'
import struct,sys
b=bytearray(open(sys.argv[1],'rb').read()); sh=open('sh.bin','rb').read(); end=b.index(sh)+len(sh)
po=struct.unpack_from('<Q',b,32)[0];n=struct.unpack_from('<H',b,56)[0]
for i in range(n):
    t,f,o,v,p,fs,ms,al=struct.unpack_from('<IIQQQQQQ',b,po+i*56)
    struct.pack_into('<Q',b,po+i*56+24,0)
    if t==1: assert o==0; struct.pack_into('<Q',b,po+i*56+32,end)
    if t==2:
        # what ld.so insists on: a debug slot it fills in for us, the library names, and dummies
        lib=b"libGL.so.1\0libX11.so.6\0libm.so.6\0libc.so.6\0"; at=v-o+b.index(lib) if 0 else 0x400000+b.index(lib)
        e=[(21,0)]+[(1,lib.index(x)) for x in(b"libGL",b"libX11",b"libm.",b"libc.")]+[(5,at),(6,at)]
        e+=[(0,0)]*(fs//16-len(e))
        for k,x in enumerate(e): struct.pack_into('<QQ',b,o+k*16,*x)
b[40:48]=bytes(8);b[58:64]=bytes(6)
b=b[:end]; b=b.rstrip(b'\0') if 0 else b
open(sys.argv[1],'wb').write(b)
P
