// Perfect Green Theme PDF Table Extractor Frontend
// NO MERGING, PERFECT BOUNDARIES, BEAUTIFUL GREEN DESIGN

window.addEventListener('DOMContentLoaded', () => {
  // PDF.js worker setup
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.10.377/pdf.worker.min.js';

  // DOM references
  const fileInput = document.getElementById('file-input');
  const fileList = document.getElementById('file-list');
  const removePdfBtn = document.getElementById('remove-pdf-btn');
  const prevBtn = document.getElementById('prev-page-btn');
  const nextBtn = document.getElementById('next-page-btn');
  const clearSnipBtn = document.getElementById('clear-snip-btn');
  const snipBtn = document.getElementById('snip-btn');
  const downloadBtn = document.getElementById('download-btn');
  const clearBtn = document.getElementById('clear-btn');
  const resetTableBtn = document.getElementById('reset-table-btn');
  const pageInfo = document.getElementById('page-info');
  const loadingContainer = document.getElementById('loading-container');
  const loadingMessage = document.getElementById('loading-message');
  const progressFill = document.getElementById('progress-fill');
  const progressText = document.getElementById('progress-text');
  const previewTable = document.getElementById('preview-table');
  const debugEl = document.getElementById('boundaries-value');
  const totalRowsEl = document.getElementById('total-rows');
  const headerSection = document.getElementById('header-section');
  const layoutSelect = document.getElementById('layout-select');
  const backendUrl = "http://127.0.0.1:5001";
  
  // Simple logger for frontend
  const logger = {
    info: (msg) => console.log(`[INFO] ${msg}`),
    error: (msg) => console.error(`[ERROR] ${msg}`),
    debug: (msg) => console.debug(`[DEBUG] ${msg}`)
  };

  // ── DEBUG HELPERS ──
  // call these from DevTools Console after drawing your manual grid
  window._perfectGridLines = () => gridLines;      // returns your manual handle offsets
  window._perfectTempCanvas = () => tempCanvas;     // returns the snip canvas

  // Initialize Perfect Green Theme
  function initializePerfectGreenTheme() {
    // Update method descriptions for perfect extraction
    const simpleCard = document.querySelector('input[value="simple"]').parentNode.querySelector('.method-card');
    const gridCard = document.querySelector('input[value="grid"]').parentNode.querySelector('.method-card');
    
    if (simpleCard) {
      simpleCard.querySelector('h4').textContent = 'Perfect Auto-Detect';
      simpleCard.querySelector('p').textContent = 'Perfect boundary detection with ZERO merging. Each cell captured independently.';
    }
    
    if (gridCard) {
      gridCard.querySelector('h4').textContent = 'Perfect Manual Control';
      gridCard.querySelector('p').textContent = 'Draw precise boundaries with perfect enforcement. Zero content crossing.';
    }
  }

  // Initialize theme
  initializePerfectGreenTheme();

  // ABSOLUTE ZERO merging policy - completely disabled
  function absolutelyNoMerging(rows) {
    // This function does ABSOLUTELY NOTHING - preserves original structure
    // NO DATE DETECTION, NO DESCRIPTION MERGING, NO PROCESSING
    return rows;
  }

  // ABSOLUTE minimal cell processing - preserve everything
  function absoluteMinimalProcessing(cellText) {
    if (!cellText || typeof cellText !== 'string') return '';
    
    // ABSOLUTE ZERO processing - preserve exactly as extracted
    // NO OCR FIXES, NO MERCHANT NAME FIXES, NO DATE/DESCRIPTION LOGIC
    return cellText.trim();
  }

// Scotia Credit Card processing

function groupScotiaCC(rows) {
  console.log('🏦 Grouping Scotia CC rows:', rows.length);
  const txns = [];
  let i = 0;

  while (i < rows.length) {
    const cells = rows[i].map(c => (c||'').trim());

    // skip headers & blank
    if (
      cells.some(c => /date|transaction description|debits|credits/i.test(c)) ||
      !cells.some(c => c)
    ) {
      i++;
      continue;
    }

    // totals row
    // totals row
    if (cells.some(c => /current period/i.test(c))) {
      const raw = cells.find(c => /totals:/i.test(c)) || '';
      const num   = (raw.match(/([\d,]+\.\d{2})/)  ||[])[1] || '';
      // **grab the 4th column directly** (or fallback to regex)
      const cred  = (cells[3] && cells[3].match(/[\d,]+\.\d{2}/) ? cells[3] 
                    : (cells.find(c=>/\d+\.\d{2}/) || '')
                   ).replace('$','');
      txns.push(['', 'Current period totals', num, cred]);
      i++;
      continue;
    }


    // date row?
    const dateCell = cells.find(c => /^[A-Za-z]{3}\.?\s*\d{1,2},?\s*\d{4}/.test(c));
    if (dateCell) {
      const date = dateCell.replace(/^'/, '');

      // look backwards for merchant + amount
      let desc = '';
      let debit = '';
      for (let k = i-1; k >= 0 && k >= i-3; k--) {
        const b = rows[k].map(c=>(c||'').trim());
        // merchant = all-caps words
        const m = b.find(x=>/^[A-Z][A-Z\s&'’\-]+$/.test(x) && x.length>2);
        if (m) desc = m;
        // amount
        const d = b.find(x=>/^\d+,\d{3}\.\d{2}$/.test(x) || /^\d+\.\d{2}$/.test(x));
        if (d) debit = d;
      }

      // look forward one row for card number
      let card = '';
      if (i+1 < rows.length) {
        const f = rows[i+1].map(c=>(c||'').trim());
        card = f.find(x=>/\*{4}/.test(x)) || '';
      }
      if (card) desc = desc + (desc? ' '+card : card);

      txns.push([date, desc.trim(), debit, '']);
    }

    i++;
  }

  console.log('🎯 Grouped pending:', txns);
  return txns;
}

  // Perfect Progress System
  function showProgress(message = 'Perfect boundary processing…') {
    loadingContainer.style.display = 'flex';
    loadingMessage.textContent = message;
    loadingMessage.style.color = '#238a53';
    loadingMessage.style.fontWeight = '600';
    progressFill.style.width = '0%';
    progressFill.style.background = 'linear-gradient(90deg, #2cac68, #238a53)';
    progressText.textContent = '0%';
    progressText.style.color = '#238a53';
  }

  function updateProgress(pct, message) {
    const clampedPct = Math.max(0, Math.min(100, pct));
    progressFill.style.width = `${clampedPct}%`;
    progressText.textContent = `${clampedPct}%`;
    if (message) {
      loadingMessage.textContent = message;
      loadingMessage.style.color = '#238a53';
    }
  }

  function hideProgress() {
    setTimeout(() => {
      loadingContainer.style.display = 'none';
    }, 500);
  }

  // Main Application State
  const canvas = document.getElementById('pdf-canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const snipBox = document.getElementById('snip-box');
  const container = document.querySelector('.canvas-wrapper');
  container.style.position = 'relative';

  const headersCtr = document.getElementById('header-inputs');
  const headerPreviewText = document.getElementById('header-preview-text');

  let pdfDocs = [];
  let pages = [];
  let currentIdx = 0;
  const scale = 1.5;

  let tempCanvas = null;
  let isSnipping = false;
  let startX = 0, startY = 0;
  let gridLines = [];
  let snipBoxFixed = false;

  let allExtractedRows = [];
  let currentPageRows = [];

  // Method Selection with Perfect Green Updates
  const methodRadios = document.querySelectorAll('input[name="extraction-method"]');
  methodRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      const isGridMode = radio.value === 'grid';
      headerSection.style.display = isGridMode ? 'block' : 'none';
      
      if (isGridMode) {
        snipBtn.innerHTML = '<i class="fas fa-th"></i> Perfect Manual Boundaries';
        snipBtn.style.background = 'linear-gradient(135deg, #2cac68, #238a53)';
      } else {
        snipBtn.innerHTML = '<i class="fas fa-magic"></i> Perfect Bank Statement Detection';
        snipBtn.style.background = 'linear-gradient(135deg, #2cac68, #238a53)';
      }
      
      clearSnipAndGrid();
      tempCanvas = null;
      currentPageRows = [];
      renderPerfectTable();
    });
  });

  function getSelectedMethod() {
    const sel = document.querySelector('input[name="extraction-method"]:checked');
    return sel ? sel.value : 'simple';
  }

  // Header Management with Perfect Theme
  function updateHeaderPreview() {
    const vals = Array.from(headersCtr.querySelectorAll('.header-input'))
      .map(i => i.value.trim())
      .filter(v => v);
    headerPreviewText.textContent = vals.join(' | ');
    headerPreviewText.style.color = '#238a53';
    headerPreviewText.style.fontWeight = '600';
  }

  headersCtr.querySelectorAll('.header-input')
    .forEach(i => i.addEventListener('input', updateHeaderPreview));

  window.addHeaderColumn = () => {
    const idx = headersCtr.children.length + 1;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'header-input';
    inp.placeholder = `Column ${idx}`;
    inp.style.borderColor = '#2cac68';
    inp.style.background = '#f0fdf4';
    inp.addEventListener('input', updateHeaderPreview);
    headersCtr.appendChild(inp);
    updateHeaderPreview();
    resetGridByHeaderCount();
  };

  window.removeHeaderColumn = () => {
    if (headersCtr.children.length > 1) {
      headersCtr.removeChild(headersCtr.lastElementChild);
      updateHeaderPreview();
      resetGridByHeaderCount();
    }
  };

  // PDF Management
  function clearTable() {
    while (previewTable.firstChild) previewTable.removeChild(previewTable.firstChild);
  }

  function updateRowCount() {
    totalRowsEl.textContent = allExtractedRows.length + currentPageRows.length;
    totalRowsEl.style.color = '#238a53';
    totalRowsEl.style.fontWeight = '600';
  }

  function resetAll() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pdfDocs = [];
    pages = [];
    currentIdx = 0;
    clearTable();
    clearSnipAndGrid();
    fileList.innerHTML = '';
    pageInfo.textContent = '';
    debugEl.textContent = 'No boundaries set';
    tempCanvas = null;
    allExtractedRows = [];
    currentPageRows = [];
    updateRowCount();
  }

  function clearSnipAndGrid() {
    snipBox.style.display = 'none';
    snipBox.style.boxShadow = '';
    snipBoxFixed = false;
    snipBox.classList.remove('fixed');
    clearGridLines();
    gridLines = [];
    debugEl.textContent = 'No boundaries set';
    debugEl.style.color = '#6b7280';
    // DON'T clear tempCanvas here - preserve the selection!
  }

  function buildPages() {
    pages = [];
    pdfDocs.forEach(({ doc, name }) => {
      for (let i = 1; i <= doc.numPages; i++) {
        pages.push({ doc, docName: name, pageNum: i });
      }
    });
  }

  function updatePageInfo() {
    if (!pages.length) {
      pageInfo.textContent = '';
      return;
    }
    const { docName, pageNum } = pages[currentIdx];
    const total = pages.filter(p => p.docName === docName).length;
    pageInfo.textContent = `${docName} – Page ${pageNum} of ${total} [PERFECT]`;
    pageInfo.style.color = '#238a53';
    pageInfo.style.fontWeight = '600';
  }

  async function renderPage(idx) {
    currentIdx = idx;
    const { doc, pageNum } = pages[idx];
    const page = await doc.getPage(pageNum);
    const vp = page.getViewport({ scale, rotation: page.rotate });
    canvas.width = vp.width;
    canvas.height = vp.height;
    await page.render({ canvasContext: ctx, viewport: vp }).promise;

    tempCanvas = null;
    // ✅ FIX: Don't clear currentPageRows for Scotia Credit - let data accumulate
    // Only clear if NOT Scotia Credit
    const layoutKey = layoutSelect.value;
    if (layoutKey !== 'Scotia-CC') {
      currentPageRows = [];
    }
    updatePageInfo();
    renderPerfectTable();
  }

  // File Handling with Perfect Green Theme
// File Handling with Perfect Green Theme
async function processFiles(files) {
  if (!files.length) return;

  // Build a set of already-loaded file signatures (name+size)
  const seen = new Set(pdfDocs.map(f => f.name + (f.size || '')));

  // Filter to only brand-new PDFs
  const toLoad = files.filter(f =>
    f.type === 'application/pdf' &&
    !seen.has(f.name + f.size)
  );
  if (!toLoad.length) {
    hideProgress();
    return;  // nothing new to add
  }

  showProgress('Loading additional PDFs for perfect extraction…');

  for (let i = 0; i < toLoad.length; i++) {
    const f = toLoad[i];

    updateProgress(
      Math.round((i / toLoad.length) * 50),
      `Loading ${f.name} [PERFECT]…`
    );

    try {
      const buf = await f.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: buf }).promise;
      // preserve the File size so we can dedupe next time
      pdfDocs.push({ doc, name: f.name, size: f.size });
    } catch (err) {
      console.error('Error loading PDF:', err);
    }
  }

  if (!pdfDocs.length) {
    hideProgress();
    alert('No valid PDFs loaded.');
    return;
  }

  updateProgress(100, 'PDFs loaded – Ready for perfect extraction!');
  buildPages();
  renderFileList();
  await renderPage(0);
  hideProgress();

  // reset file-input so the same file can be re-selected later if needed
  fileInput.value = '';
}


  // Enhanced drag and drop with green theme
  const uploadBox = document.querySelector('.upload-box');
  if (uploadBox) {
    uploadBox.addEventListener('dragover', e => {
      e.preventDefault();
      uploadBox.style.borderColor = '#2cac68';
      uploadBox.style.background = '#f0fdf4';
    });
    uploadBox.addEventListener('dragleave', () => {
      uploadBox.style.borderColor = '#d1d5db';
      uploadBox.style.background = '#f9fafb';
    });
    uploadBox.addEventListener('drop', async e => {
      e.preventDefault();
      uploadBox.style.borderColor = '#d1d5db';
      uploadBox.style.background = '#f9fafb';
      await processFiles(Array.from(e.dataTransfer.files));
    });
  }

  fileInput.addEventListener('change', e => processFiles(Array.from(e.target.files)));

  function renderFileList() {
    fileList.innerHTML = '';

    pdfDocs.forEach((f, i) => {
      const li = document.createElement('li');
      li.className = 'file-item';
      li.dataset.index = i;
      li.innerHTML = `
        <span>
          <i class="fas fa-file-pdf" style="color:#2cac68; margin-right:8px;"></i>${f.name}
          <small style="color:#238a53; font-weight:600;">[PERFECT]</small>
        </span>
        <button class="btn btn-danger btn-sm remove-file-btn">
          Remove
        </button>
      `;

      li.querySelector('.remove-file-btn').onclick = e => {
        e.stopPropagation();
        pdfDocs.splice(i, 1);
        buildPages();
        if (pdfDocs.length) {
          currentIdx = 0;
          renderPage(0);
        } else {
          resetAll();
        }
        renderFileList();
      };

      li.draggable = true;
      fileList.appendChild(li);
    });
    // Inside your renderFileList(), at the very end add:
    enableDragReorder();
  }
function enableDragReorder() {
  let dragSrcIndex = null;

  function handleDragStart(e) {
    dragSrcIndex = Number(this.dataset.index);
    e.dataTransfer.effectAllowed = 'move';
    // required for Firefox
    e.dataTransfer.setData('text/plain', '');
    this.classList.add('dragging');
  }

  function handleDragOver(e) {
    e.preventDefault();             // allow drop
    this.classList.add('over');
  }

  function handleDragLeave() {
    this.classList.remove('over');
  }

  function handleDrop(e) {
    e.stopPropagation();            // stop default handling
    this.classList.remove('over');

    const targetIndex = Number(this.dataset.index);
    if (dragSrcIndex !== targetIndex) {
      const [moved] = pdfDocs.splice(dragSrcIndex, 1);
      pdfDocs.splice(targetIndex, 0, moved);
      renderFileList();             
      buildPages();                 // ← rebuild the pages[] from pdfDocs
      currentIdx = 0;               // ← reset to first page (or keep the same index)
      renderPage(currentIdx);       // ← re-render viewer with the new order
    }
    return false;
  }

  function handleDragEnd() {
    fileList.querySelectorAll('.file-item')
      .forEach(item => item.classList.remove('dragging', 'over'));
  }

  fileList.querySelectorAll('.file-item').forEach(item => {
    item.setAttribute('draggable', 'true');
    item.addEventListener('dragstart', handleDragStart);
    item.addEventListener('dragover',  handleDragOver);
    item.addEventListener('dragleave', handleDragLeave);
    item.addEventListener('drop',      handleDrop);
    item.addEventListener('dragend',   handleDragEnd);
  });
}


  // Navigation
  prevBtn.addEventListener('click', () => {
    commitCurrentPageData();
    if (currentIdx > 0) renderPage(currentIdx - 1);
  });

  nextBtn.addEventListener('click', () => {
    commitCurrentPageData();
    if (currentIdx < pages.length - 1) renderPage(currentIdx + 1);
  });

  removePdfBtn.addEventListener('click', () => {
    fileInput.value = '';
    resetAll();
  });

  clearSnipBtn.addEventListener('click', () => {
    clearSnipAndGrid();
    tempCanvas = null;
  });

  resetTableBtn.addEventListener('click', () => {
    allExtractedRows = [];
    currentPageRows = [];
    clearTable();
    updateRowCount();
    renderPerfectTable();
  });

  // Perfect Green Selection Drawing
  canvas.addEventListener('mousedown', e => {
    const rect = canvas.getBoundingClientRect();
    startX = e.clientX - rect.left;
    startY = e.clientY - rect.top;

    Object.assign(snipBox.style, {
      left: `${startX}px`,
      top: `${startY}px`,
      width: '0px',
      height: '0px',
      display: 'block',
      border: '2px solid #2cac68',
      background: 'rgba(16, 185, 129, 0.1)',
      boxShadow: '0 0 0 1px rgba(16, 185, 129, 0.3)'
    });

    snipBox.classList.remove('fixed');
    snipBoxFixed = false;
    isSnipping = true;
    clearGridLines();
  });

  canvas.addEventListener('mousemove', e => {
    if (!isSnipping) return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;

    snipBox.style.left = `${Math.min(x, startX)}px`;
    snipBox.style.top = `${Math.min(y, startY)}px`;
    snipBox.style.width = `${Math.abs(x - startX)}px`;
    snipBox.style.height = `${Math.abs(y - startY)}px`;
  });

  canvas.addEventListener('mouseup', () => {
    isSnipping = false;

    // read the drawn box
    const sx = parseInt(snipBox.style.left, 10) || 0;
    const sy = parseInt(snipBox.style.top, 10) || 0;
    const sw = parseInt(snipBox.style.width, 10) || 0;
    const sh = parseInt(snipBox.style.height, 10) || 0;
    if (!sw || !sh) {
      alert('Draw a valid area for perfect boundary enforcement.');
      return;
    }

    // copy into tempCanvas (with willReadFrequently to avoid warnings)
    const imgData = ctx.getImageData(sx, sy, sw, sh);
    tempCanvas = document.createElement('canvas');
    tempCanvas.width = sw;
    tempCanvas.height = sh;
    const tctx = tempCanvas.getContext('2d', { willReadFrequently: true });
    tctx.putImageData(imgData, 0, 0);

    window.tempCanvas = tempCanvas;

    if (getSelectedMethod() === 'grid') {
      // on first snip build equal-column grid, thereafter respect manual drags
      if (!snipBoxFixed) {
        resetGridByHeaderCount();
      }
      // always redraw your green handles at gridLines
      drawPerfectGrid();
    }
  });

  // Perfect Green Grid System
  function clearGridLines() {
    container.querySelectorAll('.grid-line').forEach(e => e.remove());
  }

  /** draw faint grey guides at auto-detected column splits **/
  function drawSuggestedGuides() {
    // remove any old guides
    container.querySelectorAll('.guide-line').forEach(n => n.remove());

    // auto-detect once for suggestions
    const suggestionCols = detectPerfectColumns(tempCanvas);  // [0, x1, x2, ..., width]
    const bx = parseInt(snipBox.style.left, 10);
    const bh = parseInt(snipBox.style.height, 10);

    suggestionCols.forEach((absX, i) => {
      // skip the very left (0) and right (width) edges
      if (i === 0 || i === suggestionCols.length - 1) return;
      const g = document.createElement('div');
      g.className = 'guide-line';
      g.style.left = `${bx + absX}px`;
      g.style.top = snipBox.style.top;
      g.style.height = `${bh}px`;
      container.appendChild(g);
    });
  }

  function drawPerfectGrid() {
    clearGridLines();

    const bx = parseInt(snipBox.style.left, 10) || 0;
    const sw = parseInt(snipBox.style.width, 10) || 0;
    const bh = parseInt(snipBox.style.height, 10) || 0;

    gridLines.forEach((off, i) => {
      const ln = document.createElement('div');
      ln.className = 'grid-line perfect-green';
      ln.style.left = `${bx + off}px`;
      ln.style.top = snipBox.style.top;
      ln.style.height = `${bh}px`;
      ln.style.background = 'linear-gradient(to bottom, #2cac68, #238a53)';
      ln.style.width = '3px';
      ln.style.boxShadow = '0 0 8px rgba(16, 185, 129, 0.5)';
      ln.style.zIndex = '1000';
      ln.setAttribute('title', 'PERFECT BOUNDARY: Zero content crossing allowed');
      container.appendChild(ln);

      let origX = bx + off;

      ln.addEventListener('mousedown', ev => {
        ev.preventDefault();
        // once you start dragging a handle, lock the grid so it never resets
        snipBoxFixed = true;
        snipBox.classList.add('fixed');

        const startMouseX = ev.clientX;

        // highlight dragged handle
        ln.style.background = 'linear-gradient(to bottom, #238a53, #047857)';
        ln.style.width = '4px';
        ln.style.boxShadow = '0 0 12px rgba(16, 185, 129, 0.8)';

        // full-screen overlay to capture mouse movements
        const overlay = document.createElement('div');
        overlay.style.cssText = `
          position: fixed; inset: 0; z-index: 9999;
          cursor: col-resize; background: rgba(16,185,129,0.1);
        `;
        document.body.appendChild(overlay);

        function onDrag(e2) {
          const dx = e2.clientX - startMouseX;
          let nx = Math.max(bx, Math.min(bx + sw, origX + dx));

          // optional: snap-to-other-handles within 5px
          document.querySelectorAll('.grid-line').forEach(g => {
            const gx = parseInt(g.style.left, 10);
            if (Math.abs(nx - gx) <= 5) nx = gx;
          });

          ln.style.left = `${nx}px`;
          gridLines[i] = nx - bx;
          updatePerfectDebug();
        }

        function onDragEnd() {
          // restore handle style
          ln.style.background = 'linear-gradient(to bottom, #2cac68, #238a53)';
          ln.style.width = '3px';
          ln.style.boxShadow = '0 0 8px rgba(16, 185, 129, 0.5)';

          document.body.removeChild(overlay);
          overlay.removeEventListener('mousemove', onDrag);
          overlay.removeEventListener('mouseup', onDragEnd);
        }

        overlay.addEventListener('mousemove', onDrag);
        overlay.addEventListener('mouseup', onDragEnd);
      });
    });
  }

  function updatePerfectDebug() {
    if (!tempCanvas) {
      debugEl.textContent = 'No boundaries set';
      debugEl.style.color = '#6b7280';
      return;
    }
    const arr = [
      0,
      ...gridLines.map(x => +(x / tempCanvas.width).toFixed(3)).sort((a, b) => a - b),
      1
    ];
    debugEl.textContent = `Perfect boundaries: ${JSON.stringify(arr)}`;
    debugEl.style.color = '#238a53';
    debugEl.style.fontWeight = '500';
  }

  function detectPerfectColumns(cnv) {
    const w = cnv.width, h = cnv.height;
    const data = cnv.getContext('2d').getImageData(0, 0, w, h).data;

    // Count "dark" pixels in each column
    const dark = Array(w).fill(0);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const i = 4 * (y * w + x);
        if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) {
          dark[x]++;
        }
      }
    }

    // Find runs of "mostly white" columns
    const white = dark.map(v => v <= 2);
    const runs = [];
    let st = 0, val = white[0];
    for (let x = 1; x < w; x++) {
      if (white[x] !== val) {
        runs.push({ val, xs: [st, x - 1] });
        st = x;
        val = white[x];
      }
    }
    runs.push({ val, xs: [st, w - 1] });

    // Filter: allow very narrow gutters (e.g. >= 2px wide)
    const splits = runs
      .filter(r =>
        r.val &&
        r.xs[0] > 5 &&
        r.xs[1] < w - 5 &&
        (r.xs[1] - r.xs[0]) >= 2     // new: allow every gutter ≥2px
      )
      .map(r => Math.floor((r.xs[0] + r.xs[1]) / 2));

    // Fallback to equal-width if nothing detected
    if (!splits.length) {
      const headerCount = headersCtr.querySelectorAll('.header-input').length;
      const step = Math.floor(w / headerCount);
      const result = [0];
      for (let i = 1; i < headerCount; i++) result.push(step * i);
      result.push(w);
      return result;
    }

    // Always include 0 and w
    return [0, ...splits, w];
  }

  // Expose for console debugging
  window.detectPerfectColumns = detectPerfectColumns;

  function resetGridByHeaderCount() {
    if (!tempCanvas) return;

    const n = headersCtr.querySelectorAll('.header-input').length;
    const w = tempCanvas.width;
    const step = w / n;

    gridLines = [];
    for (let i = 1; i < n; i++) gridLines.push(Math.floor(step * i));

    updatePerfectDebug();
    drawPerfectGrid();
  }

  snipBtn.addEventListener('click', async () => {
    if (!tempCanvas) {
      alert('Please select an area to establish perfect boundaries.');
      return;
    }
    const method = getSelectedMethod();
    showProgress('Extracting this snip…');

    if (method === 'simple') {
      await performPerfectAutoExtraction();
    } else {
      await performPerfectGridExtraction();
    }

    commitCurrentPageData();
    renderPerfectTable();
    hideProgress();
  });

// UPDATED: Perfect Auto Extraction Function - With Enhanced Debugging
async function performPerfectAutoExtraction() {
    showProgress('Loading perfect boundaries…');
    updateProgress(25, 'Reading your custom column spacing…');

    const layoutKey = layoutSelect.value;
    if (!layoutKey) {
        hideProgress();
        return alert('Please select a Statement Type first.');
    }

    // 🔍 DEBUG: Show what we're sending
    console.log('🔍 EXTRACTION DEBUG START');
    console.log('=========================');
    console.log(`📋 Layout Key: "${layoutKey}"`);
    console.log(`📏 Selected Canvas: ${tempCanvas.width}x${tempCanvas.height} pixels`);

    updateProgress(50, 'Sending to server for processing');

    const blob = await new Promise(res => tempCanvas.toBlob(res));
    const form = new FormData();
    form.append('image', blob);
    form.append('layout_key', layoutKey);

    let res;
    try {
        res = await fetch(`${backendUrl}/extract-table`, {
            method: 'POST',
            body: form
        });
    } catch (err) {
        hideProgress();
        logger.error('Backend connection failed:', err);
        return alert('Cannot reach backend server. Make sure server.py is running on port 5001.');
    }

    updateProgress(75, 'Server processing completed…');

    const data = await res.json();
    if (data.error) {
        hideProgress();
        logger.error('Server error:', data.error);
        return alert(`Server Error: ${data.error}`);
    }

    if (!data.rows || !Array.isArray(data.rows)) {
        hideProgress();
        logger.error('Invalid server response - no rows:', data);
        return alert('Server did not return valid table data');
    }

    updateProgress(90, 'Perfect boundaries applied…');

    // Store the extraction result for debugging
    window.lastExtractionResult = data;

    // 🔍 DEBUG: Show detailed extraction results
    console.log('📊 EXTRACTION RESULTS:');
    console.log('======================');
    console.log(`🎯 Boundaries Used: ${JSON.stringify(data.boundaries)}`);
    console.log(`📝 Total Rows: ${data.rows.length}`);
    console.log(`🏦 Layout: ${data.layout || layoutKey}`);
    console.log(`⚙️  Method: ${data.method || 'unknown'}`);
    
    // Show first 3 rows in detail
    console.log('\n📋 FIRST 3 ROWS EXTRACTED:');
    data.rows.slice(0, 3).forEach((row, i) => {
        console.log(`Row ${i + 1}: [${row.map(cell => `"${cell}"`).join(', ')}]`);
    });
    
    // Analyze column data distribution
    console.log('\n🔬 COLUMN ANALYSIS:');
    if (data.rows.length > 0) {
        const numCols = Math.max(...data.rows.map(r => r.length));
        for (let col = 0; col < numCols; col++) {
            const colData = data.rows.map(r => r[col] || '').filter(cell => cell.trim());
            const nonEmpty = colData.length;
            const sample = colData.slice(0, 3).map(s => `"${s}"`).join(', ');
            console.log(`  Column ${col + 1}: ${nonEmpty} non-empty cells. Sample: ${sample}`);
        }
    }
    
    // Check for common issues
    console.log('\n⚠️  ISSUE DETECTION:');
    const hasEmptyCols = data.rows.some(row => row.some((cell, i) => i > 0 && !cell?.trim()));
    const hasMergedData = data.rows.some(row => row.some(cell => 
        cell && (cell.includes('PAYMENT') || /\d+\.\d+.*[A-Z]/.test(cell))
    ));
    console.log(`❌ Empty middle columns: ${hasEmptyCols}`);
    console.log(`🔀 Merged data detected: ${hasMergedData}`);
    
    if (hasEmptyCols) {
        console.log('💡 TIP: Try adjusting boundaries or selecting a larger area');
    }
    if (hasMergedData) {
        console.log('💡 TIP: Data might need better column separation');
    }
    // Server has already processed the rows - use them directly
    let finalRows = data.rows;

    if (data.layout === 'scotia-cc') {
      // only run the credit-card grouper on the credit-card layouts
      finalRows = groupScotiaCC(finalRows);
      console.log('after grouping, rows =', finalRows.length);
    }

    // for any other layout (including scotia-bank), leave finalRows untouched
    currentPageRows = finalRows;

    updateProgress(100, 'Extraction complete!');

    // Enhanced logging
    logger.info(`Extracted ${currentPageRows.length} rows using "${layoutKey}"`);
    logger.info(`Server processing: ${data.mode_description || 'Applied'}`);
    logger.info(`Method: ${data.method || 'server_processed'}`);

    // Show extraction details
    logger.info(`Used boundaries: ${JSON.stringify(data.boundaries)}`);

    console.log('🔍 EXTRACTION DEBUG END');
    console.log('=======================\n');

    renderPerfectTable();
    updateRowCount();
}
  // ── GRID extractor (used by both manual and auto) ──
  async function performPerfectGridExtraction() {
    updateProgress(25, 'Preparing ABSOLUTE grid boundaries…');

    // 1) turn gridLines into normalized bounds array
    const normalized = gridLines
      .map(x => x / tempCanvas.width)
      .sort((a, b) => a - b);
    const bounds = [0, ...normalized, 1];

    // 2) send image + bounds to server
    const blob = await new Promise(res => tempCanvas.toBlob(res));
    const formData = new FormData();
    formData.append('image', blob);
    formData.append('boundaries_x', JSON.stringify(bounds));

    updateProgress(50, 'Extracting with ABSOLUTE grid enforcement…');
    const res = await fetch(`${backendUrl}/extract-table`, {
      method: 'POST',
      body: formData
    });
    updateProgress(75, 'Applying ABSOLUTE boundary rules…');

    // 3) read back the rows
    const data = await res.json();
    if (data.error) {
      throw new Error(data.error);
    }
    
    const { rows } = data;
    if (!rows?.length) throw new Error('No content found within boundaries.');

    // 4) minimal cleaning + render
    currentPageRows = rows.map(row =>
      row.map(cell => absoluteMinimalProcessing(cell || ''))
    );
    renderPerfectTable();
    updateRowCount();
  }

  // Perfect Green Table Rendering
  function renderPerfectTable() {
    clearTable();

    const method = getSelectedMethod();
    
    if (method === 'simple') {
      // combine every page you've extracted so far
      const rowsToRender = [...allExtractedRows, ...currentPageRows];
      rowsToRender.forEach((row, rowIndex) => {
        const tr = document.createElement('tr');
        if (rowIndex === 0) {
          tr.style.backgroundColor = '#f0fdf4';
          tr.style.fontWeight = '600';
        }
        row.forEach((cell, cellIndex) => {
          const td = document.createElement('td');
          td.textContent = cell || '';
          td.style.border = '1px solid #d1d5db';
          td.style.padding = '12px';
          if (cellIndex > 0) td.style.borderLeft = '2px solid #2cac68';
          
          // Perfect green hover effects
          td.addEventListener('mouseenter', () => {
            td.style.backgroundColor = '#f0fdf4';
            td.style.boxShadow = 'inset 0 0 0 1px #2cac68';
          });
          
          td.addEventListener('mouseleave', () => {
            td.style.backgroundColor = '';
            td.style.boxShadow = '';
          });
          
          tr.appendChild(td);
        });
        previewTable.appendChild(tr);
      });
    } else {
      // Manual grid mode
      const hdrs = Array.from(headersCtr.querySelectorAll('.header-input'))
        .map(i => i.value.trim());

      // Header row
      const hr = document.createElement('tr');
      hdrs.forEach((h, index) => {
        const th = document.createElement('th');
        th.textContent = h;
        th.style.fontWeight = '600';
        th.style.backgroundColor = '#f0fdf4';
        th.style.border = '2px solid #2cac68';
        th.style.padding = '12px';
        if (index > 0) {
          th.style.borderLeft = '3px solid #2cac68';
        }
        hr.appendChild(th);
      });
      previewTable.appendChild(hr);

      // Data rows
      const rowsToRender = [...allExtractedRows, ...currentPageRows];
      rowsToRender.forEach(r => {
        const tr = document.createElement('tr');
        
        for (let i = 0; i < hdrs.length; i++) {
          const td = document.createElement('td');
          td.textContent = i < r.length ? (r[i] || '') : '';
          td.style.border = '1px solid #d1d5db';
          td.style.padding = '12px';
          
          if (i > 0) {
            td.style.borderLeft = '2px solid #2cac68';
          }
          
          // Perfect green hover effects
          td.addEventListener('mouseenter', () => {
            td.style.backgroundColor = '#f0fdf4';
            td.style.boxShadow = 'inset 0 0 0 1px #2cac68';
          });
          
          td.addEventListener('mouseleave', () => {
            td.style.backgroundColor = '';
            td.style.boxShadow = '';
          });
          
          tr.appendChild(td);
        }
        
        previewTable.appendChild(tr);
      });
    }
      makeTableAutoSaveEditable();
      showEditingTipsOnce();
  }

  // Add this function to make table cells editable
// AUTO-SAVE EDITABLE TABLE - ADD THIS AFTER renderPerfectTable()
function makeTableAutoSaveEditable() {
  const cells = previewTable.querySelectorAll('td');
  
  cells.forEach((td) => {
    td.contentEditable = true;
    td.style.cursor = 'text';
    
    // Focus styling
    td.addEventListener('focus', () => {
      td.style.backgroundColor = '#ecfdf5';
      td.style.boxShadow = 'inset 0 0 0 2px #2cac68';
      td.style.outline = 'none';
      
      // Select all text
      const range = document.createRange();
      range.selectNodeContents(td);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    
    // ✅ AUTO-SAVE ON EVERY CHANGE
    td.addEventListener('input', () => {
      autoSaveTableChanges();  // Save immediately on any change
    });
    
    td.addEventListener('blur', () => {
      td.style.backgroundColor = '';
      td.style.boxShadow = '';
      autoSaveTableChanges();  // Save when leaving cell
    });
    
    // Navigation
    td.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        td.blur(); // Trigger save
        const row = td.parentNode;
        const nextRow = row.nextElementSibling;
        const cellIndex = Array.from(row.children).indexOf(td);
        
        if (nextRow && nextRow.children[cellIndex]) {
          nextRow.children[cellIndex].focus();
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        td.blur(); // Trigger save
        const nextCell = e.shiftKey ? td.previousElementSibling : td.nextElementSibling;
        if (nextCell) {
          nextCell.focus();
        }
      }
    });
  });
}

// ✅ REAL AUTO-SAVE FUNCTION
function autoSaveTableChanges() {
  const rows = Array.from(previewTable.querySelectorAll('tr'));
  const updatedData = [];
  
  rows.forEach((tr) => {
    const cells = Array.from(tr.querySelectorAll('td'));
    if (cells.length > 0) {
      const rowData = cells.map(cell => cell.textContent.trim());
      updatedData.push(rowData);
    }
  });
  
  // ✅ SAVE BACK TO ACTUAL DATA ARRAYS
  if (updatedData.length > 0) {
    // Split between committed and current page data
    const totalCommitted = allExtractedRows.length;
    
    if (updatedData.length > totalCommitted) {
      // Update current page rows
      currentPageRows = updatedData.slice(totalCommitted);
    }
    
    // Update committed rows if any
    for (let i = 0; i < Math.min(totalCommitted, updatedData.length); i++) {
      allExtractedRows[i] = updatedData[i];
    }
    
    console.log('✅ Auto-saved table changes');
  }
}

// ✅ UPDATE YOUR renderPerfectTable FUNCTION - ADD THIS AT THE END:
// Add these 2 lines at the very end of renderPerfectTable():
/*
makeTableAutoSaveEditable();
showEditingTipsOnce();
*/

function showEditingTipsOnce() {
  if (previewTable.children.length > 0) {
    // Show the editing tips
    const editingTips = document.querySelector('.editing-tips');
    if (editingTips) {
      editingTips.style.display = 'block';
    }
    
    // Show notification once per session
    if (!window.editNotificationShown) {
      window.editNotificationShown = true;
      
      const notification = document.createElement('div');
      notification.style.cssText = `
        position: fixed; top: 100px; right: 20px;
        background: linear-gradient(135deg, #2cac68, #238a53);
        color: white; padding: 16px 20px; border-radius: 8px;
        max-width: 300px; z-index: 10000;
        box-shadow: 0 4px 12px rgba(44, 172, 104, 0.3);
      `;
      
      notification.innerHTML = `
        <div style="font-weight: 600; margin-bottom: 8px;">
          📝 AUTO-SAVE EDITABLE TABLE!
        </div>
        <div style="font-size: 12px; line-height: 1.4;">
          • Click any cell to edit<br>
          • Changes save automatically<br>
          • Enter/Tab to navigate<br>
          • Download exports your edits
        </div>
        <button onclick="this.parentNode.remove()" style="
          position: absolute; top: 8px; right: 8px;
          background: none; border: none; color: white; 
          font-size: 16px; cursor: pointer; opacity: 0.7;
        ">×</button>
      `;
      
      document.body.appendChild(notification);
      setTimeout(() => notification.remove(), 8000);
    }
  }
}

  function commitCurrentPageData() {
    if (currentPageRows.length) {
      allExtractedRows.push(...currentPageRows);
      currentPageRows = [];
      updateRowCount();
    }
  }

  // Export with Perfect Green Notation
// REPLACE your existing download button event listener with this:
  downloadBtn.addEventListener('click', () => {
    // Force final save before export
    autoSaveTableChanges();
    
    // Get all data (committed + current page)
    const allData = [...allExtractedRows, ...currentPageRows];
    
    if (!allData.length) {
      alert('No data to export.');
      return;
    }

    // Create CSV with auto-saved edits
    const csvRows = allData.map(row => 
      row.map(cell => `"${(cell || '').replace(/"/g, '""')}"`)
        .join(',')
    ).join('\n');

    const metadata = [
      '# AUTO-SAVE EDITABLE TABLE EXPORT',
      '# All manual edits automatically saved',
      `# Exported: ${new Date().toLocaleString()}`,
      ''
    ].join('\n');

    const csv = metadata + '\n' + csvRows;
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `auto_saved_table_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    
    console.log('✅ Exported auto-saved table with all edits!');
  });

  clearBtn.addEventListener('click', () => {
    currentPageRows = [];
    clearTable();
    renderPerfectTable();
    updateRowCount();
  });

  // Initialize
  updateRowCount();
});

// Enhanced Interactive Boundary Finder
window.BoundaryFinder = {
  
  splits: [],
  canvas: null,
  container: null,
  isActive: false,
  
  // Initialize the boundary finder
  init() {
    console.log('🎯 INTERACTIVE BOUNDARY FINDER');
    console.log('================================');
    console.log('📋 Commands:');
    console.log('  BoundaryFinder.start() - Start drawing boundaries');
    console.log('  BoundaryFinder.test() - Test current boundaries');
    console.log('  BoundaryFinder.testBoth() - Test both strict & flexible modes');
    console.log('  BoundaryFinder.clear() - Clear all boundaries');
    console.log('  BoundaryFinder.export(name) - Export to JSON format');
    console.log('  BoundaryFinder.showCurrent() - Show current boundaries');
    console.log('  BoundaryFinder.selectLargerArea() - Tips for better selection');
    console.log('  BoundaryFinder.debugSelection() - Debug what\'s in selected area');
    
    this.canvas = document.getElementById('pdf-canvas');
    this.container = document.querySelector('.canvas-wrapper');
    
    if (!this.canvas) {
      console.error('❌ PDF canvas not found. Load a PDF first!');
      return false;
    }
    
    console.log(`📏 Canvas ready: ${this.canvas.width} x ${this.canvas.height} pixels`);
    return true;
  },
  
  // Start boundary drawing mode
  start() {
    if (!this.canvas) {
      console.log('❌ Run BoundaryFinder.init() first!');
      return;
    }
    
    this.isActive = true;
    this.splits = [0]; // Always start with 0
    this.clearVisualLines();
    
    console.log('🖱️  BOUNDARY DRAWING MODE ACTIVE');
    console.log('================================');
    console.log('📝 Instructions:');
    console.log('   1. Click on the PDF to add column boundaries');
    console.log('   2. Click BoundaryFinder.test() to test extraction');
    console.log('   3. Click BoundaryFinder.testBoth() to compare modes');
    console.log('   4. Click BoundaryFinder.export("BankName") when perfect');
    
    // Add click listener
    this.clickHandler = (e) => this.handleClick(e);
    this.canvas.addEventListener('click', this.clickHandler);
    this.canvas.style.cursor = 'crosshair';
    
    // Show visual indicator
    this.showActiveIndicator();
  },
  
  // Handle canvas clicks to add boundaries
  handleClick(e) {
    if (!this.isActive) return;
    
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    
    this.addBoundary(x);
  },
  
  // Add a boundary at X position
  addBoundary(x) {
    const canvasWidth = this.canvas.width;
    
    // Validate position
    if (x < 10 || x > canvasWidth - 10) {
      console.log(`❌ Boundary ${x} too close to edges`);
      return;
    }
    
    // Check for nearby boundaries
    const tolerance = 15;
    const existing = this.splits.find(split => Math.abs(split - x) < tolerance);
    if (existing) {
      console.log(`❌ Boundary already exists near ${x} (existing: ${existing})`);
      return;
    }
    
    // Add boundary
    this.splits.push(x);
    this.splits.sort((a, b) => a - b);
    
    // Ensure end boundary
    if (!this.splits.includes(canvasWidth)) {
      this.splits.push(canvasWidth);
    }
    
    console.log(`✅ Added boundary at ${x}px`);
    this.showCurrent();
    this.drawVisualLine(x);
  },
  
  // Show current boundaries
  showCurrent() {
    if (!this.canvas || this.splits.length < 2) {
      console.log('❌ Need at least 2 boundaries (start and end)');
      return;
    }
    
    const canvasWidth = this.canvas.width;
    const normalized = this.splits.map(x => +(x / canvasWidth).toFixed(3));
    
    console.log('📏 CURRENT BOUNDARIES:');
    console.log('======================');
    console.log(`Pixels: [${this.splits.join(', ')}]`);
    console.log(`Normalized: [${normalized.join(', ')}]`);
    
    console.log('\n📊 COLUMN PREVIEW:');
    for (let i = 0; i < this.splits.length - 1; i++) {
      const start = this.splits[i];
      const end = this.splits[i + 1];
      const width = end - start;
      const percentage = ((width / canvasWidth) * 100).toFixed(1);
      console.log(`  Column ${i + 1}: ${start}px → ${end}px (${width}px wide, ${percentage}%)`);
    }
    
    return { pixels: this.splits, normalized };
  },
  
  // Enhanced debugging - show more details about extraction
  async test() {
    const boundaries = this.showCurrent();
    if (!boundaries || !window.tempCanvas) {
      console.log('❌ Need boundaries and a selected area. Draw boundaries and select an area first!');
      return;
    }
    
    console.log('\n🧪 TESTING BOUNDARIES...');
    console.log('========================');
    console.log(`📏 Selected area: ${window.tempCanvas.width}x${window.tempCanvas.height} pixels`);
    
    const blob = await new Promise(res => window.tempCanvas.toBlob(res));
    const form = new FormData();
    form.append('image', blob);
    form.append('boundaries_x', JSON.stringify(boundaries.normalized));
    
    try {
      const res = await fetch('http://localhost:5001/extract-table', {
        method: 'POST',
        body: form
      });
      
      const data = await res.json();
      
      if (data.error) {
        console.log('❌ Error:', data.error);
        return;
      }
      
      console.log('✅ EXTRACTION SUCCESSFUL!');
      console.log(`📊 Mode: ${data.method || 'Unknown'}`);
      console.log(`📝 Total rows: ${data.total_rows || data.rows?.length || 0}`);
      console.log(`📋 Mode description: ${data.mode_description || 'N/A'}`);
      
      console.log('\n📋 EXTRACTED DATA:');
      console.log('==================');
      
      if (!data.rows || data.rows.length === 0) {
        console.log('❌ No rows extracted! The selected area might be too small or contain no text.');
        console.log('💡 Try selecting a larger area that includes actual transaction data.');
        return;
      }
      
      data.rows.forEach((row, i) => {
        console.log(`Row ${i + 1}: [${row.map(cell => `"${cell}"`).join(', ')}]`);
      });
      
      // Analysis of extraction quality
      console.log('\n🔍 EXTRACTION ANALYSIS:');
      console.log('=======================');
      const nonEmptyRows = data.rows.filter(row => row.some(cell => cell.trim()));
      const avgCellsPerRow = nonEmptyRows.length > 0 ? 
        nonEmptyRows.reduce((sum, row) => sum + row.filter(cell => cell.trim()).length, 0) / nonEmptyRows.length : 0;
      
      console.log(`📊 Non-empty rows: ${nonEmptyRows.length}/${data.rows.length}`);
      console.log(`📊 Average cells per row: ${avgCellsPerRow.toFixed(1)}`);
      
      if (avgCellsPerRow < 2) {
        console.log('⚠️ Low data density - you might have selected headers only or a partial area');
        console.log('💡 Try selecting a larger area that includes more transaction rows');
      }
      
      // Check for typical bank statement patterns
      const hasDatePattern = data.rows.some(row => 
        row.some(cell => /\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}|\d{2}-\d{2}-\d{4}/.test(cell))
      );
      const hasAmountPattern = data.rows.some(row =>
        row.some(cell => /\$[\d,]+\.\d{2}|[\d,]+\.\d{2}/.test(cell))
      );
      
      console.log(`📅 Contains dates: ${hasDatePattern ? '✅' : '❌'}`);
      console.log(`💰 Contains amounts: ${hasAmountPattern ? '✅' : '❌'}`);
      
      if (!hasDatePattern && !hasAmountPattern) {
        console.log('⚠️ No typical bank statement data detected');
        console.log('💡 Make sure you selected an area with actual transaction data, not just headers');
      }
      
      console.log('\n🎯 QUICK ACTIONS:');
      console.log('  BoundaryFinder.testBoth() - Compare with strict mode');
      console.log('  BoundaryFinder.export("BankName") - Save these boundaries');
      console.log('  BoundaryFinder.addBoundary(x) - Add more boundaries');
      console.log('  BoundaryFinder.selectLargerArea() - Tips for better selection');
      
      return data;
      
    } catch (err) {
      console.log('❌ Connection error:', err.message);
      console.log('💡 Make sure server.py is running on port 5001');
    }
  },
  
  // Test both strict and flexible modes
  async testBoth() {
    const boundaries = this.showCurrent();
    if (!boundaries || !window.tempCanvas) {
      console.log('❌ Need boundaries and selected area first!');
      return;
    }
    
    console.log('\n🔬 COMPARING EXTRACTION MODES...');
    console.log('=================================');
    
    const blob = await new Promise(res => window.tempCanvas.toBlob(res));
    
    // Test manual (flexible) mode
    console.log('🎨 Testing MANUAL (Flexible) Mode:');
    const flexForm = new FormData();
    flexForm.append('image', blob);
    flexForm.append('boundaries_x', JSON.stringify(boundaries.normalized));
    
    try {
      const flexRes = await fetch('http://localhost:5001/extract-table', {
        method: 'POST', 
        body: flexForm
      });
      const flexData = await flexRes.json();
      
      if (flexData.error) {
        console.log('  ❌ Flexible mode error:', flexData.error);
      } else {
        console.log(`  ✅ Flexible: ${flexData.total_rows} rows, allows content spanning`);
        console.log('  📝 Sample row:', flexData.rows[0] || 'No data');
      }
      
      // Test preset (strict) mode - we'll use a generic preset
      console.log('\n🏦 Testing PRESET (Strict) Mode:');
      const strictForm = new FormData();
      strictForm.append('image', blob);
      strictForm.append('layout_key', 'Scotia-Bank-Statement'); // Use as example
      
      const strictRes = await fetch('http://localhost:5001/extract-table', {
        method: 'POST',
        body: strictForm
      });
      const strictData = await strictRes.json();
      
      if (strictData.error) {
        console.log('  ❌ Strict mode error:', strictData.error);
      } else {
        console.log(`  ✅ Strict: ${strictData.total_rows} rows, strict column assignment`);
        console.log('  📝 Sample row:', strictData.rows[0] || 'No data');
      }
      
      console.log('\n📊 COMPARISON COMPLETE');
      console.log('======================');
      console.log('🎨 Flexible Mode: Good for complex layouts, allows natural content flow');
      console.log('🏦 Strict Mode: Good for bank statements, perfect column separation');
      
      return { flexible: flexData, strict: strictData };
      
    } catch (err) {
      console.log('❌ Error:', err.message);
    }
  },
  
  // Export boundaries to JSON format
  export(bankName = 'Custom-Layout') {
    const boundaries = this.showCurrent();
    if (!boundaries) return;
    
    const jsonLine = `"${bankName}": [${boundaries.normalized.join(', ')}],`;
    
    console.log('\n📄 EXPORT TO JSON:');
    console.log('==================');
    console.log('Add this line to your column_presets.json:');
    console.log('');
    console.log(jsonLine);
    console.log('');
    console.log('🎯 Your perfect boundaries:');
    console.log(`[${boundaries.normalized.join(', ')}]`);
    
    // Copy to clipboard
    if (navigator.clipboard) {
      navigator.clipboard.writeText(jsonLine)
        .then(() => console.log('✅ Copied to clipboard!'))
        .catch(() => console.log('📋 Copy manually'));
    }
    
    return { name: bankName, boundaries: boundaries.normalized };
  },
  
  // Clear all boundaries
  clear() {
    this.splits = [];
    this.clearVisualLines();
    this.hideActiveIndicator();
    console.log('🧹 Cleared all boundaries');
  },
  
  // Stop boundary mode
  stop() {
    this.isActive = false;
    
    if (this.canvas && this.clickHandler) {
      this.canvas.removeEventListener('click', this.clickHandler);
      this.canvas.style.cursor = '';
    }
    
    this.hideActiveIndicator();
    console.log('⏹️  Boundary drawing stopped');
  },
  
  // Visual helpers
  drawVisualLine(x) {
    if (!this.container) return;
    
    const line = document.createElement('div');
    line.className = 'boundary-line';
    line.style.cssText = `
      position: absolute;
      left: ${x}px;
      top: 0;
      width: 3px;
      height: 100%;
      background: linear-gradient(to bottom, #ff6b35, #f7931e);
      z-index: 1000;
      pointer-events: none;
      box-shadow: 0 0 8px rgba(255, 107, 53, 0.6);
      border-radius: 2px;
    `;
    line.setAttribute('data-boundary-x', x);
    
    this.container.appendChild(line);
  },
  
  clearVisualLines() {
    if (this.container) {
      // Only remove boundary lines, preserve the selection canvas
      this.container.querySelectorAll('.boundary-line').forEach(line => line.remove());
      // Don't clear the snip box or tempCanvas!
    }
  },
  
  showActiveIndicator() {
    this.hideActiveIndicator();
    
    const indicator = document.createElement('div');
    indicator.id = 'boundary-finder-active';
    indicator.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: linear-gradient(135deg, #ff6b35, #f7931e);
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      font-family: monospace;
      font-size: 14px;
      font-weight: bold;
      z-index: 10000;
      box-shadow: 0 4px 12px rgba(255, 107, 53, 0.3);
      animation: pulse 2s infinite;
    `;
    indicator.innerHTML = `
      🎯 BOUNDARY FINDER ACTIVE<br>
      <small>Click to add column boundaries</small>
    `;
    
    // Add pulse animation
    const style = document.createElement('style');
    style.textContent = `
      @keyframes pulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.05); }
      }
    `;
    document.head.appendChild(style);
    
    document.body.appendChild(indicator);
  },
  
  hideActiveIndicator() {
    const indicator = document.getElementById('boundary-finder-active');
    if (indicator) indicator.remove();
  }
};

// Debug Word Positions - See EXACT word locations
window.debugWordPositions = async function() {
  if (!window.tempCanvas) {
    console.log('❌ No canvas selected. Draw a selection area first!');
    return;
  }

  console.log('🔍 Analyzing word positions...');
  
  const blob = await new Promise(res => window.tempCanvas.toBlob(res));
  const form = new FormData();
  form.append('image', blob);

  try {
    const res = await fetch('http://localhost:5001/debug-words', { 
      method: 'POST', 
      body: form 
    });
    
    const data = await res.json();
    
    if (data.error) {
      console.log('❌ Error:', data.error);
      return;
    }
    
    console.log('✅ Word analysis complete!');
    console.log('📊 Check server console for detailed word positions');
    console.log('📏 Page width:', data.page_width + 'px');
    console.log('📝 Total words:', data.total_words);
    console.log('📋 Total rows:', data.total_rows);
    
    return data;
    
  } catch (err) {
    console.log('❌ Error:', err);
  }
};

// Auto-initialize when script loads
setTimeout(() => {
  if (typeof BoundaryFinder !== 'undefined' && BoundaryFinder.init) {
    if (BoundaryFinder.init()) {
      console.log('\n🚀 READY TO FIND PERFECT BOUNDARIES!');
      console.log('====================================');
      console.log('📝 Quick Start:');
      console.log('  1. Load a PDF and select an area');
      console.log('  2. BoundaryFinder.start() - Start drawing');
      console.log('  3. Click on PDF to add column splits');
      console.log('  4. BoundaryFinder.test() - Test extraction');
      console.log('  5. BoundaryFinder.export("BankName") - Save when perfect');
      console.log('\n💡 Pro tip: Use BoundaryFinder.testBoth() to compare extraction modes!');
    }
  }
}, 1000);

console.log('🎯 BoundaryFinder loaded! Ready to discover perfect boundaries!');



// Professional User Guide System
document.addEventListener('DOMContentLoaded', () => {
  const modal = document.getElementById('user-guide-modal');
  const helpBtn = document.getElementById('help-btn');
  const closeBtn = document.getElementById('close-guide');
  const skipBtn = document.getElementById('guide-skip');
  const prevBtn = document.getElementById('guide-prev');
  const nextBtn = document.getElementById('guide-next');
  const completeBtn = document.getElementById('guide-complete');
  
  let currentStep = 1;
  const totalSteps = 6;
  
  // Show guide on first visit
  if (!localStorage.getItem('gliggo-guide-completed')) {
    setTimeout(() => {
      modal.style.display = 'flex';
    }, 500);
  }
  
  // Help button click
  helpBtn?.addEventListener('click', () => {
    modal.style.display = 'flex';
    showStep(1);
  });
  
  // Close guide
  function closeGuide() {
    modal.style.display = 'none';
    localStorage.setItem('gliggo-guide-completed', 'true');
  }
  
  closeBtn?.addEventListener('click', closeGuide);
  skipBtn?.addEventListener('click', closeGuide);
  completeBtn?.addEventListener('click', closeGuide);
  
  // Step navigation
  function showStep(step) {
    // Update step content
    document.querySelectorAll('.guide-step').forEach(s => s.classList.remove('active'));
    document.querySelector(`[data-step="${step}"].guide-step`).classList.add('active');
    
    // Update navigation
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector(`[data-step="${step}"].nav-item`).classList.add('active');
    
    // Update buttons
    prevBtn.style.display = step === 1 ? 'none' : 'inline-block';
    nextBtn.style.display = step === totalSteps ? 'none' : 'inline-block';
    completeBtn.style.display = step === totalSteps ? 'inline-block' : 'none';
    
    currentStep = step;
  }
  
  // Button events
  prevBtn?.addEventListener('click', () => {
    if (currentStep > 1) showStep(currentStep - 1);
  });
  
  nextBtn?.addEventListener('click', () => {
    if (currentStep < totalSteps) showStep(currentStep + 1);
  });
  
  // Navigation clicks
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const step = parseInt(item.dataset.step);
      showStep(step);
    });
  });
  
  // Close on outside click
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeGuide();
  });
  
  // Initialize
  showStep(1);

});