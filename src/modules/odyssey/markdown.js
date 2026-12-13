// Render balasan agent: markdown -> HTML (marked) + highlight blok kode (highlight.js, bahasa yang relevan saja) + sanitasi (DOMPurify).
// Balasan AI adalah teks tak tepercaya, jadi HTML hasil render SELALU disanitasi sebelum dipasang.
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import sql from 'highlight.js/lib/languages/sql';
import bash from 'highlight.js/lib/languages/bash';
import xml from 'highlight.js/lib/languages/xml';
import python from 'highlight.js/lib/languages/python';
import 'highlight.js/styles/atom-one-dark.css';

hljs.registerLanguage('javascript', javascript); hljs.registerLanguage('js', javascript);
hljs.registerLanguage('json', json); hljs.registerLanguage('sql', sql); hljs.registerLanguage('bash', bash);
hljs.registerLanguage('xml', xml); hljs.registerLanguage('html', xml); hljs.registerLanguage('python', python);

// breaks:true -> baris tunggal tetap ganti baris (replyLines), sama seperti perilaku lama
marked.setOptions({ breaks: true, gfm: true });

function highlightCode(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  tpl.content.querySelectorAll('pre code').forEach((block) => { try { hljs.highlightElement(block); } catch { /* abaikan */ } });
  return tpl.innerHTML;
}

export function renderMarkdown(raw) {
  try {
    const clean = DOMPurify.sanitize(marked.parse(raw || ''), { USE_PROFILES: { html: true } });
    return highlightCode(clean);
  } catch { return null; } // pemanggil jatuh ke teks biasa
}
