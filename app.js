/**
 * Application Controller for Interactive Engineering Drawing Canvas
 */
(function () {
  const { initLang, getLang, toggleLang, t } = window.PLT_I18N;
  const Engine = window.PLT_ENGINE;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  let selectedElementId = null;
  let selectedElementIds = new Set();
  let multiSelectMode = false;
  let editShapeMode = false;
  let editOriginalSnapshot = null;
  let editUndoStack = [];
  let draggingHandle = null; // { el, partIdx, ptIdx, moved }
  let pendingReplaceFile = null;
  let isReplaceFlow = false;
  let polylineStrokeWidth = 5;
  let customColorOpenIds = new Set();
  let activeTool = 'select'; // 'select' | 'pin' | 'polyline' | 'polygon'
  let draftPoints = [];
  let searchQuery = '';
  let statusFilter = 'all';
  let filterMode = 'highlight'; // 'highlight' | 'hide'

  // Viewport transform state
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panOriginX = 0;
  let panOriginY = 0;

  // PDF state
  let pdfDoc = null;
  let pdfPageNum = 1;

  function statusLabel(st) {
    return getLang() === 'ar' ? st.nameAr : st.nameEn;
  }

  function showNotice(title, body) {
    document.getElementById('noticeTitle').textContent = title;
    document.getElementById('noticeBody').textContent = body;
    document.getElementById('noticeBanner').classList.add('visible');
  }

  function hideNotice() {
    document.getElementById('noticeBanner').classList.remove('visible');
  }

  function cloneElementGeometry(el) {
    return {
      points: Array.isArray(el.points) ? el.points.map(p => ({ ...p })) : undefined,
      parts: Array.isArray(el.parts) ? el.parts.map(part => ({
        type: part.type,
        points: (part.points || []).map(p => ({ ...p }))
      })) : undefined
    };
  }

  function restoreElementGeometry(el, snap) {
    if (!el || !snap) return;
    if (snap.points) el.points = snap.points.map(p => ({ ...p }));
    if (snap.parts) {
      el.parts = snap.parts.map(part => ({
        type: part.type,
        points: (part.points || []).map(p => ({ ...p }))
      }));
    }
  }

  function resetTransientInteractionState() {
    if (editShapeMode) exitEditShapeMode(false);
    multiSelectMode = false;
    const btnMulti = document.getElementById('btnMultiSelect');
    if (btnMulti) btnMulti.classList.remove('active');
    draggingHandle = null;
    isPanning = false;
    pdfDoc = null;
    const pdfCtrl = document.getElementById('pdfControls');
    if (pdfCtrl) pdfCtrl.classList.remove('visible');
    selectElement(null, false);
    setTool('select');
  }

  function exitEditShapeMode(revert) {
    if (revert && editOriginalSnapshot) {
      const el = Engine.getState().elements.find(e => e.id === selectedElementId);
      if (el) {
        restoreElementGeometry(el, editOriginalSnapshot);
        Engine.saveState();
      }
    }
    editShapeMode = false;
    editOriginalSnapshot = null;
    editUndoStack = [];
    draggingHandle = null;
    updateToolHint();
    updateSelectionControls();
    renderOverlay();
  }

  function selectElement(id, additive) {
    if (editShapeMode && id !== selectedElementId) {
      exitEditShapeMode(false);
    }
    if (additive || multiSelectMode) {
      if (selectedElementIds.has(id)) {
        selectedElementIds.delete(id);
      } else {
        selectedElementIds.add(id);
      }
      selectedElementId = selectedElementIds.size > 0 ? Array.from(selectedElementIds)[selectedElementIds.size - 1] : null;
    } else {
      selectedElementIds.clear();
      if (id) selectedElementIds.add(id);
      selectedElementId = id;
    }
    updateSelectionControls();
  }

  function updateSelectionControls() {
    const state = Engine.getState();
    const count = selectedElementIds.size;
    const badge = document.getElementById('selectionCountBadge');
    const btnJoin = document.getElementById('btnJoinElements');
    const btnExplode = document.getElementById('btnExplodeElement');
    const btnEdit = document.getElementById('btnEditShape');
    const btnUndo = document.getElementById('btnUndoEdit');
    const btnCancelEdit = document.getElementById('btnCancelShapeEdit');
    const single = count === 1 ? state.elements.find(e => e.id === selectedElementId) : null;

    if (badge) {
      badge.style.display = count > 1 ? 'inline-block' : 'none';
      badge.textContent = count;
    }
    if (btnJoin) btnJoin.disabled = count < 2;
    if (btnExplode) {
      btnExplode.disabled = !(single && single.type === 'composite');
    }
    if (btnEdit) {
      btnEdit.disabled = !single;
      btnEdit.classList.toggle('active', editShapeMode);
      btnEdit.textContent = editShapeMode ? t('btnDoneEditShape') : t('btnEditShape');
    }
    if (btnUndo) {
      btnUndo.style.display = editShapeMode ? 'inline-flex' : 'none';
      btnUndo.disabled = editUndoStack.length === 0;
    }
    if (btnCancelEdit) {
      btnCancelEdit.style.display = editShapeMode ? 'inline-flex' : 'none';
    }
  }

  function applyStaticTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    const searchInp = document.getElementById('searchInput');
    if (searchInp) searchInp.placeholder = t('searchPlaceholder');
    renderStatusFilterOptions();
    updateToolHint();
  }

  function renderStatusFilterOptions() {
    const sel = document.getElementById('statusFilterSelect');
    if (!sel) return;
    const state = Engine.getState();
    const prev = statusFilter;
    sel.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = t('filterAllStatuses');
    sel.appendChild(allOpt);
    state.statuses.forEach(st => {
      const o = document.createElement('option');
      o.value = st.id;
      o.textContent = statusLabel(st);
      sel.appendChild(o);
    });
    sel.value = prev;
  }

  function elementMatchesFilter(el) {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = !q ||
      (el.code && el.code.toLowerCase().includes(q)) ||
      (el.name && el.name.toLowerCase().includes(q));
    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    const eff = Engine.getElementEffectiveStatus(el);
    return eff && eff.id === statusFilter;
  }

  function updateToolHint() {
    const hintEl = document.getElementById('drawingHint');
    if (editShapeMode) hintEl.textContent = t('drawingHintEditShape');
    else if (activeTool === 'pin') hintEl.textContent = t('drawingHintPin');
    else if (activeTool === 'polyline') hintEl.textContent = t('drawingHintPolyline');
    else if (activeTool === 'polygon') hintEl.textContent = t('drawingHintPolygon');
    else hintEl.textContent = t('drawingHintSelect');
  }

  function setToolbarStrokeWidth(val) {
    polylineStrokeWidth = Engine.normalizeStrokeWidth(val);
    const inp = document.getElementById('toolbarStrokeWidthInput');
    if (inp) inp.value = polylineStrokeWidth;
    document.querySelectorAll('#polylineStrokeControl .stroke-preset').forEach(btn => {
      btn.classList.toggle('active', Number(btn.getAttribute('data-stroke')) === polylineStrokeWidth);
    });
  }

  function setTool(tool) {
    if (editShapeMode && tool !== 'select') {
      exitEditShapeMode(false);
    }
    activeTool = tool;
    draftPoints = [];
    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tool') === tool);
    });
    const viewport = document.getElementById('viewport');
    viewport.classList.toggle('mode-draw', tool !== 'select');

    const isMulti = tool === 'polyline' || tool === 'polygon';
    document.getElementById('btnFinishShape').style.display = isMulti ? 'inline-flex' : 'none';
    document.getElementById('btnUndoPoint').style.display = isMulti ? 'inline-flex' : 'none';
    document.getElementById('btnCancelDraw').style.display = tool !== 'select' ? 'inline-flex' : 'none';
    const strokeCtrl = document.getElementById('polylineStrokeControl');
    if (strokeCtrl) strokeCtrl.style.display = tool === 'polyline' ? 'inline-flex' : 'none';

    updateToolHint();
    renderOverlay();
  }

  function getRotation() {
    const state = Engine.getState();
    const r = (state.drawing && state.drawing.rotation) || 0;
    return ((r % 360) + 360) % 360;
  }

  function setRotation(deg) {
    const state = Engine.getState();
    state.drawing.rotation = ((deg % 360) + 360) % 360;
    Engine.saveState();
    fitToViewport();
    renderOverlay();
  }

  function applyTransform() {
    const stage = document.getElementById('stage');
    const state = Engine.getState();
    const dw = state.drawing.width || 1200;
    const dh = state.drawing.height || 800;
    const rot = getRotation();
    stage.style.width = dw + 'px';
    stage.style.height = dh + 'px';
    stage.style.transformOrigin = 'center center';
    stage.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rot}deg)`;
    document.getElementById('zoomReadout').textContent = Math.round(zoom * 100) + '%';
    const rotEl = document.getElementById('rotationReadout');
    if (rotEl) rotEl.textContent = rot + '°';
    const btnReset = document.getElementById('btnRotateReset');
    if (btnReset) btnReset.title = t('btnRotateResetTitle');
  }

  function fitToViewport() {
    const viewport = document.getElementById('viewport');
    const state = Engine.getState();
    const dw = state.drawing.width || 1200;
    const dh = state.drawing.height || 800;
    const rot = getRotation();
    const ew = (rot === 90 || rot === 270) ? dh : dw;
    const eh = (rot === 90 || rot === 270) ? dw : dh;
    const vw = viewport.clientWidth || 800;
    const vh = viewport.clientHeight || 580;

    const scale = Math.min(vw / ew, vh / eh) * 0.96;
    zoom = Math.max(0.15, Math.min(4, scale));
    panX = (vw - dw) / 2;
    panY = (vh - dh) / 2;
    applyTransform();
  }

  function loadDrawingImage() {
    const state = Engine.getState();
    const img = document.getElementById('drawingImg');
    if (state.drawing && state.drawing.type === 'none') {
      img.removeAttribute('src');
      img.style.display = 'none';
    } else {
      const src = (state.drawing && state.drawing.dataUrl) || Engine.getSampleDrawingDataUrl();
      img.style.display = 'block';
      img.src = src;
    }
    img.style.width = ((state.drawing && state.drawing.width) || 1200) + 'px';
    img.style.height = ((state.drawing && state.drawing.height) || 800) + 'px';

    const svg = document.getElementById('overlaySvg');
    svg.setAttribute('viewBox', `0 0 ${(state.drawing && state.drawing.width) || 1200} ${(state.drawing && state.drawing.height) || 800}`);
  }

  function renderProjectSwitcher() {
    const r = Engine.getRoot();
    const sel = document.getElementById('projectSelect');
    if (!sel) return;
    sel.innerHTML = '';
    r.projects.forEach((p, idx) => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = (p.project && p.project.name) || `${t('newProjectDefaultName')} ${idx + 1}`;
      if (p.id === r.activeProjectId) o.selected = true;
      sel.appendChild(o);
    });
    const btnDel = document.getElementById('btnDeleteProject');
    if (btnDel) btnDel.disabled = r.projects.length <= 1;
  }

  function renderSheetTabs() {
    const prj = Engine.getActiveProject();
    const tabs = document.getElementById('sheetTabs');
    if (!tabs) return;
    tabs.innerHTML = '';
    prj.sheets.forEach(sh => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sheet-tab${sh.id === prj.activeSheetId ? ' active' : ''}`;
      btn.textContent = sh.name;
      btn.addEventListener('click', () => {
        Engine.switchSheet(sh.id);
        resetTransientInteractionState();
        renderAll();
        fitToViewport();
      });
      tabs.appendChild(btn);
    });
    const btnDel = document.getElementById('btnDeleteSheet');
    if (btnDel) btnDel.disabled = prj.sheets.length <= 1;
  }

  function renderHeaderMeta() {
    const state = Engine.getState();
    document.getElementById('projectNameInput').value = state.project.name || '';
    document.getElementById('projectCodeInput').value = state.project.code || '';
    document.getElementById('reportingDateInput').value = state.project.reportingDate || '';
  }

  function renderKPIs() {
    const kpis = Engine.computeKPIs();
    const strip = document.getElementById('kpiStrip');
    if (!strip) return;
    strip.innerHTML = '';

    const totalCard = document.createElement('div');
    totalCard.className = 'kpi-card kpi-total';
    const totalLabel = document.createElement('span');
    totalLabel.className = 'kpi-label';
    totalLabel.textContent = t('kpiTotal');
    const totalMetrics = document.createElement('div');
    totalMetrics.className = 'kpi-metrics';
    const totalVal = document.createElement('span');
    totalVal.id = 'kpiTotal';
    totalVal.className = 'kpi-value ltr-isolate';
    totalVal.textContent = kpis.total;
    totalMetrics.appendChild(totalVal);
    if (kpis.total === 0) {
      const zeroPct = document.createElement('span');
      zeroPct.className = 'kpi-share ltr-isolate';
      zeroPct.textContent = '(0%)';
      totalMetrics.appendChild(zeroPct);
    }
    totalCard.appendChild(totalLabel);
    totalCard.appendChild(totalMetrics);
    strip.appendChild(totalCard);

    kpis.stages.forEach(st => {
      const card = document.createElement('div');
      card.className = 'kpi-card';
      card.style.borderInlineStartColor = st.color;
      card.setAttribute('data-status-id', st.id);

      const labelRow = document.createElement('div');
      labelRow.className = 'kpi-label-row';
      const dot = document.createElement('span');
      dot.className = 'kpi-dot';
      dot.style.backgroundColor = st.color;
      const lbl = document.createElement('span');
      lbl.className = 'kpi-label';
      lbl.textContent = statusLabel(st);
      labelRow.appendChild(dot);
      labelRow.appendChild(lbl);

      const metrics = document.createElement('div');
      metrics.className = 'kpi-metrics';
      const val = document.createElement('span');
      val.className = 'kpi-value ltr-isolate';
      val.style.color = st.color;
      val.textContent = st.count;
      const share = document.createElement('span');
      share.className = 'kpi-share ltr-isolate';
      share.textContent = `(${st.pct}%)`;
      metrics.appendChild(val);
      metrics.appendChild(share);

      card.appendChild(labelRow);
      card.appendChild(metrics);
      strip.appendChild(card);
    });
  }

  function renderElementsList() {
    const state = Engine.getState();
    const list = document.getElementById('elementsList');
    list.innerHTML = '';

    let matchCount = 0;
    state.elements.forEach(el => {
      const matches = elementMatchesFilter(el);
      if (matches) matchCount++;
      if (!matches && filterMode === 'hide') return;

      const st = Engine.getElementEffectiveStatus(el);
      const isHidden = el.visible === false;

      const row = document.createElement('div');
      row.className = `el-list-item${selectedElementIds.has(el.id) ? ' selected' : ''}${!matches ? ' dimmed' : ''}`;

      const left = document.createElement('div');
      left.style.minWidth = '0';
      left.style.flex = '1';

      const topLine = document.createElement('div');
      topLine.className = 'el-list-left';

      const dot = document.createElement('span');
      dot.className = 'el-color-dot';
      dot.style.backgroundColor = st.color;

      const name = document.createElement('span');
      name.className = 'el-list-name';
      name.textContent = el.name;

      topLine.appendChild(dot);
      topLine.appendChild(name);

      const metaLine = document.createElement('div');
      metaLine.className = 'el-list-meta';
      const statusBadge = document.createElement('span');
      statusBadge.className = 'el-status-pill';
      statusBadge.style.backgroundColor = st.color;
      statusBadge.textContent = statusLabel(st);
      metaLine.appendChild(statusBadge);

      left.appendChild(topLine);
      left.appendChild(metaLine);

      const right = document.createElement('div');
      right.style.display = 'flex';
      right.style.alignItems = 'center';
      right.style.gap = '6px';

      const code = document.createElement('span');
      code.className = 'el-list-code ltr-isolate';
      code.textContent = el.code;

      const visBtn = document.createElement('button');
      visBtn.type = 'button';
      visBtn.className = `el-vis-btn${isHidden ? ' is-hidden' : ''}`;
      visBtn.title = isHidden ? t('visibilityShow') : t('visibilityHide');
      visBtn.textContent = isHidden ? t('hiddenBadge') : '👁';
      visBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        el.visible = isHidden ? true : false;
        Engine.saveState();
        renderOverlay();
        renderElementsList();
      });

      right.appendChild(code);
      right.appendChild(visBtn);

      row.appendChild(left);
      row.appendChild(right);

      row.addEventListener('click', (e) => {
        selectElement(el.id, e.shiftKey || e.ctrlKey || e.metaKey);
        renderOverlay();
        renderElementsList();
        renderInspector();
      });

      list.appendChild(row);
    });

    if (matchCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'inspector-empty';
      empty.textContent = t('noMatches');
      list.appendChild(empty);
    }
  }

  function renderGeometryPart(g, partType, pts, st, isSelected, dw, dh, strokeWidth) {
    if (!pts || pts.length === 0) return { x: 0.5 * dw, y: 0.5 * dh };
    if (partType === 'pin') {
      const cx = pts[0].x * dw;
      const cy = pts[0].y * dh;
      if (isSelected) {
        const halo = document.createElementNS(SVG_NS, 'circle');
        halo.setAttribute('cx', cx);
        halo.setAttribute('cy', cy);
        halo.setAttribute('r', 17);
        halo.setAttribute('fill', Engine.hexToRgba(st.color, 0.25));
        halo.setAttribute('stroke', '#0f4c81');
        halo.setAttribute('stroke-width', 2.5);
        g.appendChild(halo);
      }
      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', cx);
      circle.setAttribute('cy', cy);
      circle.setAttribute('r', 10);
      circle.setAttribute('fill', st.color);
      circle.setAttribute('stroke', '#ffffff');
      circle.setAttribute('stroke-width', 2.5);
      g.appendChild(circle);
      return { x: cx, y: cy - 15 };
    }
    if (partType === 'polyline') {
      const sw = Engine.normalizeStrokeWidth(strokeWidth);
      const ptsStr = pts.map(p => `${p.x * dw},${p.y * dh}`).join(' ');
      if (isSelected) {
        const halo = document.createElementNS(SVG_NS, 'polyline');
        halo.setAttribute('points', ptsStr);
        halo.setAttribute('fill', 'none');
        halo.setAttribute('stroke', '#0f4c81');
        halo.setAttribute('stroke-width', sw + 5);
        halo.setAttribute('stroke-linecap', 'round');
        halo.setAttribute('stroke-linejoin', 'round');
        halo.setAttribute('opacity', '0.4');
        g.appendChild(halo);
      }
      const line = document.createElementNS(SVG_NS, 'polyline');
      line.setAttribute('points', ptsStr);
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', st.color);
      line.setAttribute('stroke-width', sw);
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-linejoin', 'round');
      g.appendChild(line);
      const mid = pts[Math.floor(pts.length / 2)];
      return { x: mid.x * dw, y: mid.y * dh - Math.max(10, sw / 2 + 6) };
    }
    const ptsStr = pts.map(p => `${p.x * dw},${p.y * dh}`).join(' ');
    const poly = document.createElementNS(SVG_NS, 'polygon');
    poly.setAttribute('points', ptsStr);
    const baseOpacity = Engine.getState().fillOpacity;
    const fillAlpha = isSelected ? Math.min(1, +(baseOpacity + 0.12).toFixed(2)) : baseOpacity;
    poly.setAttribute('fill', Engine.hexToRgba(st.color, fillAlpha));
    poly.setAttribute('stroke', isSelected ? '#0f4c81' : st.color);
    poly.setAttribute('stroke-width', isSelected ? 4 : 3);
    poly.setAttribute('stroke-linejoin', 'round');
    g.appendChild(poly);
    const sum = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
    return { x: (sum.x / pts.length) * dw, y: (sum.y / pts.length) * dh };
  }

  function renderOverlay() {
    const state = Engine.getState();
    const svg = document.getElementById('overlaySvg');
    const dw = state.drawing.width || 1200;
    const dh = state.drawing.height || 800;
    svg.innerHTML = '';

    state.elements.forEach(el => {
      const hasParts = el.type === 'composite' && Array.isArray(el.parts) && el.parts.length > 0;
      const hasPts = Array.isArray(el.points) && el.points.length > 0;
      if (!hasParts && !hasPts) return;
      if (el.visible === false) return;
      const matches = elementMatchesFilter(el);
      if (!matches && filterMode === 'hide') return;

      const st = Engine.getElementEffectiveStatus(el);
      const isSelected = selectedElementIds.has(el.id);

      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', `svg-el-group${!matches ? ' dimmed' : ''}`);
      g.addEventListener('click', (e) => {
        if (activeTool !== 'select') return;
        e.stopPropagation();
        selectElement(el.id, e.shiftKey || e.ctrlKey || e.metaKey);
        renderOverlay();
        renderElementsList();
        renderInspector();
      });

      let labelPos = { x: 0.5 * dw, y: 0.5 * dh };
      if (hasParts) {
        el.parts.forEach((part, idx) => {
          const pos = renderGeometryPart(g, part.type, part.points, st, isSelected, dw, dh, part.strokeWidth);
          if (idx === 0) labelPos = pos;
        });
      } else {
        labelPos = renderGeometryPart(g, el.type, el.points, st, isSelected, dw, dh, el.strokeWidth);
      }

      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', labelPos.x);
      label.setAttribute('y', labelPos.y);
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('class', 'svg-el-label');
      label.setAttribute('direction', 'ltr');
      const rot = getRotation();
      if (rot !== 0) {
        label.setAttribute('transform', `rotate(${-rot} ${labelPos.x} ${labelPos.y})`);
      }
      label.textContent = el.code;
      g.appendChild(label);

      svg.appendChild(g);
    });

    // Render interactive vertex & midpoint handles when in Edit Shape mode
    if (editShapeMode && selectedElementId) {
      const editEl = state.elements.find(e => e.id === selectedElementId);
      if (editEl) {
        const renderHandlesForPart = (partType, pts, partIdx) => {
          if (!Array.isArray(pts) || pts.length === 0) return;

          // Midpoint handles for polyline and polygon
          if (partType === 'polyline' || partType === 'polygon') {
            const segCount = partType === 'polygon' ? pts.length : pts.length - 1;
            for (let i = 0; i < segCount; i++) {
              const p1 = pts[i];
              const p2 = pts[(i + 1) % pts.length];
              const mx = ((p1.x + p2.x) / 2) * dw;
              const my = ((p1.y + p2.y) / 2) * dh;
              const mid = document.createElementNS(SVG_NS, 'circle');
              mid.setAttribute('cx', mx);
              mid.setAttribute('cy', my);
              mid.setAttribute('r', 5);
              mid.setAttribute('class', 'midpoint-handle');
              mid.addEventListener('pointerdown', (e) => {
                e.stopPropagation();
              });
              mid.addEventListener('click', (e) => {
                e.stopPropagation();
                editUndoStack.push(cloneElementGeometry(editEl));
                pts.splice(i + 1, 0, {
                  x: +((p1.x + p2.x) / 2).toFixed(4),
                  y: +((p1.y + p2.y) / 2).toFixed(4)
                });
                Engine.saveState();
                updateSelectionControls();
                renderOverlay();
              });
              svg.appendChild(mid);
            }
          }

          // Vertex handles
          const minPts = partType === 'polygon' ? 3 : partType === 'polyline' ? 2 : 1;
          pts.forEach((pt, ptIdx) => {
            const h = document.createElementNS(SVG_NS, 'circle');
            h.setAttribute('cx', pt.x * dw);
            h.setAttribute('cy', pt.y * dh);
            h.setAttribute('r', 7);
            h.setAttribute('class', 'vertex-handle');

            h.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              if (e.button === 2) return;
              if (e.shiftKey) return;
              editUndoStack.push(cloneElementGeometry(editEl));
              draggingHandle = { el: editEl, partIdx, ptIdx, moved: false };
              updateSelectionControls();
            });

            const tryRemoveVertex = (e) => {
              e.preventDefault();
              e.stopPropagation();
              if (pts.length <= minPts) return;
              editUndoStack.push(cloneElementGeometry(editEl));
              pts.splice(ptIdx, 1);
              Engine.saveState();
              updateSelectionControls();
              renderOverlay();
            };

            h.addEventListener('contextmenu', tryRemoveVertex);
            h.addEventListener('click', (e) => {
              e.stopPropagation();
              if (e.shiftKey) tryRemoveVertex(e);
            });

            svg.appendChild(h);
          });
        };

        if (editEl.type === 'composite' && Array.isArray(editEl.parts)) {
          editEl.parts.forEach((part, partIdx) => renderHandlesForPart(part.type, part.points, partIdx));
        } else {
          renderHandlesForPart(editEl.type, editEl.points, -1);
        }
      }
    }

    // Render draft shape while drawing
    if (draftPoints.length > 0) {
      const ptsStr = draftPoints.map(p => `${p.x * dw},${p.y * dh}`).join(' ');
      if (activeTool === 'polygon' && draftPoints.length >= 3) {
        const poly = document.createElementNS(SVG_NS, 'polygon');
        poly.setAttribute('points', ptsStr);
        poly.setAttribute('fill', Engine.hexToRgba('#0f4c81', Math.max(0.2, +(state.fillOpacity * 0.7).toFixed(2))));
        poly.setAttribute('stroke', '#0f4c81');
        poly.setAttribute('stroke-width', 2.5);
        poly.setAttribute('stroke-dasharray', '6 4');
        svg.appendChild(poly);
      } else {
        const line = document.createElementNS(SVG_NS, 'polyline');
        line.setAttribute('points', ptsStr);
        line.setAttribute('fill', 'none');
        line.setAttribute('stroke', '#0f4c81');
        line.setAttribute('stroke-width', activeTool === 'polyline' ? polylineStrokeWidth : 2.5);
        line.setAttribute('stroke-dasharray', '6 4');
        svg.appendChild(line);
      }
      draftPoints.forEach(p => {
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('cx', p.x * dw);
        c.setAttribute('cy', p.y * dh);
        c.setAttribute('r', 5);
        c.setAttribute('fill', '#0f4c81');
        c.setAttribute('stroke', '#ffffff');
        c.setAttribute('stroke-width', 1.5);
        svg.appendChild(c);
      });
    }
  }

  function renderInspector() {
    const body = document.getElementById('inspectorBody');
    const state = Engine.getState();
    const el = state.elements.find(item => item.id === selectedElementId);

    if (!el) {
      body.innerHTML = `<div class="inspector-empty">${t('inspectorEmpty')}</div>`;
      return;
    }

    body.innerHTML = '';

    // Quick Execution Stage / Status Selector
    const quickBox = document.createElement('div');
    quickBox.className = 'quick-box';

    const qStGrp = document.createElement('div');
    qStGrp.className = 'form-group';
    qStGrp.style.marginBottom = '0';
    qStGrp.innerHTML = `<label>${t('quickStatusLabel')}</label>`;
    const qStSel = document.createElement('select');
    qStSel.id = 'inspectorStatusSelect';
    const currentStatus = Engine.getElementEffectiveStatus(el);
    state.statuses.forEach(st => {
      const o = document.createElement('option');
      o.value = st.id;
      o.textContent = statusLabel(st);
      if (currentStatus && currentStatus.id === st.id) o.selected = true;
      qStSel.appendChild(o);
    });
    qStSel.addEventListener('change', () => {
      el.statusId = qStSel.value;
      Engine.saveState();
      renderKPIs();
      renderOverlay();
      renderElementsList();
      renderInspector();
    });
    qStGrp.appendChild(qStSel);

    quickBox.appendChild(qStGrp);
    body.appendChild(quickBox);

    // Code & Type
    const row1 = document.createElement('div');
    row1.className = 'form-row';
    const grpCode = document.createElement('div');
    grpCode.className = 'form-group';
    grpCode.innerHTML = `<label>${t('elementCode')}</label>`;
    const inpCode = document.createElement('input');
    inpCode.type = 'text';
    inpCode.className = 'ltr-isolate';
    inpCode.value = el.code;
    grpCode.appendChild(inpCode);

    const grpType = document.createElement('div');
    grpType.className = 'form-group';
    grpType.innerHTML = `<label>${t('elementType')}</label>`;
    const inpType = document.createElement('input');
    inpType.type = 'text';
    inpType.disabled = true;
    inpType.value = el.type === 'pin' ? t('typePin') : el.type === 'polyline' ? t('typePolyline') : el.type === 'composite' ? t('typeComposite') : t('typePolygon');
    grpType.appendChild(inpType);

    row1.appendChild(grpCode);
    row1.appendChild(grpType);
    body.appendChild(row1);

    // Name
    const grpName = document.createElement('div');
    grpName.className = 'form-group';
    grpName.innerHTML = `<label>${t('elementName')}</label>`;
    const inpName = document.createElement('input');
    inpName.type = 'text';
    inpName.value = el.name;
    grpName.appendChild(inpName);
    body.appendChild(grpName);

    // Polyline Stroke Width Controls (for Polyline or Composite containing Polyline parts)
    const hasPolyline = el.type === 'polyline' || (el.type === 'composite' && Array.isArray(el.parts) && el.parts.some(p => p.type === 'polyline'));
    if (hasPolyline) {
      const currentSw = el.type === 'polyline'
        ? Engine.normalizeStrokeWidth(el.strokeWidth)
        : Engine.normalizeStrokeWidth(el.parts.find(p => p.type === 'polyline').strokeWidth);

      const grpStroke = document.createElement('div');
      grpStroke.className = 'form-group';
      grpStroke.innerHTML = `<label for="inspectorStrokeWidthInput">${t('strokeWidthLabel')}</label>`;

      const swRow = document.createElement('div');
      swRow.className = 'stroke-presets-row';

      const applyElementStroke = (val) => {
        const sw = Engine.normalizeStrokeWidth(val);
        if (el.type === 'polyline') {
          el.strokeWidth = sw;
        } else if (Array.isArray(el.parts)) {
          el.parts.forEach(p => {
            if (p.type === 'polyline') p.strokeWidth = sw;
          });
        }
        Engine.saveState();
        renderOverlay();
        renderInspector();
      };

      [2, 5, 8, 12].forEach(preset => {
        const pBtn = document.createElement('button');
        pBtn.type = 'button';
        pBtn.className = `btn btn-sm ltr-isolate${currentSw === preset ? ' active' : ''}`;
        pBtn.textContent = String(preset);
        pBtn.addEventListener('click', () => applyElementStroke(preset));
        swRow.appendChild(pBtn);
      });

      const swInp = document.createElement('input');
      swInp.type = 'number';
      swInp.id = 'inspectorStrokeWidthInput';
      swInp.className = 'stroke-number-input ltr-isolate';
      swInp.min = '1';
      swInp.max = '30';
      swInp.step = '1';
      swInp.value = currentSw;
      swInp.addEventListener('change', () => applyElementStroke(swInp.value));
      swRow.appendChild(swInp);

      grpStroke.appendChild(swRow);
      body.appendChild(grpStroke);
    }

    // Position Nudge Controls
    const nudgeGrp = document.createElement('div');
    nudgeGrp.className = 'form-group';
    nudgeGrp.innerHTML = `<label>${t('positionAdjustTitle')}</label>`;
    const nudgeGrid = document.createElement('div');
    nudgeGrid.className = 'nudge-grid';
    [
      { label: t('nudgeLeft'), dx: -0.015, dy: 0 },
      { label: t('nudgeRight'), dx: 0.015, dy: 0 },
      { label: t('nudgeUp'), dx: 0, dy: -0.015 },
      { label: t('nudgeDown'), dx: 0, dy: 0.015 }
    ].forEach(n => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm';
      b.textContent = n.label;
      b.addEventListener('click', () => {
        Engine.nudgeElement(el, n.dx, n.dy);
        Engine.saveState();
        renderOverlay();
      });
      nudgeGrid.appendChild(b);
    });
    nudgeGrp.appendChild(nudgeGrid);
    body.appendChild(nudgeGrp);

    // Save / Delete
    const actions = document.createElement('div');
    actions.className = 'inspector-actions';
    const btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'btn btn-primary btn-sm';
    btnSave.textContent = t('btnSaveElement');
    btnSave.addEventListener('click', () => {
      el.code = inpCode.value.trim() || el.code;
      el.name = inpName.value.trim() || el.name;
      Engine.saveState();
      renderOverlay();
      renderElementsList();
    });

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn btn-danger btn-sm';
    btnDel.textContent = t('btnDeleteElement');
    btnDel.addEventListener('click', () => {
      if (!confirm(t('confirmDeleteElement'))) return;
      state.elements = state.elements.filter(item => item.id !== el.id);
      selectElement(null, false);
      Engine.saveState();
      renderKPIs();
      renderOverlay();
      renderElementsList();
      renderInspector();
    });
    actions.appendChild(btnSave);
    actions.appendChild(btnDel);
    body.appendChild(actions);
  }

  function finishDraftShape() {
    if (draftPoints.length === 0) return;
    if (activeTool === 'polyline' && draftPoints.length < 2) return;
    if (activeTool === 'polygon' && draftPoints.length < 3) return;

    const state = Engine.getState();
    const count = state.elements.length + 1;
    const prefix = activeTool === 'pin' ? 'PIN' : activeTool === 'polyline' ? 'LIN' : 'BLD';
    const defaultName = activeTool === 'pin' ? t('newPinName') : activeTool === 'polyline' ? t('newPolylineName') : t('newPolygonName');

    const newEl = {
      id: Engine.uid('el'),
      code: `${prefix}-${String(count).padStart(2, '0')}`,
      name: `${defaultName} ${count}`,
      type: activeTool,
      visible: true,
      statusId: state.statuses[0].id,
      strokeWidth: activeTool === 'polyline' ? polylineStrokeWidth : undefined,
      points: draftPoints.slice()
    };

    state.elements.push(newEl);
    selectElement(newEl.id, false);
    Engine.saveState();
    setTool('select');
    renderKPIs();
    renderOverlay();
    renderElementsList();
    renderInspector();
  }

  function getNormalizedPoint(clientX, clientY) {
    const viewport = document.getElementById('viewport');
    const rect = viewport.getBoundingClientRect();
    const state = Engine.getState();
    const dw = state.drawing.width || 1200;
    const dh = state.drawing.height || 800;
    const rot = getRotation();

    const cx = rect.left + panX + dw / 2;
    const cy = rect.top + panY + dh / 2;
    const dxScreen = (clientX - cx) / zoom;
    const dyScreen = (clientY - cy) / zoom;

    const rad = (-rot * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const stageX = dxScreen * cos - dyScreen * sin + dw / 2;
    const stageY = dxScreen * sin + dyScreen * cos + dh / 2;

    return {
      x: Math.max(0, Math.min(1, stageX / dw)),
      y: Math.max(0, Math.min(1, stageY / dh))
    };
  }

  async function renderPdfPage(num, clearElements) {
    if (!pdfDoc) return;
    const page = await pdfDoc.getPage(num);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;

    const state = Engine.getState();
    if (clearElements) {
      state.elements = [];
      selectElement(null, false);
    }
    state.drawing.type = 'pdf';
    state.drawing.width = viewport.width;
    state.drawing.height = viewport.height;
    state.drawing.dataUrl = canvas.toDataURL('image/png');
    const res = Engine.saveState();
    if (res.quotaExceeded) showNotice(t('btnUploadDrawing'), t('quotaWarning'));

    document.getElementById('pdfPageReadout').textContent = `${num} / ${pdfDoc.numPages}`;
    renderAll();
    fitToViewport();
  }

  function handleFileUpload(file, clearElements) {
    if (!file) return;
    hideNotice();
    const ext = file.name.split('.').pop().toLowerCase();

    if (ext === 'dwg' || ext === 'rvt') {
      showNotice(t('cadNoticeTitle'), t('cadNoticeBody'));
      return;
    }

    if (ext === 'pdf') {
      if (!window.pdfjsLib) {
        alert('PDF.js library failed to load.');
        return;
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const typedArray = new Uint8Array(reader.result);
          pdfDoc = await window.pdfjsLib.getDocument({ data: typedArray }).promise;
          pdfPageNum = 1;
          document.getElementById('pdfControls').classList.add('visible');
          await renderPdfPage(pdfPageNum, clearElements);
        } catch (err) {
          showNotice(t('importErrorTitle'), t('btnUploadDrawing'));
        }
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    if (['png', 'jpg', 'jpeg', 'svg'].includes(ext)) {
      pdfDoc = null;
      document.getElementById('pdfControls').classList.remove('visible');
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => {
          showNotice(t('importErrorTitle'), t('btnUploadDrawing'));
        };
        img.onload = () => {
          const state = Engine.getState();
          if (clearElements) {
            state.elements = [];
            selectElement(null, false);
          }
          state.drawing.type = ext;
          state.drawing.name = file.name;
          state.drawing.width = img.naturalWidth || 1200;
          state.drawing.height = img.naturalHeight || 800;
          state.drawing.dataUrl = reader.result;
          const res = Engine.saveState();
          if (res.quotaExceeded) showNotice(t('btnUploadDrawing'), t('quotaWarning'));
          renderAll();
          fitToViewport();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    }
  }

  const CURATED_PALETTE = [
    '#16a34a', // Emerald / Green
    '#dc2626', // Crimson / Red
    '#d97706', // Amber / Yellow
    '#2563eb', // Blue
    '#7c3aed', // Purple
    '#0891b2', // Cyan / Teal
    '#ea580c', // Orange
    '#db2777', // Pink / Magenta
    '#64748b', // Slate / Gray
    '#4f46e5'  // Indigo
  ];

  function renderStatusManager() {
    const state = Engine.getState();
    const list = document.getElementById('statusManagerList');
    list.innerHTML = '';

    state.statuses.forEach(st => {
      const row = document.createElement('div');
      row.className = 'manager-row';

      const inpEn = document.createElement('input');
      inpEn.type = 'text';
      inpEn.value = st.nameEn;
      inpEn.placeholder = t('statusNameEn');

      const inpAr = document.createElement('input');
      inpAr.type = 'text';
      inpAr.value = st.nameAr;
      inpAr.placeholder = t('statusNameAr');

      const btnSave = document.createElement('button');
      btnSave.type = 'button';
      btnSave.className = 'btn btn-sm btn-primary';
      btnSave.textContent = t('btnRename');
      btnSave.addEventListener('click', () => {
        st.nameEn = inpEn.value.trim() || st.nameEn;
        st.nameAr = inpAr.value.trim() || st.nameAr;
        Engine.saveState();
        renderKPIs();
        renderOverlay();
        renderElementsList();
        renderInspector();
        renderStatusFilterOptions();
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn btn-sm btn-danger';
      btnDel.textContent = t('btnDelete');
      btnDel.addEventListener('click', () => {
        if (state.statuses.length <= 1) {
          alert(t('cannotDeleteLastStatus'));
          return;
        }
        state.statuses = state.statuses.filter(item => item.id !== st.id);
        const fallbackId = state.statuses[0].id;
        state.elements.forEach(el => {
          if (el.statusId === st.id) el.statusId = fallbackId;
        });
        Engine.saveState();
        renderStatusManager();
        renderKPIs();
        renderOverlay();
        renderElementsList();
        renderInspector();
        renderStatusFilterOptions();
      });

      // Curated Palette Row (Primary) + Secondary Custom Color Picker + HEX Input
      const paletteRow = document.createElement('div');
      paletteRow.className = 'color-palette-row';

      const applyColorLive = (newColor) => {
        st.color = newColor;
        Engine.saveState();
        renderKPIs();
        renderOverlay();
        renderElementsList();
        renderInspector();
      };

      const isPresetColor = CURATED_PALETTE.some(h => h.toLowerCase() === (st.color || '').toLowerCase());
      const showCustomControls = !isPresetColor || customColorOpenIds.has(st.id);

      CURATED_PALETTE.forEach(hex => {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        const isSelected = (st.color || '').toLowerCase() === hex.toLowerCase();
        swatch.className = `color-swatch${isSelected ? ' selected' : ''}`;
        swatch.style.backgroundColor = hex;
        swatch.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        swatch.title = hex;
        swatch.addEventListener('click', () => {
          customColorOpenIds.delete(st.id);
          applyColorLive(hex);
          renderStatusManager();
        });
        paletteRow.appendChild(swatch);
      });

      const customWrap = document.createElement('div');
      customWrap.className = 'custom-color-wrap';

      const btnCustom = document.createElement('button');
      btnCustom.type = 'button';
      btnCustom.className = `btn btn-sm${showCustomControls ? ' active' : ''}`;
      btnCustom.textContent = t('customColorBtn');

      const customControls = document.createElement('div');
      customControls.className = 'custom-color-controls';
      customControls.style.display = showCustomControls ? 'inline-flex' : 'none';

      const inpColor = document.createElement('input');
      inpColor.type = 'color';
      inpColor.value = /^#[0-9a-fA-F]{6}$/.test(st.color || '') ? st.color : '#64748b';
      inpColor.setAttribute('aria-label', t('customColorBtn'));

      const inpHex = document.createElement('input');
      inpHex.type = 'text';
      inpHex.className = 'hex-color-input ltr-isolate';
      inpHex.dir = 'ltr';
      inpHex.maxLength = 7;
      inpHex.placeholder = '#000000';
      inpHex.value = (st.color || '#64748b').toLowerCase();

      const syncSwatchHighlight = (hexVal) => {
        const lower = (hexVal || '').toLowerCase();
        paletteRow.querySelectorAll('.color-swatch').forEach(sw => {
          const swHex = (sw.title || '').toLowerCase();
          const active = swHex === lower;
          sw.classList.toggle('selected', active);
          sw.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      };

      const onNativeColorPick = () => {
        const val = inpColor.value.toLowerCase();
        customColorOpenIds.add(st.id);
        inpHex.classList.remove('invalid');
        inpHex.value = val;
        syncSwatchHighlight(val);
        applyColorLive(val);
      };
      inpColor.addEventListener('input', onNativeColorPick);
      inpColor.addEventListener('change', onNativeColorPick);

      inpHex.addEventListener('input', () => {
        const raw = inpHex.value.trim();
        if (/^#?[0-9a-fA-F]{6}$/.test(raw)) {
          const normalized = (raw.startsWith('#') ? raw : '#' + raw).toLowerCase();
          inpHex.classList.remove('invalid');
          inpColor.value = normalized;
          customColorOpenIds.add(st.id);
          syncSwatchHighlight(normalized);
          applyColorLive(normalized);
        } else {
          inpHex.classList.add('invalid');
        }
      });

      inpHex.addEventListener('blur', () => {
        const raw = inpHex.value.trim();
        if (/^#?[0-9a-fA-F]{6}$/.test(raw)) {
          inpHex.value = (raw.startsWith('#') ? raw : '#' + raw).toLowerCase();
          inpHex.classList.remove('invalid');
        } else {
          inpHex.value = (st.color || '#64748b').toLowerCase();
          inpHex.classList.remove('invalid');
        }
      });

      btnCustom.addEventListener('click', () => {
        const currentlyPreset = CURATED_PALETTE.some(h => h.toLowerCase() === (st.color || '').toLowerCase());
        if (customColorOpenIds.has(st.id) && currentlyPreset) {
          customColorOpenIds.delete(st.id);
        } else {
          customColorOpenIds.add(st.id);
        }
        const nowOpen = !currentlyPreset || customColorOpenIds.has(st.id);
        customControls.style.display = nowOpen ? 'inline-flex' : 'none';
        btnCustom.classList.toggle('active', nowOpen);
      });

      customControls.appendChild(inpColor);
      customControls.appendChild(inpHex);
      customWrap.appendChild(btnCustom);
      customWrap.appendChild(customControls);
      paletteRow.appendChild(customWrap);

      row.appendChild(inpEn);
      row.appendChild(inpAr);
      row.appendChild(btnSave);
      row.appendChild(btnDel);
      row.appendChild(paletteRow);
      list.appendChild(row);
    });
  }

  function populatePrintReport() {
    const state = Engine.getState();
    const prj = Engine.getActiveProject();
    const sh = Engine.getActiveSheet();
    const kpis = Engine.computeKPIs();
    const rot = getRotation();

    const metaGrid = document.getElementById('printMetaGrid');
    metaGrid.innerHTML = '';
    [
      { label: t('projectNameLabel'), val: prj.project.name || '-', ltr: false },
      { label: t('projectCodeLabel'), val: prj.project.code || '-', ltr: true },
      { label: t('reportingDateLabel'), val: prj.project.reportingDate || '-', ltr: true },
      { label: t('printSheetLabel'), val: sh.name, ltr: false },
      { label: t('printRotationLabel'), val: `${rot}°`, ltr: true },
      { label: t('printExportedAtLabel'), val: new Date().toLocaleString(getLang() === 'ar' ? 'ar-SA' : 'en-US'), ltr: true }
    ].forEach(item => {
      const span = document.createElement('span');
      const lblNode = document.createTextNode(`${item.label}: `);
      const valSpan = document.createElement('span');
      if (item.ltr) valSpan.className = 'ltr-isolate';
      valSpan.textContent = item.val;
      span.appendChild(lblNode);
      span.appendChild(valSpan);
      metaGrid.appendChild(span);
    });

    const kpiRow = document.getElementById('printKpiRow');
    kpiRow.innerHTML = '';

    const totalBox = document.createElement('div');
    totalBox.className = 'print-kpi-box';
    const totalLbl = document.createElement('span');
    totalLbl.textContent = t('kpiTotal');
    const totalStrong = document.createElement('strong');
    totalStrong.className = 'ltr-isolate';
    totalStrong.textContent = kpis.total === 0 ? '0 (0%)' : String(kpis.total);
    totalBox.appendChild(totalLbl);
    totalBox.appendChild(totalStrong);
    kpiRow.appendChild(totalBox);

    kpis.stages.forEach(st => {
      const box = document.createElement('div');
      box.className = 'print-kpi-box';
      box.style.borderInlineStart = `4px solid ${st.color}`;
      const lbl = document.createElement('span');
      lbl.textContent = statusLabel(st);
      const val = document.createElement('strong');
      val.className = 'ltr-isolate';
      val.style.color = st.color;
      val.textContent = `${st.count} (${st.pct}%)`;
      box.appendChild(lbl);
      box.appendChild(val);
      kpiRow.appendChild(box);
    });

    // Visual snapshot of active sheet drawing + SVG overlay
    const snapStage = document.getElementById('printSnapshotStage');
    snapStage.innerHTML = '';
    const dw = (sh.drawing && sh.drawing.width) || 1200;
    const dh = (sh.drawing && sh.drawing.height) || 800;
    snapStage.style.width = '680px';
    snapStage.style.aspectRatio = `${dw} / ${dh}`;
    if (rot !== 0) {
      snapStage.style.transform = `rotate(${rot}deg)`;
    } else {
      snapStage.style.transform = '';
    }

    const srcImg = document.getElementById('drawingImg');
    if (srcImg && srcImg.style.display !== 'none' && srcImg.src) {
      const imgClone = document.createElement('img');
      imgClone.src = srcImg.src;
      imgClone.alt = sh.name;
      snapStage.appendChild(imgClone);
    }

    const svgClone = document.getElementById('overlaySvg').cloneNode(true);
    svgClone.removeAttribute('id');
    svgClone.querySelectorAll('.vertex-handle, .midpoint-handle').forEach(n => n.remove());
    snapStage.appendChild(svgClone);

    // Elements & Execution Stages Table
    const tbody = document.getElementById('printElementsTbody');
    tbody.innerHTML = '';
    state.elements.forEach(el => {
      const st = Engine.getElementEffectiveStatus(el);

      const tr = document.createElement('tr');
      [
        { text: el.code, cls: 'ltr-isolate' },
        { text: el.name },
        { text: statusLabel(st) }
      ].forEach(col => {
        const td = document.createElement('td');
        if (col.cls) td.className = col.cls;
        td.textContent = col.text;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function renderFillOpacityControl() {
    const state = Engine.getState();
    const pct = Math.round(state.fillOpacity * 100);
    const range = document.getElementById('fillOpacityRange');
    const readout = document.getElementById('fillOpacityReadout');
    if (range) range.value = pct;
    if (readout) readout.textContent = pct + '%';
  }

  function renderAll() {
    applyStaticTranslations();
    renderProjectSwitcher();
    renderSheetTabs();
    renderHeaderMeta();
    renderKPIs();
    renderFillOpacityControl();
    loadDrawingImage();
    renderOverlay();
    renderElementsList();
    renderInspector();
  }

  function bindEvents() {
    document.getElementById('btnLangToggle').addEventListener('click', () => {
      toggleLang();
      renderAll();
    });

    document.getElementById('btnResetSample').addEventListener('click', () => {
      if (!confirm(t('confirmReset'))) return;
      hideNotice();
      Engine.resetToSample();
      resetTransientInteractionState();
      renderAll();
      fitToViewport();
    });

    document.getElementById('btnCloseNotice').addEventListener('click', hideNotice);

    // Project Switcher & Manager
    document.getElementById('projectSelect').addEventListener('change', (e) => {
      Engine.switchProject(e.target.value);
      resetTransientInteractionState();
      renderAll();
      fitToViewport();
    });

    document.getElementById('btnNewProject').addEventListener('click', () => {
      const count = Engine.getRoot().projects.length + 1;
      Engine.createProject(`${t('newProjectDefaultName')} ${count}`);
      resetTransientInteractionState();
      renderAll();
      fitToViewport();
    });

    document.getElementById('btnDeleteProject').addEventListener('click', () => {
      if (Engine.getRoot().projects.length <= 1) {
        alert(t('cannotDeleteLastProject'));
        return;
      }
      if (!confirm(t('confirmDeleteProject'))) return;
      Engine.deleteActiveProject();
      resetTransientInteractionState();
      renderAll();
      fitToViewport();
    });

    // Drawing Sheets Manager
    document.getElementById('btnAddSheet').addEventListener('click', () => {
      const prj = Engine.getActiveProject();
      Engine.addSheet(`${t('sheetDefaultPrefix')} ${prj.sheets.length + 1}`);
      resetTransientInteractionState();
      renderAll();
      fitToViewport();
    });

    document.getElementById('btnRenameSheet').addEventListener('click', () => {
      const sh = Engine.getActiveSheet();
      const next = prompt(t('promptSheetName'), sh.name);
      if (next && next.trim()) {
        Engine.renameActiveSheet(next);
        renderSheetTabs();
      }
    });

    document.getElementById('btnDeleteSheet').addEventListener('click', () => {
      const prj = Engine.getActiveProject();
      if (prj.sheets.length <= 1) {
        alert(t('cannotDeleteLastSheet'));
        return;
      }
      if (!confirm(t('confirmDeleteSheet'))) return;
      Engine.deleteActiveSheet();
      resetTransientInteractionState();
      renderAll();
      fitToViewport();
    });

    // Header meta
    ['projectNameInput', 'projectCodeInput', 'reportingDateInput'].forEach(id => {
      document.getElementById(id).addEventListener('input', () => {
        const state = Engine.getState();
        state.project.name = document.getElementById('projectNameInput').value;
        state.project.code = document.getElementById('projectCodeInput').value;
        state.project.reportingDate = document.getElementById('reportingDateInput').value;
        Engine.saveState();
        if (id === 'projectNameInput') renderProjectSwitcher();
      });
    });

    // Upload / Replace drawing
    const fileInput = document.getElementById('drawingFileInput');
    document.getElementById('btnUploadDrawing').addEventListener('click', () => {
      isReplaceFlow = false;
      fileInput.click();
    });
    document.getElementById('btnReplaceDrawing').addEventListener('click', () => {
      isReplaceFlow = true;
      fileInput.click();
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        const ext = file.name.split('.').pop().toLowerCase();
        if (isReplaceFlow && !['dwg', 'rvt'].includes(ext) && Engine.getState().elements.length > 0) {
          pendingReplaceFile = file;
          document.getElementById('modalReplaceDrawing').classList.add('open');
        } else {
          handleFileUpload(file, false);
        }
        isReplaceFlow = false;
        fileInput.value = '';
      }
    });

    document.getElementById('btnKeepElements').addEventListener('click', () => {
      document.getElementById('modalReplaceDrawing').classList.remove('open');
      if (pendingReplaceFile) {
        const f = pendingReplaceFile;
        pendingReplaceFile = null;
        handleFileUpload(f, false);
      }
    });

    document.getElementById('btnClearElements').addEventListener('click', () => {
      document.getElementById('modalReplaceDrawing').classList.remove('open');
      if (pendingReplaceFile) {
        const f = pendingReplaceFile;
        pendingReplaceFile = null;
        handleFileUpload(f, true);
      }
    });

    // PDF pagination
    document.getElementById('btnPdfPrev').addEventListener('click', () => {
      if (pdfDoc && pdfPageNum > 1) {
        pdfPageNum--;
        renderPdfPage(pdfPageNum);
      }
    });
    document.getElementById('btnPdfNext').addEventListener('click', () => {
      if (pdfDoc && pdfPageNum < pdfDoc.numPages) {
        pdfPageNum++;
        renderPdfPage(pdfPageNum);
      }
    });

    // Drawing tools
    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => setTool(btn.getAttribute('data-tool')));
    });

    // Polyline stroke width toolbar controls
    document.querySelectorAll('#polylineStrokeControl .stroke-preset').forEach(btn => {
      btn.addEventListener('click', () => setToolbarStrokeWidth(btn.getAttribute('data-stroke')));
    });
    const tbStrokeInp = document.getElementById('toolbarStrokeWidthInput');
    if (tbStrokeInp) {
      tbStrokeInp.addEventListener('input', () => setToolbarStrokeWidth(tbStrokeInp.value));
      tbStrokeInp.addEventListener('change', () => setToolbarStrokeWidth(tbStrokeInp.value));
    }

    document.getElementById('btnMultiSelect').addEventListener('click', (e) => {
      multiSelectMode = !multiSelectMode;
      e.currentTarget.classList.toggle('active', multiSelectMode);
    });

    document.getElementById('btnJoinElements').addEventListener('click', () => {
      const joined = Engine.joinElements(Array.from(selectedElementIds));
      if (!joined) return;
      multiSelectMode = false;
      document.getElementById('btnMultiSelect').classList.remove('active');
      selectElement(joined.id, false);
      renderAll();
    });

    document.getElementById('btnExplodeElement').addEventListener('click', () => {
      const created = Engine.explodeElement(selectedElementId);
      if (!created || created.length === 0) return;
      selectElement(created[0].id, false);
      renderAll();
    });

    document.getElementById('btnEditShape').addEventListener('click', () => {
      if (editShapeMode) {
        exitEditShapeMode(false);
        return;
      }
      const el = Engine.getState().elements.find(e => e.id === selectedElementId);
      if (!el) return;
      setTool('select');
      editShapeMode = true;
      editOriginalSnapshot = cloneElementGeometry(el);
      editUndoStack = [];
      updateToolHint();
      updateSelectionControls();
      renderOverlay();
    });

    document.getElementById('btnUndoEdit').addEventListener('click', () => {
      if (!editShapeMode || editUndoStack.length === 0) return;
      const el = Engine.getState().elements.find(e => e.id === selectedElementId);
      const prev = editUndoStack.pop();
      if (el && prev) {
        restoreElementGeometry(el, prev);
        Engine.saveState();
      }
      updateSelectionControls();
      renderOverlay();
    });

    document.getElementById('btnCancelShapeEdit').addEventListener('click', () => {
      exitEditShapeMode(true);
    });

    document.getElementById('btnFinishShape').addEventListener('click', finishDraftShape);
    document.getElementById('btnUndoPoint').addEventListener('click', () => {
      draftPoints.pop();
      renderOverlay();
    });
    document.getElementById('btnCancelDraw').addEventListener('click', () => setTool('select'));

    // Zoom & Fit
    document.getElementById('btnZoomIn').addEventListener('click', () => {
      zoom = Math.min(4, zoom * 1.2);
      applyTransform();
    });
    document.getElementById('btnZoomOut').addEventListener('click', () => {
      zoom = Math.max(0.15, zoom / 1.2);
      applyTransform();
    });
    document.getElementById('btnFitView').addEventListener('click', fitToViewport);
    document.getElementById('btnRotateCcw').addEventListener('click', () => setRotation(getRotation() - 90));
    document.getElementById('btnRotateCw').addEventListener('click', () => setRotation(getRotation() + 90));
    document.getElementById('btnRotateReset').addEventListener('click', () => setRotation(0));

    // Fill Opacity control
    const fillRange = document.getElementById('fillOpacityRange');
    if (fillRange) {
      const onFillChange = () => {
        const state = Engine.getState();
        state.fillOpacity = Number(fillRange.value) / 100;
        Engine.saveState();
        renderFillOpacityControl();
        renderOverlay();
      };
      fillRange.addEventListener('input', onFillChange);
      fillRange.addEventListener('change', onFillChange);
    }

    // Viewport interactions
    const viewport = document.getElementById('viewport');
    viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoom = Math.max(0.15, Math.min(4, zoom * factor));
      applyTransform();
    }, { passive: false });

    viewport.addEventListener('pointerdown', (e) => {
      if (activeTool === 'select' && !draggingHandle) {
        isPanning = true;
        panStartX = e.clientX;
        panStartY = e.clientY;
        panOriginX = panX;
        panOriginY = panY;
        viewport.classList.add('panning');
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (draggingHandle) {
        const pt = getNormalizedPoint(e.clientX, e.clientY);
        const { el, partIdx, ptIdx } = draggingHandle;
        const targetPts = (partIdx >= 0 && el.parts && el.parts[partIdx])
          ? el.parts[partIdx].points
          : el.points;
        if (targetPts && targetPts[ptIdx]) {
          targetPts[ptIdx] = { x: +pt.x.toFixed(4), y: +pt.y.toFixed(4) };
          draggingHandle.moved = true;
          renderOverlay();
        }
        return;
      }
      if (!isPanning) return;
      panX = panOriginX + (e.clientX - panStartX);
      panY = panOriginY + (e.clientY - panStartY);
      applyTransform();
    });

    window.addEventListener('pointerup', () => {
      if (draggingHandle) {
        if (draggingHandle.moved) {
          Engine.saveState();
        } else {
          editUndoStack.pop();
          updateSelectionControls();
        }
        draggingHandle = null;
        renderOverlay();
        return;
      }
      if (isPanning) {
        isPanning = false;
        viewport.classList.remove('panning');
      }
    });

    viewport.addEventListener('click', (e) => {
      if (activeTool === 'select') return;
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (activeTool === 'pin') {
        draftPoints = [pt];
        finishDraftShape();
      } else {
        draftPoints.push(pt);
        renderOverlay();
      }
    });

    viewport.addEventListener('dblclick', () => {
      if (activeTool === 'polyline' || activeTool === 'polygon') {
        finishDraftShape();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && activeTool !== 'select') {
        setTool('select');
      } else if (e.key === 'Enter' && (activeTool === 'polyline' || activeTool === 'polygon')) {
        finishDraftShape();
      }
    });

    // Filter & Search bar
    document.getElementById('searchInput').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderOverlay();
      renderElementsList();
    });
    document.getElementById('statusFilterSelect').addEventListener('change', (e) => {
      statusFilter = e.target.value;
      renderOverlay();
      renderElementsList();
    });
    document.getElementById('filterModeSelect').addEventListener('change', (e) => {
      filterMode = e.target.value;
      renderOverlay();
      renderElementsList();
    });

    // Status Manager Modal
    document.getElementById('btnStatusManager').addEventListener('click', () => {
      renderStatusManager();
      document.getElementById('modalStatuses').classList.add('open');
    });

    // Top-Corner Import / Export Menu
    const cornerBtn = document.getElementById('btnDataCornerMenu');
    const cornerMenu = document.getElementById('dataCornerMenu');
    const closeCornerMenu = () => {
      cornerMenu.classList.remove('open');
      cornerBtn.setAttribute('aria-expanded', 'false');
    };
    cornerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !cornerMenu.classList.contains('open');
      cornerMenu.classList.toggle('open', willOpen);
      cornerBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!cornerMenu.contains(e.target) && e.target !== cornerBtn) {
        closeCornerMenu();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeCornerMenu();
    });

    // Export JSON Backup
    document.getElementById('btnExportJson').addEventListener('click', () => {
      closeCornerMenu();
      const state = Engine.getState();
      const jsonStr = Engine.exportProjectJson();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const safeCode = (state.project.code || 'project').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 24);
      const dateStr = state.project.reportingDate || new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeCode}_${dateStr}_backup.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    // Import JSON Backup
    const importInput = document.getElementById('importJsonInput');
    document.getElementById('btnImportJson').addEventListener('click', () => {
      closeCornerMenu();
      importInput.click();
    });
    importInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = Engine.importProjectJson(reader.result);
        if (res.ok) {
          resetTransientInteractionState();
          renderAll();
          fitToViewport();
          if (res.quotaExceeded) {
            showNotice(t('importSuccessTitle'), t('quotaWarning'));
          } else {
            showNotice(t('importSuccessTitle'), t('importSuccessBody'));
          }
        } else {
          showNotice(t('importErrorTitle'), t('importErrorBody'));
        }
      };
      reader.readAsText(file);
      importInput.value = '';
    });

    // Executive PDF Report Export
    document.getElementById('btnExportPdfReport').addEventListener('click', () => {
      populatePrintReport();
      window.print();
    });

    document.getElementById('btnAddStatusRow').addEventListener('click', () => {
      const state = Engine.getState();
      state.statuses.push({
        id: Engine.uid('st'),
        nameEn: 'Custom Status',
        nameAr: 'حالة مخصصة',
        color: '#7c3aed',
        category: 'in_progress'
      });
      Engine.saveState();
      renderStatusManager();
      renderKPIs();
      renderStatusFilterOptions();
      renderOverlay();
      renderElementsList();
      renderInspector();
    });

    document.querySelectorAll('.modal-close').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.getAttribute('data-close')).classList.remove('open');
      });
    });

    window.addEventListener('resize', fitToViewport);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initLang();
    Engine.loadState();
    bindEvents();
    renderAll();
    fitToViewport();
  });
})();
