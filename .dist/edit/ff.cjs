const {execFileSync}=require('child_process'),ff='node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',src='../../docs/demo_patra.mp4';
function run(...args){execFileSync(ff,['-y','-loglevel','error',...args.map(String)],{stdio:'inherit'})}
module.exports={run,src}
if(require.main==module){
run('-hide_banner','-loglevel','info','-i',src,'-vn','-af','volumedetect','-f','null','NUL')
run('-threads',4,'-i',src,'-vf','fps=1/6,scale=192:108,tile=6x8','-frames:v',1,'sheet.jpg')
}
