const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const angka = new Intl.NumberFormat('id-ID');
const rp = (n) => 'Rp ' + angka.format(Math.round(n));
const tglJkt = new Intl.DateTimeFormat('sv', { timeZone: 'Asia/Jakarta' });
// Kelompokkan sekali per data, supaya tidak menyisir semua transaksi berulang kali
const simpananKelompok = new WeakMap();
function kelompok(daftar) {
  let m = simpananKelompok.get(daftar);
  if (!m) {
    m = new Map();
    for (const x of daftar) {
      const k = x.nis + '|' + x.kode_pos;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    simpananKelompok.set(daftar, m);
  }
  return m;
}
let token = localStorage.token,
  D = JSON.parse(localStorage.data || 'null'),
  hal = 'Dashboard',
  nis = '',
  ref = '',
  kw = '',
  terakhir = '';

function toast(t) {
  $('#toast').textContent = t;
  $('#toast').hidden = false;
  setTimeout(() => ($('#toast').hidden = true), 4000);
}
async function api(body) {
  if (!API.startsWith('https://')) throw new Error('URL backend belum diisi di config.js');
  let r;
  try {
    r = await (
      await fetch(API, { method: 'POST', body: JSON.stringify({ token, ...body }) })
    ).json();
  } catch {
    throw new Error('Server tidak dapat dihubungi. Periksa internet dan URL backend.');
  }
  if (!r.ok) {
    if (r.pesan === 'SESI_HABIS') keluar();
    throw new Error(r.pesan);
  }
  if (r.token) localStorage.token = token = r.token;
  D = r.data;
  localStorage.data = JSON.stringify(D);
  return r;
}
function keluar() {
  localStorage.clear();
  token = D = null;
  nis = kw = terakhir = '';
  hal = 'Dashboard';
  tampil();
}

const terapan = (s) =>
  D.pos.filter((p) =>
    p.kode === 'LALU'
      ? +s.tunggakan_lalu > 0
      : s.status === 'Aktif' && String(p.kelas).split(',').includes(s.kelas),
  );
function hitung(s, p) {
  const kini = new Date(),
    bln = kini.getMonth() + 1;
  const berjalan = Math.max(0, Math.min(12, (kini.getFullYear() - D.tahun) * 12 + bln - 6));
  const satuan = p.jenis === 'Bulanan' ? Math.max(0, p.nominal - s.potongan) : +p.nominal;
  const setahun =
    p.kode === 'LALU'
      ? +s.tunggakan_lalu
      : satuan * (p.jenis === 'Bulanan' ? 12 : p.jenis === 'Semester' ? 2 : 1);
  let kali = berjalan;
  if (p.jenis === 'Semester') kali = (berjalan >= 1) + (berjalan >= 7);
  if (p.jenis === 'Sekali') kali = berjalan >= (((+p.bulan_tempo || 7) + 5) % 12) + 1 ? 1 : 0;
  const bayar = (kelompok(D.transaksi).get(s.nis + '|' + p.kode) || [])
    .filter((t) => +(t.tahun || 2026) === D.tahun)
    .reduce((a, t) => a + +t.jumlah, 0);
  const jadwal = jadwalDari(s.nis, p.kode);
  const hariIni = tglJkt.format(kini);
  const tempo = jadwal.length
    ? jumlah(jadwal.filter((a) => a.jatuh_tempo <= hariIni).map((a) => ({ jumlah: a.nominal })))
    : p.kode === 'LALU'
      ? setahun
      : satuan * kali;
  return {
    setahun,
    sisa: Math.max(0, setahun - bayar),
    tunggak: Math.max(0, tempo - bayar),
  };
}
const tunggakan = (s) => terapan(s).reduce((a, p) => a + hitung(s, p).tunggak, 0);
const tabel = (h, b) =>
  `<table><tr>${h.map((x) => `<th>${x}</th>`).join('')}</tr>${b.join('') || `<tr><td colspan="${h.length}">Belum ada data</td></tr>`}</table>`;
const saldoPos = (k) =>
  +(D.pos.find((p) => p.kode === k)?.saldo_awal || 0) +
  D.transaksi.filter((t) => t.kode_pos === k).reduce((a, t) => a + +t.jumlah, 0) -
  D.keluar.filter((t) => t.kode_pos === k).reduce((a, t) => a + +t.jumlah, 0);
const bisaUbah = () => D.user.peran !== 'KEPSEK';

const jumlah = (l) => l.reduce((a, t) => a + +t.jumlah, 0);
const opsiSiswa = () =>
  D.siswa
    .map((s) => `<option value="${esc(s.nis)}">${esc(s.nama)} - ${esc(s.kelas)}</option>`)
    .join('');
const jadwalDari = (id, kode) => kelompok(D.angsuran).get(id + '|' + kode) || [];
let ang = { nis: '', kode: '', baris: [] };
let tempel = '';
let pratinjau = null;
const cekTotal = (target) => {
  const ada = ang.baris.reduce((a, b) => a + +b.nominal, 0);
  return ada === target ? 'Total cocok: ' + rp(ada) : 'Total ' + rp(ada) + ', harus ' + rp(target);
};
const targetAng = () => {
  const s = D.siswa.find((x) => String(x.nis) === ang.nis);
  const p = s && terapan(s).find((x) => x.kode === ang.kode);
  return p ? hitung(s, p).setahun : 0;
};

const HAL = {
  Angsuran() {
    const s = D.siswa.find((x) => String(x.nis) === ang.nis);
    let h = `<div class="c"><select id="angNis"><option value="">Pilih siswa...</option>${D.siswa.map((x) => `<option value="${esc(x.nis)}" ${String(x.nis) === ang.nis ? 'selected' : ''}>${esc(x.nama)} - ${esc(x.kelas)}</option>`).join('')}</select>`;
    if (s)
      h += `<select id="angPos"><option value="">Pilih pos...</option>${terapan(s)
        .map(
          (p) =>
            `<option value="${esc(p.kode)}" ${p.kode === ang.kode ? 'selected' : ''}>${esc(p.nama)}</option>`,
        )
        .join('')}</select>`;
    h += '</div>';
    if (!targetAng() || !bisaUbah()) return h;
    return (
      h +
      `<div class="c"><p>Total setahun: <b>${rp(targetAng())}</b></p><input id="angN" type="number" min="1" max="12" placeholder="Jumlah cicilan"><input id="angTgl" type="date"><button data-ang="buat">Buat jadwal otomatis</button></div>
    <form id="angsuran" class="c">${tabel(
      ['Ke', 'Jatuh tempo', 'Nominal'],
      ang.baris.map(
        (b, i) =>
          `<tr><td>${i + 1}</td><td><input type="date" data-i="${i}" data-k="jatuh_tempo" value="${esc(b.jatuh_tempo)}" required></td><td><input type="number" min="1" data-i="${i}" data-k="nominal" value="${esc(b.nominal)}" required></td></tr>`,
      ),
    )}<p id="angCek">${cekTotal(targetAng())}</p><button class="am">Simpan jadwal</button></form>`
    );
  },
  Tabungan() {
    const saldo = (id) => {
      const l = D.tabungan.filter((t) => String(t.nis) === String(id));
      return (
        jumlah(l.filter((t) => t.jenis === 'Setor')) - jumlah(l.filter((t) => t.jenis === 'Tarik'))
      );
    };
    const form = bisaUbah()
      ? `<form id="tabung" class="c k"><select name="nis" required><option value="">Pilih siswa...</option>${opsiSiswa()}</select><select name="jenis"><option>Setor</option><option>Tarik</option></select><input name="jumlah" type="number" min="1" placeholder="Jumlah" required><button>Simpan</button></form>`
      : '';
    return (
      form +
      `<div class="c"><h3>Saldo</h3>${tabel(
        ['Siswa', 'Saldo'],
        D.siswa.map((s) => `<tr><td>${esc(s.nama)}</td><td>${rp(saldo(s.nis))}</td></tr>`),
      )}</div><div class="c"><h3>Mutasi terakhir</h3>${tabel(
        ['Tanggal', 'NIS', 'Jenis', 'Jumlah'],
        D.tabungan
          .slice(-20)
          .reverse()
          .map(
            (t) =>
              `<tr><td>${esc(t.tanggal)}</td><td>${esc(t.nis)}</td><td>${esc(t.jenis)}</td><td>${rp(t.jumlah)}</td></tr>`,
          ),
      )}</div>`
    );
  },
  Pengeluaran() {
    const form = bisaUbah()
      ? `<form id="keluar" class="c k"><select name="kode_pos">${D.pos.map((p) => `<option value="${esc(p.kode)}">${esc(p.nama)} (saldo ${rp(saldoPos(p.kode))})</option>`).join('')}</select><input name="uraian" placeholder="Uraian" required><input name="jumlah" type="number" min="1" placeholder="Jumlah" required><input name="penerima" placeholder="Penerima"><input name="penyetuju" placeholder="Penyetuju"><button>Simpan</button></form>`
      : '';
    return (
      form +
      `<div class="c">${tabel(
        ['Tanggal', 'Pos', 'Uraian', 'Jumlah'],
        D.keluar
          .slice()
          .reverse()
          .map(
            (t) =>
              `<tr><td>${esc(t.tanggal)}</td><td>${esc(t.kode_pos)}</td><td>${esc(t.uraian)}</td><td>${rp(t.jumlah)}</td></tr>`,
          ),
      )}</div>`
    );
  },
  'Buku Kas'() {
    let saldo = jumlah(D.pos.map((p) => ({ jumlah: p.saldo_awal || 0 })));
    const awal = saldo;
    const baris = [
      ...D.transaksi.map((t) => [t.tanggal, t.no_kwitansi, t.kode_pos, +t.jumlah]),
      ...D.keluar.map((t) => [t.tanggal, t.no_bukti, t.uraian, -t.jumlah]),
    ]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([tgl, no, ket, n]) => {
        saldo += n;
        return `<tr><td>${esc(tgl)}</td><td>${esc(no)}</td><td>${esc(ket)}</td><td>${n > 0 ? rp(n) : ''}</td><td class="merah">${n < 0 ? rp(-n) : ''}</td><td>${rp(saldo)}</td></tr>`;
      });
    return `<div class="c"><button class="noprint" onclick="print()">Cetak / PDF</button><p>Saldo awal: ${rp(awal)}</p>${tabel(['Tanggal', 'Bukti', 'Uraian', 'Masuk', 'Keluar', 'Saldo'], baris)}</div>`;
  },
  Dashboard() {
    const hari = new Date().toLocaleDateString('sv', { timeZone: 'Asia/Jakarta' });
    const jml = (f) => rp(D.transaksi.filter(f).reduce((a, t) => a + +t.jumlah, 0));
    return `<div class="k"><div class="c">Pemasukan hari ini<strong>${jml((t) => t.tanggal === hari)}</strong></div>
    <div class="c">Pemasukan bulan ini<strong>${jml((t) => t.tanggal.startsWith(hari.slice(0, 7)))}</strong></div>
    <div class="c">Total tunggakan<strong class="merah">${rp(D.siswa.reduce((a, s) => a + tunggakan(s), 0))}</strong></div></div>
    <div class="c"><h3>Pembayaran terbaru</h3>${tabel(
      ['Tanggal', 'Kwitansi', 'NIS', 'Jumlah', ''],
      D.transaksi
        .slice(-8)
        .reverse()
        .map(
          (t) =>
            `<tr><td>${esc(t.tanggal)}</td><td>${esc(t.no_kwitansi)}</td><td>${esc(t.nis)}</td><td>${rp(t.jumlah)}</td><td>${D.user.peran === 'ADMIN' ? `<button data-batal="${esc(t.no_kwitansi)}">Batalkan</button>` : ''}</td></tr>`,
        ),
    )}</div>`;
  },
  Pembayaran() {
    const s = D.siswa.find((x) => String(x.nis) === nis);
    let h = `<div class="c noprint"><select id="pilih"><option value="">Pilih siswa...</option>${D.siswa.map((x) => `<option value="${esc(x.nis)}" ${String(x.nis) === nis ? 'selected' : ''}>${esc(x.nama)} - ${esc(x.kelas)} ${esc(x.jurusan)}</option>`).join('')}</select></div>`;
    if (kw) {
      const r = D.transaksi.filter((t) => t.no_kwitansi === kw);
      h += `<div class="c"><h3>SMKS 3 Pasundan Perkasa</h3><p>Kwitansi ${esc(kw)} · ${esc(r[0]?.tanggal)}<br>${esc(s?.nama)} (${esc(nis)})</p>${tabel(
        ['Pos', 'Jumlah'],
        r.map((t) => `<tr><td>${esc(t.kode_pos)}</td><td>${rp(t.jumlah)}</td></tr>`),
      )}<p><b>Total ${rp(r.reduce((a, t) => a + +t.jumlah, 0))}</b></p><button class="noprint" onclick="print()">Cetak / PDF</button></div>`;
    }
    if (s && bisaUbah())
      h += `<form id="bayar" class="c noprint">${tabel(
        ['Pos', 'Tunggakan', 'Sisa setahun', 'Bayar'],
        terapan(s).map((p) => {
          const x = hitung(s, p);
          return `<tr><td>${esc(p.nama)}</td><td class="merah">${rp(x.tunggak)}</td><td>${rp(x.sisa)}</td><td><input type="number" min="0" max="${x.sisa}" name="${esc(p.kode)}"></td></tr>`;
        }),
      )}<select name="_metode"><option>Tunai</option><option>Transfer</option></select><button class="am">Simpan & buat kwitansi</button></form>`;
    return h;
  },
  Siswa() {
    const form = bisaUbah()
      ? `<form id="baru" class="c k"><input name="nis" placeholder="NIS" required><input name="nama" placeholder="Nama" required><select name="kelas"><option>X</option><option>XI</option><option>XII</option></select><select name="jurusan"><option>TKJ</option><option>RPL</option><option>AKL</option><option>OTKP</option><option>TBSM</option></select><input name="wa" placeholder="No. WA (08...)"><input name="potongan" type="number" min="0" placeholder="Potongan SPP"><button>Tambah siswa</button></form>`
      : '';
    const impor = bisaUbah()
      ? `<form id="impor" class="c"><p>Impor: salin sel dari Excel beserta judul kolom (nis, nama, kelas, jurusan, status, wa, potongan), lalu tempel.</p><textarea id="tempel" rows="5" required>${esc(tempel)}</textarea>${pratinjau ? `<p>Akan ditambah ${pratinjau.tambah}, dilewati (NIS sudah ada) ${pratinjau.lewati}, bermasalah ${pratinjau.galat.length}.<br>${pratinjau.galat.slice(0, 10).map(esc).join('<br>')}</p>` : ''}<button>${pratinjau?.tambah ? 'Impor sekarang' : 'Periksa dulu'}</button></form>`
      : '';
    return (
      impor +
      (form +
        `<div class="c"><input id="cari" placeholder="Cari nama atau NIS">${tabel(
          ['NIS', 'Nama', 'Kelas', 'Tunggakan'],
          D.siswa.map(
            (s) =>
              `<tr class="bar"><td>${esc(s.nis)}</td><td>${esc(s.nama)}</td><td>${esc(s.kelas)} ${esc(s.jurusan)}</td><td class="merah">${rp(tunggakan(s))}</td></tr>`,
          ),
        )}</div>`)
    );
  },
  Tunggakan() {
    return `<div class="c">${tabel(
      ['Siswa', 'Kelas', 'Tunggakan', ''],
      D.siswa
        .map((s) => [s, tunggakan(s)])
        .filter((x) => x[1])
        .sort((a, b) => b[1] - a[1])
        .map(([s, n]) => {
          const wa = String(s.wa).replace(/\D/g, '').replace(/^0/, '62');
          const pesan = encodeURIComponent(
            `Yth. Orang tua/wali ${s.nama}, tunggakan sekolah saat ini ${rp(n)}. Terima kasih. - TU SMKS 3 Pasundan Perkasa`,
          );
          return `<tr><td>${esc(s.nama)}</td><td>${esc(s.kelas)} ${esc(s.jurusan)}</td><td class="merah">${rp(n)}</td><td>${wa ? `<a target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${pesan}">Kirim WA</a>` : 'No. WA kosong'}</td></tr>`;
        }),
    )}</div>`;
  },
};

// Ikon menu (SVG garis, tanpa pustaka luar)
const IKON = {
  Dashboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 12h8v9h-8zM3 15h8v6H3z',
  Pembayaran: 'M3 6h18v12H3zM3 10h18M7 15h4',
  Siswa: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5',
  Tunggakan: 'M12 3l10 18H2zM12 10v5M12 18v.01',
  Angsuran: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
  Tabungan: 'M3 7h16v13H3zM3 7l13-4v4M15 13h4',
  Pengeluaran: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  'Buku Kas': 'M5 4h14v17H7a2 2 0 010-4h12M5 19V4',
  Rekap: 'M4 20h16M7 20v-7M12 20V5M17 20v-11',
  Pengaturan: 'M4 7h16M4 17h16M9 4v6M15 14v6',
  keluar: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
};
const ikon = (k) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IKON[k]}"/></svg>`;

function tampil() {
  if (D) {
    D.angsuran ||= [];
    D.users ||= [];
    D.tahun ||= 2026;
    D.tabungan ||= [];
    D.keluar ||= [];
  }
  const masuk = token && D;
  $('#login').hidden = !!masuk;
  $('#app').hidden = !masuk;
  if (!masuk) return;
  $('nav').innerHTML =
    '<b>SPP Pasundan Perkasa</b>' +
    [
      'Dashboard',
      'Pembayaran',
      'Siswa',
      'Tunggakan',
      'Angsuran',
      'Tabungan',
      'Pengeluaran',
      'Buku Kas',
      'Rekap',
      ...(D.user.peran === 'ADMIN' ? ['Pengaturan'] : []),
    ]
      .map((k) => `<button class="${k === hal ? 'on' : ''}" data-h="${k}">${ikon(k)}<span>${k}</span></button>`)
      .join('') +
    `<button data-h="keluar">${ikon('keluar')}<span>Keluar</span></button>`;
  $('main').innerHTML = `<h2 class="noprint">${hal}</h2>` + HAL[hal]();
}
document.onclick = async (e) => {
  // klik bisa mengenai tulisan/ikon di dalam tombol, jadi cari tombolnya
  const sasaran = e.target.closest('[data-h], [data-batal]');
  if (!sasaran) return;
  const no = sasaran.dataset.batal;
  if (no) {
    const alasan = prompt('Batalkan seluruh kwitansi ' + no + '? Tulis alasannya:');
    if (alasan)
      try {
        await api({ aksi: 'batal', no, alasan });
        tampil();
      } catch (err) {
        toast(err.message);
      }
    return;
  }
  const h = sasaran.dataset.h;
  if (h === 'keluar') keluar();
  else if (h) {
    hal = h;
    kw = '';
    tampil();
  }
};
document.onchange = (e) => {
  if (e.target.id === 'pilih') {
    nis = e.target.value;
    kw = '';
    terakhir = '';
    tampil();
  }
};
document.oninput = (e) => {
  if (e.target.id === 'cari')
    document
      .querySelectorAll('.bar')
      .forEach(
        (r) => (r.hidden = !r.textContent.toLowerCase().includes(e.target.value.toLowerCase())),
      );
};
document.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    tombol = f.querySelector('button'),
    v = Object.fromEntries(new FormData(f));
  const tanda = f.id + JSON.stringify(v);
  if (tanda !== terakhir) {
    terakhir = tanda;
    ref = crypto.randomUUID();
  }
  if (
    f.id === 'keluar' &&
    +v.jumlah > saldoPos(v.kode_pos) &&
    !confirm('Melebihi saldo pos. Lanjutkan?')
  )
    return;
  const label = tombol.textContent;
  tombol.disabled = true;
  tombol.textContent = 'Mohon tunggu...';
  try {
    if (f.id === 'login') {
      await api({ aksi: 'login', ...v });
      f.reset();
    }
    if (f.id === 'baru') {
      await api({ aksi: 'siswa', siswa: v });
      toast('Siswa tersimpan');
    }
    if (f.id === 'angsuran') {
      await api({
        aksi: 'angsuran',
        nis: ang.nis,
        kode: ang.kode,
        baris: ang.baris.map((b) => ({ jatuh_tempo: b.jatuh_tempo, nominal: +b.nominal })),
      });
      toast('Jadwal tersimpan');
    }
    if (f.id === 'impor') {
      const [judul, ...isi] = tempel
        .trim()
        .split(/\r?\n/)
        .map((r) => r.split('\t'));
      const kolom = judul.map((k) => k.trim().toLowerCase());
      if (!['nis', 'nama', 'kelas'].every((k) => kolom.includes(k)))
        throw new Error('Baris pertama harus berisi nis, nama, kelas');
      const baris = isi.map((r) => Object.fromEntries(kolom.map((k, i) => [k, r[i]])));
      const coba = !pratinjau?.tambah;
      const { hasil } = await api({ aksi: 'impor', baris, coba });
      pratinjau = coba ? hasil : null;
      if (!coba) {
        tempel = '';
        toast(hasil.tambah + ' siswa diimpor');
      }
    }
    if (f.id === 'bayar') {
      const item = Object.entries(v)
        .filter(([k, n]) => k !== '_metode' && +n > 0)
        .map(([kode, n]) => ({ kode, jumlah: +n }));
      if (!item.length) throw new Error('Isi jumlah bayar');
      kw = (await api({ aksi: 'bayar', nis, item, metode: v._metode, ref })).kwitansi;
      terakhir = '';
      toast('Pembayaran tersimpan');
    }
    if (['tabung', 'keluar', 'potong', 'pos', 'user', 'status', 'tahun', 'wacfg'].includes(f.id)) {
      await api({ aksi: f.id, ...v, ref });
      terakhir = '';
      toast('Tersimpan');
    }
    tombol.textContent = label;
    tampil();
  } catch (err) {
    tombol.textContent = label;
    toast(err.message);
  }
  tombol.disabled = false;
};
const opsi = (l) => l.map((x) => `<option>${x}</option>`).join('');
Object.assign(HAL, {
  Rekap() {
    const baris = (nama, daftar) => {
      const n = daftar.reduce((a, [s, p]) => a + hitung(s, p).tunggak, 0);
      const bayaran = kelompok(D.transaksi);
      const b = daftar.reduce((a, [s, p]) => a + jumlah(bayaran.get(s.nis + '|' + p.kode) || []), 0);
      return `<tr><td>${esc(nama)}</td><td>${rp(b)}</td><td class="merah">${rp(n)}</td></tr>`;
    };
    const semua = D.siswa.flatMap((s) => terapan(s).map((p) => [s, p]));
    return `<div class="c"><h3>Per pos</h3>${tabel(
      ['Pos', 'Terbayar', 'Tunggakan'],
      D.pos.map((p) =>
        baris(
          p.nama,
          semua.filter((x) => x[1].kode === p.kode),
        ),
      ),
    )}</div>
    <div class="c"><h3>Per kelas</h3>${tabel(
      ['Kelas', 'Terbayar', 'Tunggakan'],
      ['X', 'XI', 'XII'].map((k) =>
        baris(
          k,
          semua.filter((x) => x[0].kelas === k),
        ),
      ),
    )}</div>`;
  },
  Pengaturan() {
    return `<form id="pos" class="c k"><h3>Tambah / ubah pos (kode sama = ubah)</h3><input name="kode" placeholder="Kode" required><input name="nama" placeholder="Nama" required><select name="jenis">${opsi(['Bulanan', 'Semester', 'Sekali'])}</select><input name="nominal" type="number" min="1" placeholder="Nominal" required><input name="kelas" value="X,XI,XII" required><input name="bulan_tempo" type="number" min="1" max="12" placeholder="Bulan tempo (Sekali)"><input name="saldo_awal" type="number" placeholder="Saldo awal"><button>Simpan pos</button></form>
    <div class="c">${tabel(
      ['Kode', 'Nama', 'Jenis', 'Nominal', 'Kelas', 'Saldo awal'],
      D.pos.map(
        (p) =>
          `<tr>${[p.kode, p.nama, p.jenis, rp(p.nominal), p.kelas, rp(p.saldo_awal || 0)].map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`,
      ),
    )}</div>
    <form id="user" class="c k"><h3>Pengguna</h3><input name="username" placeholder="Username" required><input name="sandi" type="password" placeholder="Password (kosong = tetap)"><select name="peran">${opsi(['TU', 'KEPSEK', 'ADMIN'])}</select><select name="aktif">${opsi(['YA', 'TIDAK'])}</select><button>Simpan pengguna</button><p>${D.users.map((u) => esc(u.username + ' (' + u.peran + ', ' + u.aktif + ')')).join('<br>')}</p></form>
    <form id="status" class="c k"><h3>Status siswa</h3><select name="nis">${opsiSiswa()}</select><select name="status">${opsi(['Aktif', 'Lulus', 'Keluar'])}</select><button>Ubah status</button></form>`;
  },
});
const halTabungan = HAL.Tabungan;
HAL.Tabungan = () =>
  (bisaUbah()
    ? `<form id="potong" class="c k"><h3>Potong tabungan untuk tagihan</h3><select name="nis">${opsiSiswa()}</select><select name="kode">${D.pos.map((p) => `<option value="${esc(p.kode)}">${esc(p.nama)}</option>`).join('')}</select><input name="jumlah" type="number" min="1" placeholder="Jumlah" required><button>Potong</button></form>`
    : '') + halTabungan();
const halTunggakan = HAL.Tunggakan;
HAL.Tunggakan = () =>
  `<button class="noprint" onclick="cetakSurat()">Cetak surat tagihan</button> ${D.waAda && bisaUbah() ? '<button class="noprint am" onclick="blast()">Kirim WA ke semua penunggak</button>' : ''}<div class="noprint">${halTunggakan()}</div>` +
  D.siswa
    .filter(tunggakan)
    .map(
      (s) =>
        `<div class="surat"><h3>SMKS 3 Pasundan Perkasa</h3><p class="nomor"></p><p>Yth. Orang tua/wali dari ${esc(s.nama)} (${esc(s.kelas)} ${esc(s.jurusan)})</p><p>Berikut tagihan sekolah yang belum dibayar:</p>${tabel(
          ['Pos', 'Jumlah'],
          terapan(s)
            .filter((p) => hitung(s, p).tunggak)
            .map((p) => `<tr><td>${esc(p.nama)}</td><td>${rp(hitung(s, p).tunggak)}</td></tr>`),
        )}<p><b>Total ${rp(tunggakan(s))}</b></p><p>Mohon diselesaikan di bagian Tata Usaha.</p><p>Hormat kami,<br><br><br>Tata Usaha</p></div>`,
    )
    .join('');

async function cetakSurat() {
  try {
    const { hasil } = await api({ aksi: 'surat', jumlah: D.siswa.filter(tunggakan).length });
    tampil();
    const kini = new Date();
    document.querySelectorAll('.nomor').forEach((el, i) => {
      el.textContent = `Nomor: ${String(hasil + i).padStart(3, '0')}/TU-SPP/${kini.getMonth() + 1}/${kini.getFullYear()}`;
    });
    print();
  } catch (err) {
    toast(err.message);
  }
}
async function blast() {
  const pesan = D.siswa.filter(tunggakan).map((s) => ({
    wa: s.wa,
    pesan: `Yth. Orang tua/wali ${s.nama}, tunggakan sekolah saat ini ${rp(tunggakan(s))}. - TU SMKS 3 Pasundan Perkasa`,
  }));
  if (!confirm('Kirim WA ke ' + pesan.length + ' wali?')) return;
  try {
    await api({ aksi: 'blast', pesan });
    toast('Pesan masuk antrean dan dikirim bertahap');
  } catch (err) {
    toast(err.message);
  }
}
const halAtur = HAL.Pengaturan;
HAL.Pengaturan = () =>
  halAtur() +
  `<form id="wacfg" class="c"><h3>WA otomatis (Fonnte) - ${D.waAda ? 'aktif' : 'belum aktif'}</h3><input name="fonnte" type="password" placeholder="Token Fonnte (kosongkan untuk mematikan)"><button>Simpan token</button></form>
  <form id="tahun" class="c"><h3>Tutup tahun ajaran ${D.tahun}/${D.tahun + 1}</h3><p>Kelas naik, XII menjadi Lulus, tunggakan dibawa, angsuran dikosongkan. Spreadsheet dicadangkan otomatis.</p><input name="konfirmasi" placeholder="Ketik: TUTUP ${D.tahun}" required><button>Tutup tahun</button></form>`;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
tampil();
if (token)
  api({ aksi: 'boot' })
    .then(() => {
      if (!document.activeElement.matches('input,select')) tampil();
    })
    .catch((err) => toast(err.message));

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'tempel') {
    tempel = t.value;
    pratinjau = null;
    t.form.querySelector('button').textContent = 'Periksa dulu';
  }
  if (t.dataset.k) {
    ang.baris[t.dataset.i][t.dataset.k] = t.value;
    $('#angCek').textContent = cekTotal(targetAng());
  }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id !== 'angNis' && t.id !== 'angPos') return;
  ang = t.id === 'angNis' ? { nis: t.value, kode: '', baris: [] } : { ...ang, kode: t.value };
  ang.baris = jadwalDari(ang.nis, ang.kode).map((b) => ({
    jatuh_tempo: b.jatuh_tempo,
    nominal: b.nominal,
  }));
  tampil();
});
document.addEventListener('click', (e) => {
  if (e.target.dataset.ang !== 'buat') return;
  const n = Math.floor(+$('#angN').value),
    awal = $('#angTgl').value;
  if (!(n >= 1 && n <= 12) || !awal) return toast('Isi jumlah cicilan (1-12) dan tanggal pertama');
  const [y, m, d] = awal.split('-').map(Number),
    total = targetAng(),
    rata = Math.floor(total / n);
  ang.baris = Array.from({ length: n }, (_, i) => {
    const akhir = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
    const tgl = new Date(Date.UTC(y, m - 1 + i, Math.min(d, akhir)));
    return {
      jatuh_tempo: tgl.toISOString().slice(0, 10),
      nominal: i === n - 1 ? total - rata * (n - 1) : rata,
    };
  });
  tampil();
});

// Sembunyikan / tampilkan menu; pilihan diingat di perangkat ini
function aturMenu(sembunyi) {
  $('#app').classList.toggle('tutup', sembunyi);
  $('#tombolMenu').setAttribute('aria-expanded', String(!sembunyi));
  localStorage.menuTutup = sembunyi ? '1' : '';
}
$('#tombolMenu').addEventListener('click', () => aturMenu(!$('#app').classList.contains('tutup')));
aturMenu(localStorage.menuTutup === '1');
