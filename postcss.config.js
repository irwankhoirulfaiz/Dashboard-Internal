import tailwindcss from 'tailwindcss';
import prefixer from 'postcss-prefix-selector';

// CSS lama ditulis dengan selector global (body, html, :root, *, html.dark ...). Di dalam satu SPA itu akan
// saling bentrok antar modul, jadi tiap file di-scope otomatis ke wrapper-nya:
//   styles/shared-module.css     -> .mod-frame            (sidebar, papan saran, hamburger)
//   modules/<nama>/*.css         -> .mod-<nama>           (CSS khusus modul)
// Selector "akar" (html/body/:root/*) dipetakan ke wrapper modul. Untuk modul yang punya mode gelap
// (kelas .dark di wrapper-nya), "html.dark X" / ".dark X" jadi ".mod-<nama>.dark X".
function scoped(prefix, includeFiles, { darkOnWrapper = false } = {}) {
  const wrapper = prefix.replace(/^\./, '');
  return prefixer({
    prefix,
    includeFiles,
    transform(pfx, selector, prefixed) {
      let s = selector.trim();
      if (s.startsWith(pfx)) return s; // sudah memakai wrapper (mis. varian dark Tailwind)
      if (darkOnWrapper) {
        const m = /^(?:html)?\.dark(?![\w-])(.*)$/.exec(s);
        if (m) return `${pfx}.dark${m[1]}`;
      }
      if (/^:root\[/.test(s)) return pfx + s.slice(5);                    // :root[data-theme="dark"] .x -> .mod-x[data-theme="dark"] .x
      if (/^\[data-theme/.test(s)) return pfx + s;                         // [data-theme="dark"] .x -> .mod-x[data-theme="dark"] .x
      if (/^(:root|html|body|:host)$/.test(s)) return pfx;
      if (s === '*') return `${pfx} *`;
      if (/^(html|body)[\s.]/.test(s)) return s.replace(/^(html|body)/, pfx);
      if (/^(::before|::after|::backdrop|::file-selector-button)$/.test(s)) return `${pfx} ${s}`;
      return prefixed;
    },
  });
}

export default {
  plugins: [
    tailwindcss('./tailwind.config.js'),
    scoped('.mod-frame', [/styles[\/]shared-module\.css$/]),
    scoped('.mod-inbound', [/modules[\/]inbound[\/].*\.css$/]),
    scoped('.mod-frame.mod-ic-frame', [/modules[\/]inventory-control[\/]frame\.css$/]),
    scoped('.mod-inventory-control', [/modules[\/]inventory-control[\/](?!frame\.css).*\.css$/]),
    scoped('.mod-frame.mod-rt-frame', [/modules[\/]rest-time[\/]frame\.css$/]),
    scoped('.mod-rest-time', [/modules[\/]rest-time[\/](?!frame\.css).*\.css$/]),
    scoped('.mod-frame.mod-ob-frame', [/modules[\/]outbound[\/]frame\.css$/]),
    scoped('.mod-outbound', [/modules[\/]outbound[\/](?!frame\.css).*\.css$/], { darkOnWrapper: true }),
    scoped('.mod-odyssey', [/modules[\/]odyssey[\/].*\.css$/]),
    scoped('.mod-performance-bagger', [/modules[\/]performance-bagger[\/].*\.css$/], { darkOnWrapper: true }),
  ],
};
