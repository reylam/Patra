const {createCanvas,GlobalFonts}=require('@napi-rs/canvas'),fs=require('fs')
for(let [file,name] of [['segoeui','Body'],['segoeuib','Bold'],['georgiai','Serif'],['consola','Mono']])GlobalFonts.registerFromPath('C:/Windows/Fonts/'+file+'.ttf',name)
const c=createCanvas(1920,1080),g=c.getContext('2d'),lime='#d6fa85',white='#fffdf2',ink='#092d2b'
function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
function type(t,x,y,size,font='Body',color=white,max=1780){g.fillStyle=color;g.font=size+'px '+font;g.fillText(t,x,y,max)}
function brand(){
for(let i=0;i<3;i++)rect(84+i*15,63-i*7,10,22+i*7,lime)
type('PATRA',143,86,41,'Bold')
}
function save(i){fs.writeFileSync('card'+i+'.png',c.toBuffer('image/png'));g.clearRect(0,0,1920,1080)}
function hero(i,a,b,label){
rect(0,0,1920,1080,ink)
for(let k=0;k<22;k++){
g.strokeStyle='#28524a';g.lineWidth=2;g.beginPath();g.moveTo(1080+k*43,1100);g.bezierCurveTo(1130+k*22,530,2100-k*37,600,2100-k*23,-20);g.stroke()
}
brand();type(label,88,291,29,'Mono',lime)
type(a,80,480,108,'Bold',white,1570);type(b,78,633,116,'Serif',lime,1570)
rect(88,914,1744,2,'#54726b');type(i===12?'Coba demo PATRA':'Pantauan Transparan Ruang Publik',88,982,34);type('portal-patra.vercel.app',1390,982,31,'Mono',white,440)
save(i)}
hero(0,'Kalau tempat terdekat penuh,','ke mana PKL bisa pindah?','PENATAAN PEDAGANG KAKI LIMA')
hero(12,'PATRA','Pantauan Transparan Ruang Publik','DEMO PRODUK   /   AKSES PUBLIK')
const shots=[null,
[65,'','SEMARANG','Satpol PP memilih kamera di wilayah tugasnya.'],
[90,'crop=1280:720:440:0','CCTV','Petugas menandai bagian trotoar yang perlu dipantau.'],
[97,'crop=1440:810:370:0','DETEKSI AI','AI menandai dugaan pelanggaran untuk diperiksa petugas.'],
[128,'crop=1152:648:768:280','DI LAPANGAN','Petugas mencatat tiga pedagang dan mengunggah foto.'],
[134,'crop=960:540:220:230','RELOKASI','PATRA membandingkan jarak dan sisa tempat di lokasi binaan.'],
[199,'crop=1440:810:360:0','DINAS UMKM','Jika bukti kurang jelas, Dinas bisa meminta foto baru.'],
[219,'crop=1440:810:360:0','VERIFIKASI','Petugas mengirim foto baru untuk diperiksa Dinas.'],
[224.6,'crop=960:540:480:285','KAPASITAS PENUH','PATRA mencari lokasi lain yang muat untuk ketiganya.'],
[229.8,'crop=1440:810:350:244','PERSETUJUAN','Setelah Dinas menyetujui laporan, berita acara bisa diunduh.'],
[246,'crop=1376:774:300:0','LOKASI BINAAN','Dinas memantau berapa tempat yang masih tersedia.'],
[277.7,'crop=1408:792:248:0','PORTAL PUBLIK','Warga bisa melihat riwayat penanganan tanpa foto pedagang.']]
shots.forEach((s,i)=>{
if(!s)return
rect(0,927,1920,153,ink)
type('PATRA   /   '+String(i).padStart(2,'0'),62,1017,31,'Mono',lime)
rect(310,964,2,74,'#57786d')
type(s[2],350,980,25,'Mono',lime)
type(s[3],348,1040,45,'Bold',white,1510)
save(i)
})
fs.writeFileSync('shots.json',JSON.stringify(shots))

