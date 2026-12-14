import tailwindcss from 'tailwindcss';
import prefixer from 'postcss-prefix-selector';

function scoped(prefix, includeFiles, { darkOnWrapper = false } = {}) {
  const wrapper = prefix.replace(/^\./, '');
  return prefixer({
    prefix,
    includeFiles,
    transform(pfx, selector, prefixed) {
      let s = selector.trim();
      if (s.startsWith(pfx)) return s;
      if (darkOnWrapper) {
        const m = /^(?:html)?\.dark(?![\w-])(.*)$/.exec(s);
        if (m) return `${pfx}.dark${m[1]}`;
      }
      if (/^:root\[/.test(s)) return pfx + s.slice(5);
      if (/^\[data-theme/.test(s)) return pfx + s;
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
