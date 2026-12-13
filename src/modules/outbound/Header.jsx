import { useModuleUi } from '../../shared/components/ModuleLayout.jsx';
import { formatDateTimeShort } from './data.js';

// Header: menu, judul, tema, filter journey, lompat section, import Excel + info import terakhir.
// (Tombol "Download Gambar" laporan tidak dibawa dari versi lama.)
export default function Header({ t, dark, onToggleDark, journey, onJourney, section, onJump, onImportFile, fileName, meta, onOpenLog }) {
  const { toggleSidebar } = useModuleUi();

  let infoText, infoTitle = '', infoCls = 'text-amber-300';
  if (meta && meta.importedAt) {
    const d = new Date(meta.importedAt);
    const ageMin = (Date.now() - d.getTime()) / 60000;
    const who = String(meta.importedBy || '-').split('@')[0];
    infoText = '🕒 ' + formatDateTimeShort(d) + ' · ' + who;
    infoTitle = 'Terakhir import: ' + d.toLocaleString('id-ID') + ' oleh ' + (meta.importedBy || '-');
    if (ageMin > 180) infoCls = 'text-rose-300';
  } else infoText = 'Belum ada import';

  return (
    <header className="bg-black text-white shadow-lg flex-shrink-0 z-30">
      <div className="max-w-full mx-auto px-3 py-2 flex justify-between items-center gap-2">
        <div className="flex items-center space-x-3">
          <button type="button" onClick={toggleSidebar} className="hover:bg-white/10 p-1.5 rounded-lg transition text-white focus:outline-none border border-white/10" title={t('ob.header.openMenu')}>
            <i className="fa-solid fa-bars text-lg" />
          </button>
          <div className="p-1.5 bg-white/10 rounded-lg backdrop-blur-sm border border-white/15"><i className="fa-solid fa-truck-fast text-xl text-white" /></div>
          <div>
            <h1 className="text-sm md:text-base font-black tracking-tight uppercase leading-none">{t('ob.header.title')}</h1>
            <p className="text-[9px] text-white/80 font-medium opacity-90 mt-0.5">{t('ob.header.subtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={onToggleDark} title={t('ob.header.themeSwitch')}
            className="bg-black/20 hover:bg-black/30 text-white font-semibold px-2.5 py-1 rounded-lg text-[11px] transition flex items-center gap-1.5 border border-white/20 shadow-sm">
            <i className={dark ? 'fa-solid fa-sun text-amber-300' : 'fa-solid fa-moon'} />
            <span>{t(dark ? 'ob.header.themeLight' : 'ob.header.themeDark')}</span>
          </button>

          <div className="flex items-center bg-black/20 px-2.5 py-1 rounded-lg border border-white/20 text-white text-[11px] shadow-sm">
            <span className="mr-1.5 font-semibold text-white/80">{t('ob.header.journeyLabel')}</span>
            <select value={journey} onChange={(e) => onJourney(e.target.value)} className="bg-transparent text-white focus:outline-none cursor-pointer font-bold">
              <option value="ALL" className="text-slate-800">{t('ob.header.journeyAll')}</option>
              <option value="Forward" className="text-slate-800">{t('ob.header.journeyForward')}</option>
              <option value="Return" className="text-slate-800">{t('ob.header.journeyReturn')}</option>
            </select>
          </div>

          <div className="hidden sm:flex items-center gap-0.5 bg-white/10 p-0.5 rounded-lg border border-white/20 backdrop-blur-sm">
            <button type="button" onClick={() => onJump('aging')} className={'jump-btn' + (section === 'aging' ? ' active' : '')}>{t('ob.jump.aging')}</button>
            <button type="button" onClick={() => onJump('occupancy')} className={'jump-btn' + (section === 'occupancy' ? ' active' : '')}>{t('ob.jump.occupancy')}</button>
          </div>

          <div className="flex items-center space-x-1.5 bg-black/25 p-1 rounded-lg border border-white/20">
            <label htmlFor="obExcelFile" className="cursor-pointer bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold px-2.5 py-0.5 rounded text-[11px] transition shadow-sm">
              <i className="fa-solid fa-file-import" /> <span>{t('ob.header.import')}</span>
            </label>
            <input type="file" id="obExcelFile" accept=".xlsx, .xls, .csv" className="hidden"
              onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onImportFile(f); }} />
            <button type="button" onClick={onOpenLog} title="Klik untuk lihat riwayat import" className="flex flex-col items-start leading-tight text-left max-w-[200px] cursor-pointer">
              <span className="text-[10px] text-white/80 font-mono truncate max-w-full" title={fileName || ''}>{fileName || t('ob.header.sampleData')}</span>
              <span className={'text-[9px] font-mono truncate max-w-full ' + infoCls} title={infoTitle}>{infoText}</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
