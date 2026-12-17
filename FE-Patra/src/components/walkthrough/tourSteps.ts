export type TourId = 'public' | 'satpol' | 'satpol-live' | 'dinas';

export type PopoverPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right';

export interface WalkthroughStep {
  id: string;
  /** Selector `data-tour="..."` pada elemen target */
  target: string;
  /** Rute yang otomatis dibuka sebelum menyorot target (opsional) */
  route?: string;
  /** Label kategori ringkas monospace di pojok atas kartu */
  category: string;
  title: string;
  description: string;
  placement?: PopoverPlacement;
  /** Padding ekstra sekitar spotlight cutout (px) */
  padding?: number;
}

export interface TourDefinition {
  id: TourId;
  label: string;
  steps: WalkthroughStep[];
}

export const WALKTHROUGH_TOURS: Record<TourId, TourDefinition> = {
  public: {
    id: 'public',
    label: 'Panduan Portal Publik',
    steps: [
      {
        id: 'pub-nav',
        target: 'public-nav',
        route: '/',
        category: 'NAVIGASI PUBLIK',
        title: '5 Menu Terbuka Portal PATRA',
        description:
          'Beranda, Peta Transparansi (Zona Hijau & Zona Terlarang), Panduan PKL, Timeline penindakan, dan Lapor PKL untuk warga. Halaman Tentang & Privasi ada di bagian bawah situs.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'pub-filter',
        target: 'public-city-filter',
        route: '/',
        category: 'WILAYAH',
        title: 'Filter Wilayah per Kabupaten / Kota',
        description:
          'Ketik atau pilih provinsi & kabupaten/kota yang tercakup PATRA, atau tampilkan semua wilayah, untuk menyaring ringkasan kinerja secara langsung.',
        placement: 'bottom',
        padding: 10,
      },
      {
        id: 'pub-demo',
        target: 'public-demo-panel',
        route: '/',
        category: 'AKSES CEPAT',
        title: 'Masuk Portal Petugas',
        description:
          'Buka portal instansi untuk Satpol PP atau Dinas UMKM (tersedia akun demo 1-klik di halaman masuk) guna mencoba pemantauan CCTV AI, penindakan persuasif, dan validasi relokasi.',
        placement: 'left',
        padding: 8,
      },
      {
        id: 'pub-kpi',
        target: 'public-kpi',
        route: '/',
        category: 'KPI PUBLIK',
        title: 'Ringkasan Kinerja & Privasi Terjaga',
        description:
          'Menampilkan statistik agregat bulanan, persentase penyelesaian valid, rata-rata SLA, dan jumlah PKL yang diarahkan ke Zona Hijau tanpa foto mentah warga.',
        placement: 'bottom',
        padding: 10,
      },
      {
        id: 'pub-green-zones',
        target: 'public-green-filters',
        route: '/zona-hijau',
        category: 'PETA TRANSPARANSI',
        title: 'Zona Hijau, Zona Terlarang & Pelanggaran Aktif',
        description:
          'Cari jalan, lokasi binaan, atau kota, lalu nyalakan/matikan 3 layer peta. Klik titik Zona Hijau untuk melihat kapasitas, kategori dagangan, fasilitas, dan rute Google Maps.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'pub-pkl-guide',
        target: 'public-pkl-checklist',
        route: '/panduan-pkl',
        category: 'PANDUAN PKL',
        title: 'Panduan untuk Pedagang',
        description:
          'Pilih topik panduan: cara mendapat tempat jualan resmi di Zona Hijau, hal yang perlu disiapkan, dan pertanyaan umum.',
        placement: 'right',
        padding: 8,
      },
      {
        id: 'pub-timeline',
        target: 'public-timeline-table',
        route: '/timeline',
        category: 'TIMELINE',
        title: 'Rekam Jejak Penindakan & Validasi',
        description:
          'Pantau catatan terbaru: lokasi & waktu PKL terdeteksi, kapan Satpol PP menindak, dan kapan Dinas UMKM memvalidasi. Saring per wilayah lewat pilihan kota di kanan atas.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'pub-report',
        target: 'public-report-tabs',
        route: '/lapor',
        category: 'LAPOR PKL',
        title: 'Laporkan PKL & Lacak Tiket',
        description:
          'Buat Laporan: ambil foto langsung dari kamera dengan GPS aktif, AI memeriksa gerobak di browser, lalu laporan masuk ke antrean Satpol PP kota terkait. Simpan kodenya untuk dicek di tab Lacak Tiket.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'pub-privacy',
        target: 'public-privacy-matrix',
        route: '/tentang',
        category: 'TENTANG & PRIVASI',
        title: 'Standar Privasi Data & Cakupan Wilayah',
        description:
          'Lihat batasan tegas antara data publik terbuka dengan data operasional internal instansi yang terkunci per wilayah.',
        placement: 'top',
        padding: 8,
      },
    ],
  },

  satpol: {
    id: 'satpol',
    label: 'Panduan Portal Satpol PP',
    steps: [
      {
        id: 'sp-nav',
        target: 'satpol-nav',
        category: 'NAVIGASI INTI',
        title: '3 Modul Operasional Terkunci Wilayah',
        description:
          'Portal Satpol PP fokus pada 3 alur utama: pemantauan CCTV AI, peta zona terlarang, serta laporan penindakan yang otomatis terkunci pada kota tugas Anda.',
        placement: 'right',
        padding: 6,
      },
      {
        id: 'sp-toolbar',
        target: 'satpol-cctv-toolbar',
        route: '/satpol/cctv',
        category: 'CCTV MONITORING',
        title: 'Pencarian & Filter Kecamatan',
        description:
          'Temukan kamera CCTV publik berdasarkan nama ruas jalan atau filter kecamatan. Jumlah kamera aktif diperbarui dinamis sesuai wilayah hukum Anda.',
        placement: 'bottom',
        padding: 10,
      },
      {
        id: 'sp-grid',
        target: 'satpol-cctv-grid',
        route: '/satpol/cctv',
        category: 'LIVE THUMBNAIL',
        title: 'Pratinjau Kamera & Deteksi Pelanggaran',
        description:
          'Kartu kamera memuat pratinjau stream secara lazy-load. Klik kartu atau tombol Inspect untuk membuka pemantauan AI 1 FPS beserta editor ROI trotoar.',
        placement: 'top',
        padding: 8,
      },
      {
        id: 'sp-map',
        target: 'satpol-map-controls',
        route: '/satpol/peta',
        category: 'REGIONAL MAP',
        title: 'Peta Wilayah & Pengelolaan Zona Terlarang',
        description:
          'Cari ruas jalan, atur visibilitas layer CCTV, poligon zona larangan, dan pelanggaran aktif, atau gambar zona terlarang baru langsung di peta.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'sp-reports',
        target: 'satpol-reports-filters',
        route: '/satpol/laporan',
        category: 'REPORTS & ACTIONS',
        title: 'Saring per Status & Sumber Laporan',
        description:
          'Baris atas menyaring status (Pelanggaran Aktif, Menunggu Validasi, Perlu Revisi, Selesai). Baris Sumber memisahkan deteksi CCTV AI dari laporan Warga beserta jumlahnya. Buka laporan untuk mengunggah foto After dan mengajukan relokasi ke Dinas UMKM.',
        placement: 'bottom',
        padding: 10,
      },
      {
        id: 'sp-bell',
        target: 'satpol-header-bell',
        route: '/satpol/laporan',
        category: 'NOTIFIKASI',
        title: 'Peringatan Cepat Laporan Aktif',
        description:
          'Ikon lonceng menandai laporan berstatus Perlu Ditindak atau Perlu Revisi di wilayah Anda sehingga petugas dapat langsung membuka detailnya dari halaman mana pun.',
        placement: 'bottom',
        padding: 8,
      },
    ],
  },

  'satpol-live': {
    id: 'satpol-live',
    label: 'Panduan Inspeksi CCTV AI',
    steps: [
      {
        id: 'sl-player',
        target: 'satpol-live-player',
        category: 'AI VISION 1 FPS',
        title: 'Stream HLS Live, Deteksi PKL & ROI Trotoar',
        description:
          'Inferensi YOLO ONNX berjalan langsung di browser (WebGPU/WASM) dengan verifikasi Gemini Layer 2. Anda dapat menggambar poligon ROI trotoar kustom atau langsung merekam bukti pelanggaran.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'sl-recommend',
        target: 'satpol-live-recommend',
        category: 'REKOMENDASI SEKOTA',
        title: 'Perpindahan Cepat ke Kamera Terdekat',
        description:
          'Menampilkan prioritas kamera lain di kota yang sama berdasarkan pelanggaran aktif, kesamaan kecamatan, dan jarak terdekat untuk patroli beruntun.',
        placement: 'top',
        padding: 8,
      },
    ],
  },

  dinas: {
    id: 'dinas',
    label: 'Panduan Portal Dinas UMKM',
    steps: [
      {
        id: 'dn-nav',
        target: 'dinas-nav',
        category: 'NAVIGASI DINAS',
        title: '3 Modul Pengawasan & Pembinaan UMKM',
        description:
          'Kelola analitik penataan ruang, validasi laporan penindakan Satpol PP (lengkap dengan badge antrean), serta direktori Lokasi Binaan wilayah Anda.',
        placement: 'right',
        padding: 6,
      },
      {
        id: 'dn-kpi',
        target: 'dinas-kpi',
        route: '/dinas/dashboard',
        category: 'KPI STRATEGIS',
        title: '4 Indikator Kinerja Penataan Kota',
        description:
          'Ringkasan total laporan masuk, tingkat validasi lintas instansi, rata-rata SLA respons lapangan, arahan relokasi, serta ekspor laporan PDF dan CSV.',
        placement: 'bottom',
        padding: 10,
      },
      {
        id: 'dn-planning',
        target: 'dinas-planning-map',
        route: '/dinas/dashboard',
        category: 'EVALUASI SPASIAL',
        title: 'Kapasitas Lokasi Binaan & Peta Penataan',
        description:
          'Pantau total kapasitas, slot terisi, antrean validasi, dan sisa slot selter UMKM, lalu evaluasi sebaran hotspot pelanggaran terhadap Lokasi Binaan di peta interaktif.',
        placement: 'top',
        padding: 8,
      },
      {
        id: 'dn-charts',
        target: 'dinas-charts',
        route: '/dinas/dashboard',
        category: 'ANALITIK TREN',
        title: 'Tren 30 Hari & Distribusi Jam Rawan (WIB)',
        description:
          'Identifikasi lonjakan harian dan jam puncak kemunculan PKL untuk menentukan jadwal patroli persuasif serta jam operasional lokasi binaan.',
        placement: 'top',
        padding: 8,
      },
      {
        id: 'dn-validation',
        target: 'dinas-validation-panel',
        route: '/dinas/validasi',
        category: 'VALIDASI LAPORAN',
        title: 'Antrean Verifikasi Before vs After',
        description:
          'Laporan (dari CCTV AI maupun warga) masuk ke sini setelah Satpol PP mengunggah bukti tindakan. Bandingkan foto Before vs After, setujui atau minta revisi dengan alasan terstruktur, lalu terbitkan Berita Acara PDF 1 halaman.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'dn-sites',
        target: 'dinas-sites-map',
        route: '/dinas/lokasi-binaan',
        category: 'LOKASI BINAAN',
        title: 'Peta & Direktori Selter Resmi UMKM',
        description:
          'Tambahkan atau perbarui titik Lokasi Binaan menggunakan peta click-to-pin beserta fasilitas dan kategori dagangan yang didukung.',
        placement: 'bottom',
        padding: 8,
      },
      {
        id: 'dn-bell',
        target: 'dinas-header-bell',
        category: 'NOTIFIKASI',
        title: 'Antrean Validasi Real-Time',
        description:
          'Pantau laporan terbaru yang menunggu verifikasi Dinas UMKM langsung dari header tanpa perlu meninggalkan halaman kerja Anda.',
        placement: 'bottom',
        padding: 8,
      },
    ],
  },
};
