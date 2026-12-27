(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MarkdownLite = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Renders safe, clean Markdown (headings, fenced code, inline code, bold, lists) without external deps.
   */
  function render(markdown) {
    const codeBlocks = [];
    const withPlaceholders = String(markdown || '').replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(`<pre class="md-pre"><code>${escHtml(code.trimEnd())}</code></pre>`);
      return `__CODE_BLOCK_${idx}__`;
    });

    const lines = escHtml(withPlaceholders).split(/\r?\n/);
    const out = [];
    let inUl = false;

    const closeList = () => {
      if (inUl) { out.push('</ul>'); inUl = false; }
    };

    const inlineFmt = (txt) => txt
      .replace(/`([^`]+)`/g, '<code class="md-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (/^__CODE_BLOCK_(\d+)__$/.test(line)) {
        closeList();
        const idx = Number(line.match(/^__CODE_BLOCK_(\d+)__$/)[1]);
        out.push(codeBlocks[idx]);
        continue;
      }
      if (!line) {
        closeList();
        continue;
      }
      const hMatch = line.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) {
        closeList();
        out.push(`<div class="md-h">${inlineFmt(hMatch[1])}</div>`);
        continue;
      }
      const liMatch = line.match(/^[-*•]\s+(.+)$/) || line.match(/^\d+\.\s+(.+)$/);
      if (liMatch) {
        if (!inUl) { out.push('<ul class="md-ul">'); inUl = true; }
        out.push(`<li>${inlineFmt(liMatch[1])}</li>`);
        continue;
      }
      closeList();
      out.push(`<p class="md-p">${inlineFmt(line)}</p>`);
    }
    closeList();
    return out.join('');
  }

  return { render };
}));
