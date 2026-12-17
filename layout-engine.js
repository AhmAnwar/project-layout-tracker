/**
 * Layout Engine & State Management for Engineering Drawing Canvas
 * Statuses act directly as execution stages/activities.
 * Supports Multi-Project and Multi-Sheet persistence in localStorage ('plt_layout_data_v1'),
 * with automatic migration from legacy sub-activity schemas.
 */
(function (global) {
  const DATA_STORAGE_KEY = 'plt_layout_data_v1';

  const SAMPLE_SITE_PLAN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" width="1200" height="800">
  <defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="800" fill="#f8fafc"/>
  <rect width="1200" height="800" fill="url(#grid)"/>
  <rect x="40" y="40" width="1120" height="720" fill="none" stroke="#334155" stroke-width="3" stroke-dasharray="14 6"/>
  <rect x="40" y="340" width="1120" height="90" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
  <line x1="40" y1="385" x2="1160" y2="385" stroke="#ffffff" stroke-width="2" stroke-dasharray="18 14"/>
  <rect x="560" y="40" width="70" height="720" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
  <rect x="110" y="90" width="360" height="200" fill="#ffffff" stroke="#475569" stroke-width="2"/>
  <text x="290" y="195" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#64748b">TOWER A FOOTPRINT</text>
  <rect x="700" y="90" width="380" height="200" fill="#ffffff" stroke="#475569" stroke-width="2"/>
  <text x="890" y="195" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#64748b">TOWER B FOOTPRINT</text>
  <rect x="110" y="480" width="360" height="220" fill="#ffffff" stroke="#475569" stroke-width="2"/>
  <text x="290" y="595" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#64748b">PODIUM &amp; SUBSTATION</text>
  <rect x="700" y="480" width="380" height="220" fill="#ffffff" stroke="#475569" stroke-width="2"/>
  <text x="890" y="595" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#64748b">UTILITY YARD &amp; CHILLER PLANT</text>
  <rect x="920" y="715" width="230" height="38" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
  <text x="1035" y="739" text-anchor="middle" font-family="monospace" font-size="12" fill="#0f172a">SITE PLAN REV-04 | 1:500</text>
</svg>`;

  function getSampleDrawingDataUrl() {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(SAMPLE_SITE_PLAN_SVG);
  }

  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function createDefaultStatuses() {
    return [
      { id: 'st_not_started', nameEn: 'Not Started', nameAr: 'لم يبدأ', color: '#64748b', category: 'pending' },
      { id: 'st_in_progress', nameEn: 'In Progress', nameAr: 'قيد التنفيذ', color: '#2563eb', category: 'in_progress' },
      { id: 'st_review', nameEn: 'Inspection / Review', nameAr: 'فحص / مراجعة', color: '#d97706', category: 'in_progress' },
      { id: 'st_delayed', nameEn: 'Delayed / Blocked', nameAr: 'متأخر / متوقف', color: '#dc2626', category: 'delayed' },
      { id: 'st_completed', nameEn: 'Completed', nameAr: 'مكتمل', color: '#16a34a', category: 'completed' }
    ];
  }

  function createEmptySheet(name) {
    return {
      id: uid('sh'),
      name: name || 'Sheet 1',
      drawing: {
        type: 'none',
        name: '',
        width: 1200,
        height: 800,
        rotation: 0,
        dataUrl: null
      },
      elements: []
    };
  }

  function createSampleProject() {
    const shId = 'sh_sample_1';
    return {
      id: 'prj_sample_1',
      project: {
        name: 'Al-Noor Mixed-Use Complex — Site Plan',
        code: 'PRJ-ANR-2026 / Riyadh North',
        reportingDate: '2026-12-08'
      },
      statuses: createDefaultStatuses(),
      fillOpacity: 0.45,
      activeSheetId: shId,
      sheets: [
        {
          id: shId,
          name: 'Sheet 1 — Site Plan',
          drawing: {
            type: 'sample',
            name: 'Sample Site Plan (SVG)',
            width: 1200,
            height: 800,
            rotation: 0,
            dataUrl: null
          },
          elements: [
            {
              id: 'el_poly_1',
              code: 'BLD-A01',
              name: 'Tower A Core & Slab',
              type: 'polygon',
              visible: true,
              statusId: 'st_in_progress',
              points: [
                { x: 0.095, y: 0.115 },
                { x: 0.39, y: 0.115 },
                { x: 0.39, y: 0.36 },
                { x: 0.095, y: 0.36 }
              ]
            },
            {
              id: 'el_poly_2',
              code: 'SUB-C01',
              name: 'Main Substation',
              type: 'polygon',
              visible: true,
              statusId: 'st_completed',
              points: [
                { x: 0.095, y: 0.60 },
                { x: 0.39, y: 0.60 },
                { x: 0.39, y: 0.87 },
                { x: 0.095, y: 0.87 }
              ]
            },
            {
              id: 'el_line_1',
              code: 'UTL-TR01',
              name: 'District Cooling Trench',
              type: 'polyline',
              visible: true,
              statusId: 'st_review',
              strokeWidth: 5,
              points: [
                { x: 0.74, y: 0.60 },
                { x: 0.74, y: 0.48 },
                { x: 0.49, y: 0.48 },
                { x: 0.49, y: 0.24 },
                { x: 0.39, y: 0.24 }
              ]
            },
            {
              id: 'el_pin_1',
              code: 'MH-01',
              name: 'Stormwater Manhole #1',
              type: 'pin',
              visible: true,
              statusId: 'st_delayed',
              points: [{ x: 0.495, y: 0.48 }]
            },
            {
              id: 'el_pin_2',
              code: 'VLV-02',
              name: 'Main Isolation Valve',
              type: 'pin',
              visible: true,
              statusId: 'st_not_started',
              points: [{ x: 0.74, y: 0.48 }]
            }
          ]
        }
      ]
    };
  }

  function createDefaultRoot() {
    const prj = createSampleProject();
    return {
      version: 2,
      activeProjectId: prj.id,
      projects: [prj]
    };
  }

  let root = null;

  function getActiveProject() {
    if (!root) loadState();
    let prj = root.projects.find(p => p.id === root.activeProjectId);
    if (!prj) {
      prj = root.projects[0];
      root.activeProjectId = prj.id;
    }
    return prj;
  }

  function getActiveSheet() {
    const prj = getActiveProject();
    let sh = prj.sheets.find(s => s.id === prj.activeSheetId);
    if (!sh) {
      sh = prj.sheets[0];
      prj.activeSheetId = sh.id;
    }
    return sh;
  }

  // Backward-compatible live facade over active project & active sheet
  const stateFacade = {};
  Object.defineProperties(stateFacade, {
    project: {
      get: () => getActiveProject().project,
      set: (v) => { getActiveProject().project = v; }
    },
    statuses: {
      get: () => getActiveProject().statuses,
      set: (v) => { getActiveProject().statuses = v; }
    },
    fillOpacity: {
      get: () => normalizeFillOpacity(getActiveProject().fillOpacity),
      set: (v) => { getActiveProject().fillOpacity = normalizeFillOpacity(v); }
    },
    drawing: {
      get: () => getActiveSheet().drawing,
      set: (v) => { getActiveSheet().drawing = v; }
    },
    elements: {
      get: () => getActiveSheet().elements,
      set: (v) => { getActiveSheet().elements = v; }
    }
  });

  function normalizeStatuses(rawStatuses) {
    return rawStatuses.map(st => ({
      id: String(st.id || uid('st')),
      nameEn: String(st.nameEn || 'Status'),
      nameAr: String(st.nameAr || 'حالة'),
      color: /^#[0-9a-fA-F]{6}$/.test(st.color || '') ? st.color : '#64748b',
      category: st.category || 'in_progress'
    }));
  }

  function normalizeDrawing(d) {
    const raw = d && typeof d === 'object' ? d : {};
    const rot = Number(raw.rotation) || 0;
    return {
      type: typeof raw.type === 'string' ? raw.type : 'none',
      name: typeof raw.name === 'string' ? raw.name : '',
      width: Number(raw.width) > 0 ? Number(raw.width) : 1200,
      height: Number(raw.height) > 0 ? Number(raw.height) : 800,
      rotation: ((rot % 360) + 360) % 360,
      dataUrl: typeof raw.dataUrl === 'string' ? raw.dataUrl : null
    };
  }

  function resolveElementStatusId(el, validStatuses) {
    const fallbackId = validStatuses[0].id;
    const isValid = (id) => validStatuses.some(st => st.id === id);

    if (el && isValid(el.statusId)) {
      return el.statusId;
    }
    // Backward-compatible migration from legacy per-element activities array
    if (el && Array.isArray(el.activities) && el.activities.length > 0) {
      const activeAct = el.activities.find(a => a.id === el.activeActivityId) || el.activities[0];
      if (activeAct && isValid(activeAct.statusId)) {
        return activeAct.statusId;
      }
    }
    return fallbackId;
  }

  function normalizeStrokeWidth(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 5;
    return Math.max(1, Math.min(30, Math.round(n)));
  }

  function normalizeFillOpacity(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0.45;
    return Math.max(0.1, Math.min(1, +n.toFixed(2)));
  }

  function normalizeElements(rawElements, normalizedStatuses) {
    return (rawElements || []).map(el => {
      const type = ['pin', 'polyline', 'polygon', 'composite'].includes(el.type) ? el.type : 'pin';
      const pts = Array.isArray(el.points) && el.points.length > 0
        ? el.points.map(p => ({
            x: Math.max(0, Math.min(1, Number(p.x) || 0)),
            y: Math.max(0, Math.min(1, Number(p.y) || 0))
          }))
        : (type === 'composite' ? undefined : [{ x: 0.5, y: 0.5 }]);
      return {
        id: String(el.id || uid('el')),
        code: String(el.code || 'EL-00'),
        name: String(el.name || 'Element'),
        type,
        visible: el.visible !== false,
        statusId: resolveElementStatusId(el, normalizedStatuses),
        strokeWidth: type === 'polyline' ? normalizeStrokeWidth(el.strokeWidth) : undefined,
        points: pts,
        parts: Array.isArray(el.parts) ? el.parts.map(part => {
          const pType = ['pin', 'polyline', 'polygon'].includes(part.type) ? part.type : 'pin';
          return {
            type: pType,
            strokeWidth: pType === 'polyline' ? normalizeStrokeWidth(part.strokeWidth) : undefined,
            points: Array.isArray(part.points) && part.points.length > 0 ? part.points.map(p => ({
              x: Math.max(0, Math.min(1, Number(p.x) || 0)),
              y: Math.max(0, Math.min(1, Number(p.y) || 0))
            })) : [{ x: 0.5, y: 0.5 }]
          };
        }) : undefined
      };
    });
  }

  function normalizeProjectsList(rawProjects) {
    return rawProjects.map(p => {
      const stList = Array.isArray(p.statuses) && p.statuses.length > 0
        ? normalizeStatuses(p.statuses)
        : createDefaultStatuses();
      const sheets = Array.isArray(p.sheets) && p.sheets.length > 0
        ? p.sheets.map(sh => ({
            id: String(sh.id || uid('sh')),
            name: String(sh.name || 'Sheet 1'),
            drawing: normalizeDrawing(sh.drawing),
            elements: normalizeElements(sh.elements, stList)
          }))
        : [createEmptySheet('Sheet 1')];
      return {
        id: String(p.id || uid('prj')),
        project: {
          name: (p.project && p.project.name) || '',
          code: (p.project && p.project.code) || '',
          reportingDate: (p.project && p.project.reportingDate) || ''
        },
        statuses: stList,
        fillOpacity: normalizeFillOpacity(p.fillOpacity),
        activeSheetId: sheets.some(s => s.id === p.activeSheetId) ? p.activeSheetId : sheets[0].id,
        sheets
      };
    });
  }

  function migrateLegacySingleProject(parsed) {
    const shId = uid('sh');
    const prjId = uid('prj');
    const stList = Array.isArray(parsed.statuses) && parsed.statuses.length > 0
      ? normalizeStatuses(parsed.statuses)
      : createDefaultStatuses();
    return {
      version: 2,
      activeProjectId: prjId,
      projects: [
        {
          id: prjId,
          project: parsed.project || { name: '', code: '', reportingDate: '' },
          statuses: stList,
          fillOpacity: normalizeFillOpacity(parsed.fillOpacity),
          activeSheetId: shId,
          sheets: [
            {
              id: shId,
              name: 'Sheet 1',
              drawing: normalizeDrawing(parsed.drawing),
              elements: normalizeElements(parsed.elements, stList)
            }
          ]
        }
      ]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(DATA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 2 && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
          const normalizedProjects = normalizeProjectsList(parsed.projects);
          root = {
            version: 2,
            activeProjectId: normalizedProjects.some(p => p.id === parsed.activeProjectId) ? parsed.activeProjectId : normalizedProjects[0].id,
            projects: normalizedProjects
          };
          // Persist migrated elements (e.g., if legacy activities were present)
          saveState();
          return stateFacade;
        }
        if (parsed && Array.isArray(parsed.elements) && Array.isArray(parsed.statuses)) {
          root = migrateLegacySingleProject(parsed);
          saveState();
          return stateFacade;
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved layout data, using default:', e);
    }
    root = createDefaultRoot();
    saveState();
    return stateFacade;
  }

  function saveState() {
    try {
      localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(root));
      return { ok: true };
    } catch (e) {
      try {
        const stripped = JSON.parse(JSON.stringify(root));
        stripped.projects.forEach(p => {
          (p.sheets || []).forEach(sh => {
            if (sh.drawing) sh.drawing.dataUrl = null;
          });
        });
        localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(stripped));
        return { ok: false, quotaExceeded: true };
      } catch (e2) {
        console.error('Failed to save layout state:', e);
        return { ok: false, quotaExceeded: true };
      }
    }
  }

  function resetToSample() {
    const prj = getActiveProject();
    prj.project = {
      name: '',
      code: '',
      reportingDate: new Date().toISOString().slice(0, 10)
    };
    prj.statuses = createDefaultStatuses();
    prj.fillOpacity = 0.45;
    const emptySheet = createEmptySheet('Sheet 1');
    prj.sheets = [emptySheet];
    prj.activeSheetId = emptySheet.id;
    saveState();
    return stateFacade;
  }

  function getState() {
    if (!root) loadState();
    return stateFacade;
  }

  function getRoot() {
    if (!root) loadState();
    return root;
  }

  // Multi-Project API
  function createProject(name) {
    const sh = createEmptySheet('Sheet 1');
    const prj = {
      id: uid('prj'),
      project: {
        name: name || 'New Project',
        code: '',
        reportingDate: new Date().toISOString().slice(0, 10)
      },
      statuses: createDefaultStatuses(),
      fillOpacity: 0.45,
      activeSheetId: sh.id,
      sheets: [sh]
    };
    root.projects.push(prj);
    root.activeProjectId = prj.id;
    saveState();
    return prj;
  }

  function switchProject(projectId) {
    if (root.projects.some(p => p.id === projectId)) {
      root.activeProjectId = projectId;
      saveState();
    }
  }

  function deleteActiveProject() {
    if (root.projects.length <= 1) return false;
    root.projects = root.projects.filter(p => p.id !== root.activeProjectId);
    root.activeProjectId = root.projects[0].id;
    saveState();
    return true;
  }

  // Multi-Sheet API
  function addSheet(name) {
    const prj = getActiveProject();
    const sh = createEmptySheet(name || `Sheet ${prj.sheets.length + 1}`);
    prj.sheets.push(sh);
    prj.activeSheetId = sh.id;
    saveState();
    return sh;
  }

  function switchSheet(sheetId) {
    const prj = getActiveProject();
    if (prj.sheets.some(s => s.id === sheetId)) {
      prj.activeSheetId = sheetId;
      saveState();
    }
  }

  function renameActiveSheet(newName) {
    const sh = getActiveSheet();
    if (newName && newName.trim()) {
      sh.name = newName.trim();
      saveState();
    }
  }

  function deleteActiveSheet() {
    const prj = getActiveProject();
    if (prj.sheets.length <= 1) return false;
    prj.sheets = prj.sheets.filter(s => s.id !== prj.activeSheetId);
    prj.activeSheetId = prj.sheets[0].id;
    saveState();
    return true;
  }

  function getStatusById(statusId) {
    const s = getState();
    return s.statuses.find(st => st.id === statusId) || s.statuses[0];
  }

  function getElementEffectiveStatus(element) {
    if (!element) return getState().statuses[0];
    return getStatusById(element.statusId);
  }

  function nudgeElement(element, dx, dy) {
    if (!element) return;
    if (element.type === 'composite' && Array.isArray(element.parts)) {
      element.parts.forEach(part => {
        part.points = (part.points || []).map(p => ({
          x: Math.max(0, Math.min(1, +(p.x + dx).toFixed(4))),
          y: Math.max(0, Math.min(1, +(p.y + dy).toFixed(4)))
        }));
      });
      return;
    }
    if (!element.points) return;
    element.points = element.points.map(p => ({
      x: Math.max(0, Math.min(1, +(p.x + dx).toFixed(4))),
      y: Math.max(0, Math.min(1, +(p.y + dy).toFixed(4)))
    }));
  }

  function joinElements(elementIds) {
    const s = getState();
    if (!Array.isArray(elementIds) || elementIds.length < 2) return null;
    const selected = s.elements.filter(el => elementIds.includes(el.id));
    if (selected.length < 2) return null;

    const parts = [];
    selected.forEach(el => {
      if (el.type === 'composite' && Array.isArray(el.parts)) {
        el.parts.forEach(p => parts.push({
          type: p.type,
          strokeWidth: p.type === 'polyline' ? normalizeStrokeWidth(p.strokeWidth) : undefined,
          points: p.points.map(pt => ({ ...pt }))
        }));
      } else if (Array.isArray(el.points) && el.points.length > 0) {
        const t = el.type || 'pin';
        parts.push({
          type: t,
          strokeWidth: t === 'polyline' ? normalizeStrokeWidth(el.strokeWidth) : undefined,
          points: el.points.map(pt => ({ ...pt }))
        });
      }
    });

    const first = selected[0];
    const joined = {
      id: uid('el'),
      code: `${first.code}-NET`,
      name: `${first.name} (Network)`,
      type: 'composite',
      visible: true,
      statusId: resolveElementStatusId(first, s.statuses),
      parts
    };

    s.elements = s.elements.filter(el => !elementIds.includes(el.id));
    s.elements.push(joined);
    saveState();
    return joined;
  }

  function explodeElement(elementId) {
    const s = getState();
    const el = s.elements.find(item => item.id === elementId);
    if (!el || el.type !== 'composite' || !Array.isArray(el.parts) || el.parts.length === 0) {
      return [];
    }

    const inheritedStatusId = resolveElementStatusId(el, s.statuses);
    const created = el.parts.map((part, idx) => {
      const pType = part.type || 'pin';
      return {
        id: uid('el'),
        code: `${el.code}-${idx + 1}`,
        name: `${el.name} #${idx + 1}`,
        type: pType,
        visible: el.visible !== false,
        statusId: inheritedStatusId,
        strokeWidth: pType === 'polyline' ? normalizeStrokeWidth(part.strokeWidth) : undefined,
        points: (part.points || []).map(pt => ({ ...pt }))
      };
    });

    s.elements = s.elements.filter(item => item.id !== elementId);
    s.elements.push(...created);
    saveState();
    return created;
  }

  function computeKPIsForElements(elementsList) {
    const s = getState();
    const total = elementsList.length;
    const counts = new Map();
    s.statuses.forEach(st => counts.set(st.id, 0));

    elementsList.forEach(el => {
      const st = getElementEffectiveStatus(el);
      if (st) {
        counts.set(st.id, (counts.get(st.id) || 0) + 1);
      }
    });

    const stages = s.statuses
      .map(st => {
        const count = counts.get(st.id) || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return {
          id: st.id,
          nameEn: st.nameEn,
          nameAr: st.nameAr,
          color: st.color,
          count,
          pct
        };
      })
      .filter(st => st.count >= 1);

    return { total, stages };
  }

  function computeKPIs() {
    return computeKPIsForElements(getState().elements);
  }

  function hexToRgba(hex, alpha) {
    const clean = (hex || '#64748b').replace('#', '');
    if (clean.length !== 6) return `rgba(100, 116, 139, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function exportProjectJson() {
    const r = getRoot();
    const cloned = JSON.parse(JSON.stringify(r));
    cloned.projects.forEach(p => {
      (p.sheets || []).forEach(sh => {
        if (sh.drawing && sh.drawing.dataUrl && sh.drawing.dataUrl.length > 50000) {
          sh.drawing.dataUrl = null;
        }
      });
    });
    cloned.exportedAt = new Date().toISOString();
    return JSON.stringify(cloned, null, 2);
  }

  function importProjectJson(rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object') return { ok: false };

      if (parsed.version === 2 && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const normalizedProjects = normalizeProjectsList(parsed.projects);
        root = {
          version: 2,
          activeProjectId: normalizedProjects.some(p => p.id === parsed.activeProjectId) ? parsed.activeProjectId : normalizedProjects[0].id,
          projects: normalizedProjects
        };
        const saveRes = saveState();
        return { ok: true, quotaExceeded: !!saveRes.quotaExceeded };
      }

      // Legacy v1 single-project backup
      if (!Array.isArray(parsed.elements) || !Array.isArray(parsed.statuses) || parsed.statuses.length === 0) {
        return { ok: false };
      }
      root = migrateLegacySingleProject(parsed);
      const saveRes = saveState();
      return { ok: true, quotaExceeded: !!saveRes.quotaExceeded };
    } catch (e) {
      return { ok: false };
    }
  }

  function generateStatusSummaryText(lang) {
    const prj = getActiveProject();
    const activeSheet = getActiveSheet();
    const allElements = prj.sheets.reduce((acc, sh) => acc.concat(sh.elements || []), []);
    const projKpis = computeKPIsForElements(allElements);
    const sheetKpis = computeKPIsForElements(activeSheet.elements || []);
    const isAr = lang === 'ar';
    const lines = [];

    lines.push(isAr ? '=== تقرير ملخص حالة المشروع ===' : '=== PROJECT STATUS SUMMARY REPORT ===');
    lines.push((isAr ? 'المشروع: ' : 'Project: ') + (prj.project.name || '-'));
    lines.push((isAr ? 'الرمز / الموقع: ' : 'Code / Location: ') + (prj.project.code || '-'));
    lines.push((isAr ? 'تاريخ التقرير: ' : 'Reporting Date: ') + (prj.project.reportingDate || '-'));
    lines.push((isAr ? 'اللوحة النشطة: ' : 'Active Sheet: ') + activeSheet.name);
    lines.push('');
    lines.push(isAr ? '--- مؤشرات اللوحة النشطة ---' : '--- ACTIVE SHEET KPIs ---');
    lines.push((isAr ? 'إجمالي العناصر: ' : 'Total Elements: ') + sheetKpis.total);
    sheetKpis.stages.forEach(st => {
      const name = isAr ? st.nameAr : st.nameEn;
      lines.push(`  • ${name}: ${st.count} (${st.pct}%)`);
    });
    lines.push('');
    lines.push(isAr ? `--- إجمالي المشروع (${prj.sheets.length} لوحات) ---` : `--- FULL PROJECT (${prj.sheets.length} SHEETS) ---`);
    lines.push((isAr ? 'إجمالي عناصر المشروع: ' : 'Project Total Elements: ') + projKpis.total);
    lines.push('');

    prj.sheets.forEach(sh => {
      lines.push(`[${sh.name}] (${(sh.elements || []).length})`);
      (sh.elements || []).forEach(el => {
        const st = getElementEffectiveStatus(el);
        const stName = isAr ? st.nameAr : st.nameEn;
        lines.push(`  • [${el.code}] ${el.name} | ${stName}`);
      });
    });

    return lines.join('\n');
  }

  global.PLT_ENGINE = {
    loadState,
    saveState,
    resetToSample,
    getState,
    getRoot,
    getActiveProject,
    getActiveSheet,
    createProject,
    switchProject,
    deleteActiveProject,
    addSheet,
    switchSheet,
    renameActiveSheet,
    deleteActiveSheet,
    getSampleDrawingDataUrl,
    uid,
    getStatusById,
    getElementEffectiveStatus,
    normalizeStrokeWidth,
    normalizeFillOpacity,
    nudgeElement,
    joinElements,
    explodeElement,
    computeKPIs,
    hexToRgba,
    exportProjectJson,
    importProjectJson,
    generateStatusSummaryText
  };
})(window);
