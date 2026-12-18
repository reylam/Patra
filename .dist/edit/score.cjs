const fs=require('fs'),R=48000,N=R*65,b=Buffer.alloc(N*4),s=x=>Math.sin(6.283185*x);
let seed=4;
for(let i=0;i<N;i++){
 let t=i/R,k=Math.floor(t/2.5),p=t%2.5,r=[38,34,41,36][k%4],f=440*2**((r-69)/12),a=p%.625,h=p%.3125;
 let bass=.17*(s(f*p)+.26*s(2*f*p))*Math.min(1,p*18)*Math.exp(-p*1.5);
 let n=(seed=seed*16807%2147483647)/1073741824-1;
 let beat=k>1&&k<24?.22*s(49*a+1.9*(1-Math.exp(-36*a)))*Math.exp(-17*a)+n*(.033*Math.exp(-100*h)+.06*Math.exp(-38*((p+.625)%1.25))):0;
 for(let j=0;j<2;j++){
 let v=bass+beat;
 for(let l=0;l<4;l++){
 let u=p-[0,.9375,1.25,1.875][l],g=440*2**(([[65,69,72,76],[65,69,72,74],[64,69,72,79],[64,67,74,72]][k%4][l]-69)/12);
 v+=.033*s(g*t+j*.21*l)*Math.sin(Math.PI*p/2.5);
 if(u>=0&&k<25&&(l<2||k>5))v+=(.09+.025*s(l*.3+j*.5))*(s(g*u)+.19*s(g*2.003*u))*Math.min(1,u*180)*Math.exp(-4*u);
 }
 b.writeInt16LE(31000*v*Math.min(1,(65-t)/3),i*4+j*2)
 }}
fs.writeFileSync('score.raw',b)
