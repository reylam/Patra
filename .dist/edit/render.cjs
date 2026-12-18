const {run,src}=require('./ff.cjs'),fs=require('fs'),shots=require('./shots.json')
let list=''
for(let i=0;i<13;i++){
let name='cut'+i+'.mp4'
list+='file '+name+'\n'
if(fs.existsSync(name))continue
let [start,crop]=shots[i]||[]
let input=i==0||i==12?['-loop',1,'-framerate',24,'-i','card'+i+'.png','-vf','fade=in:d=0.33,fade=out:st=4.67:d=0.33']:['-ss',start,'-i',src,'-i','card'+i+'.png','-filter_complex','[0:v]fps=24,'+(crop?crop+',':'')+'scale=1920:1080,setsar=1[v];[v][1:v]overlay=0:0,drawbox=x=0:y=1074:w=1920:h=6:color=0x36605a:t=fill,drawbox=x=0:y=1074:w='+Math.round(i*1920/11)+':h=6:color=0xd6fa85:t=fill']
run(...input,'-an','-t',5,'-c:v','libx264','-threads',5,'-preset','veryfast','-crf',16,'-pix_fmt','yuv420p',name)
console.log(name)
}
fs.writeFileSync('list.txt',list)
run('-f','concat','-i','list.txt','-f','s16le','-ar',48000,'-ac',2,'-i','score.raw','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart','../../docs/PATRA-Highlight.mp4')
run('-i','../../docs/PATRA-Highlight.mp4','-vf','fps=1/5,scale=320:180,tile=3x5','-frames:v',1,'check.jpg')
