// ---------- Global State ----------
var App = window.App = {
  raw: { indicadores: [], coo: [], registros: [], razones: [], dtas: [] },
  charts: {},
  filters: { admin: new Set(), linea: new Set(), modo: new Set(), year: new Set(), from: null, to: null },
  tableState: { activeSheet: 'indicadores', searchQuery: '', currentPage: 1, pageSize: 10, sortCol: null, sortAsc: true },
  worldMapInstance: null,
  // true mientras dura una exportación/impresión (ver printReportBtn más
  // abajo, que también apaga Chart.defaults.animation durante ese lapso).
  isExportingPdf: false
};

var PALETTE = window.PALETTE = [
  '#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7',
  '#744EC2', '#D9B300', '#D64550', '#197278', '#1AAB40',
  '#15C6F4', '#4092FF', '#894EE6', '#C7519C', '#D65C4F',
  '#8B9B25', '#249C6B', '#1AA390', '#F9BB3C', '#E46C18'
];

if (typeof Chart !== 'undefined') {
  Chart.register(ChartDataLabels);
  Chart.defaults.color = '#605e5c';
  Chart.defaults.font.family = "'Segoe UI', 'Inter', sans-serif";
  Chart.defaults.borderColor = '#edebe9';
  Chart.defaults.plugins.datalabels = { display: false };
  
  // Custom HTML Tooltip
  const getOrCreateTooltip = (chart) => {
    let tooltipEl = chart.canvas.parentNode.querySelector('div.custom-tooltip');
    if (!tooltipEl) {
      tooltipEl = document.createElement('div');
      tooltipEl.classList.add('custom-tooltip');
      tooltipEl.style.position = 'absolute';
      tooltipEl.style.background = 'rgba(255, 255, 255, 0.95)';
      tooltipEl.style.backdropFilter = 'blur(10px)';
      tooltipEl.style.border = '1px solid var(--border-color)';
      tooltipEl.style.borderRadius = '8px';
      tooltipEl.style.padding = '12px';
      tooltipEl.style.boxShadow = '0 8px 16px rgba(0, 0, 0, 0.1)';
      tooltipEl.style.pointerEvents = 'none';
      tooltipEl.style.zIndex = '3000';
      tooltipEl.style.transition = 'all 0.1s ease';
      tooltipEl.style.opacity = '0';
      tooltipEl.style.minWidth = '120px';
      tooltipEl.style.color = 'var(--text-main)';
      tooltipEl.style.fontFamily = "'Segoe UI', 'Inter', sans-serif";
      
      const table = document.createElement('div');
      tooltipEl.appendChild(table);
      chart.canvas.parentNode.appendChild(tooltipEl);
    }
    return tooltipEl;
  };

  const externalTooltipHandler = (context) => {
    const {chart, tooltip} = context;
    const tooltipEl = getOrCreateTooltip(chart);

    if (tooltip.opacity === 0) {
      tooltipEl.style.opacity = '0';
      return;
    }

    if (tooltip.body) {
      const titleLines = tooltip.title || [];
      const bodyLines = tooltip.body.map(b => b.lines);

      let innerHtml = '';
      
      titleLines.forEach(title => {
        innerHtml += `<div style="font-weight: 700; font-size: 12px; margin-bottom: 6px; color: var(--text-light); text-transform: uppercase; border-bottom: 1px solid var(--border-color); padding-bottom: 4px;">${title}</div>`;
      });

      bodyLines.forEach((body, i) => {
        const colors = tooltip.labelColors[i];
        const bgColor = colors.backgroundColor;
        const borderColor = colors.borderColor;
        innerHtml += `<div style="display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 700;">
          <span style="width: 12px; height: 12px; border-radius: 3px; background-color: ${bgColor}; border: 1px solid ${borderColor}"></span>
          <span>${body}</span>
        </div>`;
      });

      const tableRoot = tooltipEl.querySelector('div');
      tableRoot.innerHTML = innerHtml;
    }

    const {offsetLeft: positionX, offsetTop: positionY} = chart.canvas;

    tooltipEl.style.opacity = '1';
    tooltipEl.style.left = positionX + tooltip.caretX + 'px';
    tooltipEl.style.top = positionY + tooltip.caretY + 'px';
  };

  Chart.defaults.plugins.tooltip = {
    enabled: false,
    position: 'nearest',
    external: externalTooltipHandler
  };
}

const els = {
  uploadZone: document.getElementById('uploadZone'),
  fileInput: document.getElementById('fileInput'),
  hiddenFileInput: document.getElementById('hiddenFileInput'),
  fileBtn: document.getElementById('fileBtn'),
  uploadStatus: document.getElementById('uploadStatus'),
  uploadError: document.getElementById('uploadError'),
  fileNameLabel: document.getElementById('fileNameLabel'),
  resetBtn: document.getElementById('resetBtn'),
  dashboard: document.getElementById('dashboard'),
  themeToggle: document.getElementById('themeToggle'),
  printBtn: document.getElementById('printReportBtn')
};

function showError(msg) {
  if (els.uploadError) {
    els.uploadError.textContent = msg;
    els.uploadError.style.display = 'block';
  }
  if (els.uploadStatus) {
    els.uploadStatus.style.display = 'none';
  }
}

function showNotification(message, type = 'info') {
  const toast = document.getElementById('customToast');
  const msgSpan = document.getElementById('toastMessage');
  const iconSpan = document.getElementById('toastIcon');
  if (!toast) return;

  msgSpan.textContent = message;
  iconSpan.textContent = type === 'error' ? '?' : (type === 'success' ? '?' : '??');

  toast.style.display = 'flex';
  toast.style.backgroundColor = type === 'error' ? '#a80000' : (type === 'success' ? '#107c41' : '#252423');

  setTimeout(() => {
    toast.style.display = 'none';
  }, 4000);
}

const LocalDB = {
  dbName: 'torreControlDB',
  storeName: 'sessionStore',
  open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = (e) => reject(e.target.error);
    });
  },
  async save(key, data) {
    try {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.put(data, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) { console.error('IndexedDB save error', e); }
  },
  async load(key) {
    try {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (e) { console.error('IndexedDB load error', e); return null; }
  },
  async clear() {
    try {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch (e) { console.error('IndexedDB clear error', e); }
  }
};

function reviveDates(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(item => reviveDates(item));
  }
  for (let key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      let val = obj[key];
      if (typeof val === 'string') {
        const isDateField = key.includes('fecha') || key === 'fechadelevante' || key === 'fechaaperturado' || key === 'fechasolicitud' || key === 'fechaaprobacion';
        if (isDateField || /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}.\d{3}Z)?$/.test(val)) {
          const parsed = Date.parse(val);
          if (!isNaN(parsed)) {
            const d = new Date(parsed);
            obj[key] = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
          }
        }
      } else if (val && typeof val === 'object') {
        obj[key] = reviveDates(val);
      }
    }
  }
  return obj;
}

function autoLoad() {
  if (window.DEFAULT_DATA && window.DEFAULT_DATA.raw) {
    App.raw = reviveDates(JSON.parse(JSON.stringify(window.DEFAULT_DATA.raw)));
    if (!App.raw.dtas) App.raw.dtas = [];
    if (!App.raw.coo) App.raw.coo = [];
    if (!App.raw.registros) App.raw.registros = [];
    if (!App.raw.indicadores) App.raw.indicadores = [];
    if (!App.raw.razones) App.raw.razones = [];
    if (!App.raw.clasificacion) App.raw.clasificacion = { datosGenerales: [], restriccionesLegales: [] };

    FilterEngine.initFilters();
    ChartManager.renderAll();
    
    if (els.uploadZone) els.uploadZone.style.display = 'none';
    if (els.dashboard) els.dashboard.style.display = 'block';
    if (els.resetBtn) els.resetBtn.style.display = 'none';
    if (els.fileNameLabel) els.fileNameLabel.style.display = 'none';
    return true;
  }
  return false;
}


function getHolidaysSet() {
  const holidays = [
    '2025-01-01', '2025-01-06', '2025-03-24', '2025-04-17', '2025-04-18', '2025-05-01', '2025-06-02', '2025-06-23', '2025-06-30', '2025-07-20', '2025-08-07', '2025-08-18', '2025-10-13', '2025-11-03', '2025-11-17', '2025-12-08', '2025-12-25',
    '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08', '2026-06-15', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25'
  ];
  const set = new Set();
  holidays.forEach(h => {
    const parts = h.split('-');
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    set.add(d.getTime());
  });
  return set;
}

let holidaysSet = getHolidaysSet();

function getWorkingDays(start, end) {
  if (!(start instanceof Date) || isNaN(start)) return 0;
  if (!(end instanceof Date) || isNaN(end)) return 0;
  let d1 = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const d2 = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  if (d1 > d2) return 0;
  let workingDays = 0;
  while (d1 <= d2) {
    const dayOfWeek = d1.getDay();
    const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);
    const isHoliday = holidaysSet.has(d1.getTime());
    if (!isWeekend && !isHoliday) workingDays++;
    d1.setDate(d1.getDate() + 1);
  }
  return workingDays;
}

function resolveSheetName(wb, name) {
  const target = name.toLowerCase().trim();
  return wb.SheetNames.find(sn => sn.toLowerCase().trim() === target) || null;
}

function safeSheet(wb, name) {
  const actual = resolveSheetName(wb, name);
  if (!actual) return [];
  const opts = { defval: null, raw: true };
  if (name === 'festivos') opts.header = ['fecha'];
  return XLSX.utils.sheet_to_json(wb.Sheets[actual], opts);
}

function findMainTable(doc) {
  const tables = doc.querySelectorAll('table');
  for (let table of tables) {
    const text = table.textContent.toUpperCase();
    if (text.includes('FECHA DE CREACION DEL DO') && text.includes('DO') && text.includes('MODO DE TRANSPORTE')) return table;
  }
  return null;
}

function parseNestedTable(cell) {
  if (!cell) return { tiempo: null, cumple: null, responsable: null, justificacion: null };
  const innerTable = cell.querySelector('table');
  if (!innerTable) return { tiempo: null, cumple: null, responsable: null, justificacion: null };
  const rows = Array.from(innerTable.querySelectorAll('tr'));
  if (rows.length === 0) return { tiempo: null, cumple: null, responsable: null, justificacion: null };

  const headerRow = rows[0];
  const headers = Array.from(headerRow.querySelectorAll('td, th')).map(td => td.textContent.toLowerCase().trim());
  const indicesObtenido = [];
  headers.forEach((h, idx) => { if (h.includes('resultado obtenido')) indicesObtenido.push(idx); });

  const idxCumple = headers.indexOf('cumple') !== -1 ? headers.indexOf('cumple') : 7;
  const idxDetalle = headers.indexOf('detalle de incumplimiento') !== -1 ? headers.indexOf('detalle de incumplimiento') : 8;
  const idxResp = headers.indexOf('responsable_1') !== -1 ? headers.indexOf('responsable_1') : 9;

  const dataRow = rows[rows.length - 1];
  if (!dataRow) return { tiempo: null, cumple: null, responsable: null, justificacion: null };
  const cells = Array.from(dataRow.querySelectorAll('td'));
  if (cells.length === 0) return { tiempo: null, cumple: null, responsable: null, justificacion: null };

  const txt = (idx) => cells[idx] ? cells[idx].textContent.trim() : null;
  let score = null;
  if (indicesObtenido.length > 0) {
    for (let idx of indicesObtenido) {
      const valStr = txt(idx);
      if (valStr && valStr.includes(',')) {
        score = parseFloat(valStr.replace(',', '.'));
        break;
      }
    }
    if (score === null && indicesObtenido[1] !== undefined) score = parseFloat(txt(indicesObtenido[1]).replace(',', '.'));
    if (isNaN(score) && indicesObtenido[0] !== undefined) score = parseFloat(txt(indicesObtenido[0]).replace(',', '.'));
  } else {
    score = parseFloat(txt(5).replace(',', '.'));
  }

  return {
    tiempo: isNaN(score) ? null : score,
    cumple: txt(idxCumple) || txt(7) || null,
    responsable: txt(idxDetalle) || txt(8) || null,
    justificacion: txt(idxResp) || txt(9) || null
  };
}

function formatModoTransporte(val) {
  if (typeof val !== 'string') return val;
  // El REPORTE ha usado "NO APLICA" y luego "ZONA FRANCA" para el mismo modo: se normaliza a 'ZF' (tab_dtas.js depende de ello)
  return /^(NO\s*APLI[CZ]A|ZONA\s*FRANCA)$/i.test(val.trim()) ? 'ZF' : val;
}

function parseReporteHTML(htmlStr) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlStr, 'text/html');
  const mainTable = findMainTable(doc);
  if (!mainTable) return [];

  const mainRows = Array.from(mainTable.querySelectorAll(':scope > tbody > tr, :scope > tr'));
  const out = [];
  let startIdx = 1;
  if (mainRows[0] && mainRows[0].textContent.includes('FECHA DE CREACION DEL DO')) startIdx = 1;

  for (let i = startIdx; i < mainRows.length; i++) {
    const row = mainRows[i];
    const cells = Array.from(row.querySelectorAll(':scope > td'));
    if (cells.length < 9) continue;
    const text = (cell) => cell ? cell.textContent.trim().replace(/\s+/g, ' ') : null;

    const rec = {
      fechaaperturado: parseExcelDateSafe(text(cells[0])),
      do: text(cells[1]),
      do3m: text(cells[2]),
      documentodetransporte: text(cells[3]),
      mododetransporte: formatModoTransporte(text(cells[4])),
      administracion: text(cells[5]),
      lineadenegocio: text(cells[6]),
      tipodedeclaracion: text(cells[7]),
      fechadelevante: parseExcelDateSafe(text(cells[8]))
    };

    if (!rec.do && !rec.fechaaperturado) continue;
    if (rec.tipodedeclaracion && typeof rec.tipodedeclaracion === 'string') {
      const tipo = rec.tipodedeclaracion.toUpperCase();
      if (tipo.includes('LEGALIZACION') || tipo.includes('CORREC')) continue;
    }

    const agilidad = parseNestedTable(cells[9]);
    rec.tiempoagilidad = agilidad.tiempo;
    rec.cumpleagilidad = agilidad.cumple;
    rec.justificacionagilidad = agilidad.justificacion;
    rec.responsableagilidad = agilidad.responsable;
    rec.causal1agilidad = agilidad.causal;

    const inspeccion = parseNestedTable(cells[10]);
    rec.tiempoinspeccion = inspeccion.tiempo;
    rec.cumpleinspeccion = inspeccion.cumple;
    rec.justificacioninspeccion = inspeccion.justificacion;
    rec.responsableinspeccion = inspeccion.responsable;
    rec.causal1inspeccion = inspeccion.causal;

    const facturacion = parseNestedTable(cells[11]);
    rec.tiempofacturacion = facturacion.tiempo;
    rec.cumplefacturacion = facturacion.cumple;
    rec.justificacionfacturacion = facturacion.justificacion;
    rec.responsablefacturacion = facturacion.responsable;
    rec.causal1facturacion = facturacion.causal;

    out.push(rec);
  }
  return out;
}

function extractRazones(htmlStr) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlStr, 'text/html');
  const list = [];
  const tables = doc.querySelectorAll('table');
  for (let table of tables) {
    const text = table.textContent.toLowerCase();
    if (text.includes('justificaciones operaciones') || text.includes('justificaciones facturacion')) {
      const rows = Array.from(table.querySelectorAll('tr'));
      for (let i = 1; i < rows.length; i++) {
        const cells = Array.from(rows[i].querySelectorAll('td'));
        if (cells.length >= 3) {
          const num = cells[0].textContent.trim();
          const mesVal = cells[1].textContent.trim();
          const just = cells[2].textContent.trim();
          if (just && just !== "" && !just.includes('Justificaciones')) {
            list.push({
              no: parseInt(num) || i,
              mes: mesVal,
              justificacionesoperaciones: just,
              justificacionesfacturacion: cells[6] ? cells[6].textContent.trim() : null,
              mes1: cells[5] ? cells[5].textContent.trim() : null
            });
          }
        }
      }
    }
  }
  return list;
}

function parseTSV(text) {
  const lines = text.split(/\r?\n/);
  if (lines.length === 0) return [];
  const headers = lines[0].split('\t').map(h => h.trim().replace(/"/g, ''));
  const list = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split('\t');
    const row = {};
    headers.forEach((h, idx) => {
      let val = cols[idx] !== undefined ? cols[idx].trim().replace(/"/g, '') : null;
      row[h] = val;
    });
    list.push(row);
  }
  return list;
}

function parseIndicadoresGrouped(wb) {
  let actual = resolveSheetName(wb, 'Indicadores');
  if (!actual && wb.SheetNames.length > 0) actual = wb.SheetNames[0];
  if (!actual) return [];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[actual], { header: 1, defval: null, raw: true });
  if (rows.length < 2) return [];

  // Determine if we need to skip a header row
  // Usually the first row is headers. We'll skip it.
  const dataRows = rows.slice(1);

  return dataRows.map((r, idx) => {
    // If the row doesn't have at least the minimum columns, return empty to be filtered
    if (!r || r.length < 9) return null;

    const out = {};

    // Helper for robust parsing of dates
    const getDate = (idx) => parseExcelDateSafe(r[idx]);
    // Helper for robust string parsing
    const getStr = (idx) => (r[idx] !== null && r[idx] !== undefined) ? String(r[idx]).trim() : null;
    // Helper for robust numeric parsing
    const getNum = (idx) => {
      if (r[idx] === null || r[idx] === undefined || String(r[idx]).trim() === '') return null;
      let strVal = String(r[idx]).trim();
      // Handle Spanish decimals by replacing comma with dot
      if (strVal.includes(',') && !strVal.includes('.')) {
        strVal = strVal.replace(',', '.');
      } else if (strVal.includes(',') && strVal.includes('.')) {
        // If it has both, like 1.000,50 -> remove dots, replace comma
        strVal = strVal.replace(/\./g, '').replace(',', '.');
      }
      const parsed = parseFloat(strVal);
      return isNaN(parsed) ? null : parsed;
    };

    // --- EXTRACT EXACT COLUMNS BASED ON USER REQUIREMENTS ---
    // PROCESOS: "fecha de creación" -> fallback to index 3 (Col D) or try to find it. But we'll assume index 3 or index 0 for now.
    out.fechaaperturado = getDate(0) || getDate(3);

    // BASE: Fecha de levante = Columna I (index 8)
    out.fechadelevante = getDate(8);

    // BASE: Fecha real de llegada = Columna AX (index 49)
    out.fecharealdellegada = getDate(49);

    // Diferencia en días: Columna I (Levante) - Columna AX (Llegada Real)
    if (out.fechadelevante instanceof Date && !isNaN(out.fechadelevante) && out.fechadelevante.getFullYear() > 2000 &&
        out.fecharealdellegada instanceof Date && !isNaN(out.fecharealdellegada) && out.fecharealdellegada.getFullYear() > 2000) {
      const diffMs = out.fechadelevante.getTime() - out.fecharealdellegada.getTime();
      out.tiempolevantellegada = Math.round(diffMs / (1000 * 60 * 60 * 24));
    } else {
      out.tiempolevantellegada = null;
    }

    // AGILIDAD
    out.tiempoagilidad = getNum(14); // Col O
    out.cumpleagilidad = getStr(16); // Col Q
    out.responsableagilidad = getStr(18); // Col S
    out.justificacionagilidad = getStr(19); // Col T

    // FACTURACIÓN
    out.tiempofacturacion = getNum(40); // Col AO
    out.cumplefacturacion = getStr(42); // Col AQ
    out.responsablefacturacion = getStr(44); // Col AS
    out.justificacionfacturacion = getStr(45); // Col AT

    // INSPECCIÓN
    out.tiempoinspeccion = getNum(27); // Col AB
    out.detalleinspeccion = getStr(31); // Col AF (FÍSICO)
    out.cumpleinspeccion = getStr(29); // Col AD (SI/NO)
    
    if (out.cumpleinspeccion !== 'SI' && out.cumpleinspeccion !== 'NO' && out.cumpleinspeccion !== 'si' && out.cumpleinspeccion !== 'no') {
      for (let i = 20; i <= 38; i++) {
        let v = getStr(i);
        if (v && String(v).toUpperCase() === 'SI' && i !== 29 && i !== 31) {
          out.cumpleinspeccion = 'SI';
          break;
        } else if (v && String(v).toUpperCase() === 'NO' && i !== 29 && i !== 31) {
          out.cumpleinspeccion = 'NO';
          break;
        }
      }
    }
    
    out.justificacioninspeccion = getStr(32); // Col AG

    // Common fields
    out.do = getStr(0);
    out.do3m = getStr(1);
    out.documentodetransporte = getStr(2);
    out.do_b = getStr(1); // Col B
    out.id_operacion = getStr(2); // Col C
    out.num_doc_trans = getStr(3); // Col D
    out.mododetransporte = formatModoTransporte(r[4] || r[5] || '');
    out.administracion = getStr(5) || getStr(6);
    out.lineadenegocio = getStr(6) || getStr(7);
    out.tipodedeclaracion = getStr(7) || getStr(8);

    return out;
  }).filter(r => r !== null && r.do && String(r.do).trim() !== '' && !String(r.do).toUpperCase().includes('TRAZABILIDAD') && !String(r.do).toUpperCase().includes('FECHA DE CREACION'));
}

function parseDTA(wb) {
  if (!wb || !wb.SheetNames) return [];
  const sheetName = wb.SheetNames.find(n => n.toUpperCase().includes('DTA')) || wb.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null });
  if (rows.length < 2) return [];

  const parseDtaDate = (v) => {
    if (!v || v === '0000-00-00' || v === 'N/A' || String(v).trim() === '') return null;
    const d = parseExcelDateSafe(v);
    return (d instanceof Date && !isNaN(d) && d.getFullYear() > 2000) ? d : null;
  };

  const diffDays = (dEnd, dStart) => {
    if (dEnd instanceof Date && !isNaN(dEnd) && dStart instanceof Date && !isNaN(dStart)) {
      return Math.round((dEnd.getTime() - dStart.getTime()) / (1000 * 60 * 60 * 24));
    }
    return null;
  };

  // Las columnas se ubican por el NOMBRE del encabezado (la hoja cambia de forma: p. ej. se quitó SHIPMENT
  // y todo se corrió una columna). Si no se reconocen los encabezados, se usa la disposición anterior.
  const normHeader = (h) => String(h == null ? '' : h).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ').trim();
  const headers = (rows[0] || []).map(normHeader);
  const findCol = (...names) => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };
  const found = {
    linea: findCol('LINEA DE NEGOCIO'),
    admon: findCol('ADMON', 'ADMINISTRACION'),
    do: findCol('DO', 'DO NUMERO'),
    doc: findCol('DOCUMENTO TRANSPORTE', 'DOCUMENTO DE TRANSPORTE'),
    idop: findCol('IDENTIFICACION OPERACION', 'IDENTIFICACION DE LA OPERACION'),
    shipment: findCol('SHIPMENT'),
    proveedor: findCol('PROVEEDOR'),
    deposito: findCol('DEPOSITO'),
    ata: findCol('ATA'),
    finMV: findCol('FINALIZACION MV'),
    liberacion: findCol('LIBERACION'),
    retiro: findCol('F RETIRO PUERTO', 'RETIRO PUERTO'),
    ingresoZF: findCol('F INGRESO ZF', 'INGRESO ZF'),
    estado: findCol('ESTADO'),
    manejo: findCol('MANEJO'),
    levante: findCol('LEVANTE'),
    etiquetado: findCol('FINALIZACION ETIQUETADO')
  };
  // Disposición anterior (con SHIPMENT en la columna F)
  const legacy = { linea: 0, admon: 1, do: 2, doc: 3, idop: 4, shipment: 5, proveedor: 6, deposito: 7, ata: 8, finMV: 9,
    liberacion: 10, retiro: 11, ingresoZF: 12, estado: 13, manejo: 14, levante: 15, etiquetado: 16 };
  const keyCols = ['do', 'ata', 'liberacion', 'ingresoZF', 'levante'];
  const headersOk = keyCols.every(k => found[k] !== -1);
  const col = headersOk ? found : legacy;
  if (!headersOk) console.warn('parseDTA: no se reconocieron los encabezados de la hoja DTA; se usa la disposición anterior.');
  const cell = (r, k) => (col[k] === -1 || col[k] === undefined ? null : r[col[k]]);
  const text = (r, k, def = '') => { const v = cell(r, k); return v ? String(v).trim() : def; };

  const data = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || (!cell(r, 'do') && !cell(r, 'doc'))) continue;

    const fLlegada = parseDtaDate(cell(r, 'ata'));            // ATA / Llegada Real
    const fFinalizacionMV = parseDtaDate(cell(r, 'finMV'));   // Finalización MV
    const fLiberacion = parseDtaDate(cell(r, 'liberacion'));  // Liberación
    const fRetiroPuerto = parseDtaDate(cell(r, 'retiro'));    // Retiro Puerto
    const fIngresoZF = parseDtaDate(cell(r, 'ingresoZF'));    // Ingreso ZF
    const fLevante = parseDtaDate(cell(r, 'levante'));        // Levante
    const fEtiquetado = parseDtaDate(cell(r, 'etiquetado'));  // Finalización Etiquetado

    data.push({
      lineadenegocio: text(r, 'linea', 'PROVEEDORES COMPANY'),
      administracion: text(r, 'admon', 'BOG'),
      do: text(r, 'do'),
      documentodetransporte: text(r, 'doc'),
      idoperacion: text(r, 'idop'),
      shipment: text(r, 'shipment'),
      proveedor: text(r, 'proveedor'),
      deposito: text(r, 'deposito'),
      fecharealdellegada: fLlegada,
      fechafinalizacionmv: fFinalizacionMV,
      fechaliberacion: fLiberacion,
      fecharetiropuerto: fRetiroPuerto,
      fechaingresozf: fIngresoZF,
      estado: text(r, 'estado'),
      manejo: text(r, 'manejo', 'TRANSITO-DTA'),
      fechadelevante: fLevante,
      fechafinalizacionetiquetado: fEtiquetado,
      // Días métricas solicitadas por el usuario:
      dias_llegada_a_liberacion: diffDays(fLiberacion, fLlegada), // Col K - Col I
      dias_llegada_a_ingresozf: diffDays(fIngresoZF, fLlegada),   // Col M - Col I
      dias_ingresozf_a_levante: diffDays(fLevante, fIngresoZF),   // Col P - Col M
      dias_ingresozf_a_etiquetado: diffDays(fEtiquetado, fIngresoZF), // Col Q - Col M
      dias_levante_a_llegadareal: diffDays(fLevante, fLlegada)    // Col P - Col I (Zona Franca vs Llegada Real)
    });
  }
  return data;
}

function parseClasificacion(wb) {
  if (!wb || !wb.SheetNames) return { datosGenerales: [], restriccionesLegales: [] };
  
  // 1. Datos Generales (Col B: Código producto, Col C: Estado producto, Col D/E: Fechas)
  const dgSheetName = wb.SheetNames.find(n => n.toLowerCase().includes('general') || n.toLowerCase().includes('dato')) || wb.SheetNames[0];
  const dgRaw = dgSheetName ? XLSX.utils.sheet_to_json(wb.Sheets[dgSheetName], { defval: '' }) : [];
  
  const datosGenerales = dgRaw.map(r => {
    const normKey = (k) => k.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    const nr = {};
    for (let k in r) nr[normKey(k)] = r[k];

    const sku = nr['codigodeproducto'] || nr['codigo'] || nr['producto'] || nr['sku'] || '';
    const estado = String(nr['estadoproducto'] || nr['estado'] || 'SIN ESTADO').trim().toUpperCase();
    const cliente = String(nr['cliente'] || '3M COLOMBIA S.A.').trim();
    const fCreacion = parseExcelDateSafe(nr['fechadecreacion'] || nr['fechacreacion']);
    const rawClasif = nr['fechadeclasificacion'] || nr['fechaclasificacion'];
    const fClasificacion = (rawClasif && !String(rawClasif).includes('0000')) ? parseExcelDateSafe(rawClasif) : null;

    // Priorizar Fecha de Creación del SKU para determinar el mes
    const dRef = fCreacion || fClasificacion;
    let mesStr = '';
    if (dRef instanceof Date && !isNaN(dRef)) {
      const monthNames = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      mesStr = monthNames[dRef.getMonth()];
    }

    return {
      cliente: cliente,
      sku: String(sku).trim(),
      estado: estado,
      fechacreacion: fCreacion,
      fechaclasificacion: fClasificacion,
      mes: mesStr
    };
  }).filter(r => r.sku);

  // 2. Restricciones Legales (Col B: Producto, Col C: Aplica restricción, Col D: Nombre restricción)
  const rlSheetName = wb.SheetNames.find(n => n.toLowerCase().includes('restricci')) || (wb.SheetNames.length > 1 ? wb.SheetNames[1] : null);
  const rlRaw = rlSheetName ? XLSX.utils.sheet_to_json(wb.Sheets[rlSheetName], { defval: '' }) : [];
  
  const restriccionesLegales = rlRaw.map(r => {
    const normKey = (k) => k.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    const nr = {};
    for (let k in r) nr[normKey(k)] = r[k];

    const sku = nr['codigodeproducto'] || nr['codigo'] || nr['producto'] || nr['sku'] || '';
    const aplicaRaw = String(nr['aplicarestriccion'] || nr['aplica'] || '').trim().toUpperCase();
    const nombre = String(nr['nombrerestriccion'] || nr['restriccion'] || '').trim();
    const aplica = (aplicaRaw === 'SI' || aplicaRaw === 'S') ? 'SI' : 'NO';

    return {
      cliente: String(nr['cliente'] || '').trim(),
      sku: String(sku).trim(),
      aplica: aplica,
      nombrerestriccion: nombre
    };
  }).filter(r => r.sku);

  return {
    datosGenerales: datosGenerales,
    restriccionesLegales: restriccionesLegales
  };
}

function normalizeKey(str) {
  if (typeof str !== 'string') return '';
  return str.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}

function parseExcelDateSafe(val) {
  if (typeof val === 'string' && val.includes('0000/00/00')) return 'PENDIENTE';
  if (val instanceof Date) return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  if (typeof val === 'number') {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const msInDay = 24 * 60 * 60 * 1000;
    const parsedDate = new Date(excelEpoch.getTime() + val * msInDay);
    return new Date(parsedDate.getUTCFullYear(), parsedDate.getUTCMonth(), parsedDate.getUTCDate());
  }
  if (typeof val === 'string' && val.trim() !== '') {
    let str = val.trim();
    let sep = str.includes('/') ? '/' : (str.includes('-') ? '-' : null);
    if (sep) {
      let datePart = str.split(/[ T]/)[0];
      const p = datePart.split(sep);
      if (p.length === 3) {
        if (p[2].length === 4) return new Date(parseInt(p[2], 10), parseInt(p[1], 10) - 1, parseInt(p[0], 10));
        else if (p[0].length === 4) return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
      }
    }
    const parsed = Date.parse(str);
    if (!isNaN(parsed)) {
      const d = new Date(parsed);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  }
  return null;
}

function normalizeRows(rows) {
  return rows.map(r => {
    const normalized = {};
    Object.keys(r).forEach(k => {
      const normKey = normalizeKey(k);
      let val = r[k];
      if (normKey.includes('fecha') && val !== null) val = parseExcelDateSafe(val);
      normalized[normKey] = val;
    });
    return normalized;
  });
}

function hexToRgba(hex, alpha) {
  hex = hex.replace('#', '');
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

var isNum = window.isNum = v => {
  if (typeof v === 'number') return !isNaN(v);
  if (typeof v === 'string' && v.trim() !== '') return !isNaN(parseFloat(v.replace(',', '.')));
  return false;
};
var numVal = window.numVal = v => {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (typeof v === 'string' && v.trim() !== '') return parseFloat(v.replace(',', '.')) || 0;
  return 0;
};
function avg(arr) { const v = arr.filter(isNum); return v.length ? v.reduce((a, b) => a + numVal(b), 0) / v.length : 0; }
function sum(arr) { return arr.filter(isNum).reduce((a, b) => a + numVal(b), 0); }
function fmtInt(n) { return Math.round(n).toLocaleString('es-CO'); }
function fmtUSD(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
function fmtDays(n) { return n.toFixed(1) + ' d'; }

function monthKey(d) {
  if (!(d instanceof Date) || isNaN(d)) return null;
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function monthLabel(key) {
  const [y, m] = key.split('-');
  const names = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return names[parseInt(m, 10) - 1] + ' ' + y;
}

function uniqueSorted(arr) {
  return [...new Set(arr.filter(v => v !== null && v !== undefined && v !== ''))].sort();
}

function fmtDateUTC(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function parseUTCDate(str) {
  if (!str) return null;
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function destroyChart(id) {
  if (App.charts[id]) {
    try { App.charts[id].destroy(); } catch (e) { console.warn("Failed to destroy chart " + id + ":", e); }
    delete App.charts[id];
  }
  const canvas = document.getElementById(id);
  if (canvas) {
    const instance = Chart.getChart(canvas);
    if (instance) {
      try { instance.destroy(); } catch (e) { console.warn("Failed to destroy native chart instance on " + id + ":", e); }
    }
  }
}

function countBy(rows, field, keepBlanks = false) {
  const m = {};
  rows.forEach(r => {
    let v = r[field];
    if (v === null || v === undefined) {
      if (keepBlanks) v = '(En blanco)';
      else return;
    } else {
      v = String(v).trim();
      const uv = v.toUpperCase();
      if (v === '' || v === '-' || uv === 'NA' || uv === 'N/A' || uv === 'NO APLICA' || uv === 'VACIO' || v === '0' || uv === '#N/A' || uv === 'UNDEFINED') {
        if (keepBlanks) v = '(En blanco)';
        else return;
      }
    }
    m[v] = (m[v] || 0) + 1;
  });
  return m;
}

function getYearsForRows(rows) {
  const years = uniqueSorted(rows.map(r => {
    const d = r['fechaaperturado'];
    return d instanceof Date && !isNaN(d) ? d.getFullYear() : null;
  }).filter(y => y !== null));
  if (years.length === 0) years.push(new Date().getFullYear());
  return years;
}

// Exponer helpers globalmente para todas las pestañas modulares
window.isNum = isNum;
window.numVal = numVal;
window.avg = avg;
window.sum = sum;
window.fmtInt = fmtInt;
window.fmtUSD = fmtUSD;
window.fmtDays = fmtDays;
window.monthKey = monthKey;
window.monthLabel = monthLabel;
window.uniqueSorted = uniqueSorted;
window.fmtDateUTC = fmtDateUTC;
window.parseUTCDate = parseUTCDate;
window.destroyChart = destroyChart;
window.hexToRgba = hexToRgba;
window.PALETTE = PALETTE;
window.countBy = countBy;
window.getYearsForRows = getYearsForRows;

      function getLineDatasets(rows, years, field, dateField = null, useSum = false, multiplier = 1, requiredField = null, customColors = null) {
        const datasets = [];
        years.forEach((yr, idx) => {
          const data = Array(12).fill(null);
          const counts = Array(12).fill(0);
          const sums = Array(12).fill(0);

          rows.forEach(r => {
            if (requiredField) {
              const reqVal = r[requiredField];
              if (reqVal === null || reqVal === undefined || String(reqVal).trim() === '') return;
            }

            let d = dateField ? r[dateField] : null;
            if (!d) d = r['fechaaperturado'] || r['fechasolicitud'] || r['fechaaprobacion'];

            if (d instanceof Date && !isNaN(d) && d.getFullYear() === yr) {
              const m = d.getMonth();
              const val = r[field];
              if (isNum(val) && numVal(val) >= 0) {
                 sums[m] += numVal(val); counts[m]++;
              }
            }
          });

          for (let m = 0; m < 12; m++) {
            if (counts[m] > 0) {
              let val = useSum ? sums[m] : (sums[m] / counts[m]);
              data[m] = parseFloat((val * multiplier).toFixed(2));
            }
          }

          let color = PALETTE[idx % PALETTE.length];
          if (customColors) {
            if (customColors[yr]) color = customColors[yr];
            else if (Array.isArray(customColors) && customColors[idx]) color = customColors[idx];
          } else {
            if (yr === 2025) color = '#0ea5e9';
            if (yr === 2026) color = '#1e3a8a';
          }

          datasets.push({
            label: yr.toString(),
            data: data,
            borderColor: color,
            backgroundColor: color,
            tension: 0.4,
            fill: false,
            spanGaps: true,
            borderWidth: 3,
            borderDash: [3, 3],
            pointRadius: 3,
            pointHoverRadius: 6
          });
        });
        return datasets;
      }

      // ==========================================
    // MODULE: UPLOADER
    // ==========================================
    const Uploader = {
      pendingFiles: [],
      init() {
        if (els.fileInput) {
          els.fileInput.addEventListener('change', e => {
            if (e.target.files.length > 0) this.queueFiles(Array.from(e.target.files));
          });
        }
        if (els.hiddenFileInput) {
          els.hiddenFileInput.addEventListener('change', e => {
            if (e.target.files.length > 0) this.queueFiles(Array.from(e.target.files));
          });
        }

        if (els.uploadZone) {
          ['dragenter', 'dragover'].forEach(ev => els.uploadZone.addEventListener(ev, e => {
            e.preventDefault(); els.uploadZone.classList.add('drag');
          }));
          ['dragleave', 'drop'].forEach(ev => els.uploadZone.addEventListener(ev, e => {
            e.preventDefault(); els.uploadZone.classList.remove('drag');
          }));
          els.uploadZone.addEventListener('drop', e => {
            if (e.dataTransfer.files.length > 0) this.queueFiles(Array.from(e.dataTransfer.files));
          });
        }

        if (els.resetBtn) {
          els.resetBtn.addEventListener('click', () => {
            if (els.dashboard) els.dashboard.style.display = 'none';
            if (els.uploadZone) els.uploadZone.style.display = 'block';
            if (els.resetBtn) els.resetBtn.style.display = 'none';
            this.resetUploadState();
            App.raw = { indicadores: [], coo: [], registros: [], razones: [] };
            LocalDB.clear();
          });
        }
      },
      resetUploadState() {
        this.pendingFiles = [];
        if (els.fileNameLabel) els.fileNameLabel.textContent = 'Sin archivos cargados';
        if (els.uploadStatus) els.uploadStatus.style.display = 'none';
        if (els.uploadError) {
          els.uploadError.textContent = '';
          els.uploadError.style.display = 'none';
        }
        if (els.fileBtn) els.fileBtn.style.display = 'inline-block';
        if (els.fileInput) els.fileInput.value = '';
        if (els.hiddenFileInput) els.hiddenFileInput.value = '';
      },
      async queueFiles(newFiles) {
        els.uploadError.style.display = 'none';
        const existingNames = this.pendingFiles.map(f => f.name.toLowerCase());
        const uniqueNew = newFiles.filter(f => !existingNames.includes(f.name.toLowerCase()));
        this.pendingFiles = this.pendingFiles.concat(uniqueNew);

        let hasReporte = false, hasStatus = false, hasIT = false;
        this.pendingFiles.forEach(f => {
          const u = f.name.toUpperCase();
          if (u.includes('REPORTE')) hasReporte = true;
          if (u.includes('STATUS')) hasStatus = true;
          if (u.includes('AHORRO') || u.includes('ARANCEL') || u.includes('IT')) hasIT = true;
        });

        els.uploadStatus.style.display = 'block';
        let statusMsg = 'Archivos en cola: ' + this.pendingFiles.map(f => f.name).join(', ') + '.<br/>';

        if (hasReporte && hasStatus && hasIT) {
          statusMsg = '�Los 3 archivos han sido cargados! Procesando...';
          els.uploadStatus.innerHTML = statusMsg;
          const filesToProcess = [...this.pendingFiles];
          this.pendingFiles = [];
          await this.handleFiles(filesToProcess);
        } else if (this.pendingFiles.length === 1 && !hasReporte && !hasStatus && !hasIT) {
          statusMsg = 'Procesando archivo �nico (Consolidado)...';
          els.uploadStatus.innerHTML = statusMsg;
          const filesToProcess = [...this.pendingFiles];
          this.pendingFiles = [];
          await this.handleFiles(filesToProcess);
        } else {
          const missing = [];
          if (!hasReporte) missing.push('REPORTE.xls');
          if (!hasStatus) missing.push('STATUS.xlsx');
          if (!hasIT) missing.push('ahorro arancel.xls');
          statusMsg += `<strong style="color:var(--yellow)">Faltan: ${missing.join(', ')}</strong> (Selecciona m�s archivos).`;
          els.uploadStatus.innerHTML = statusMsg;
        }
      },
      async handleFiles(files) {
        els.uploadError.style.display = 'none';
        els.uploadStatus.style.display = 'block';
        els.uploadStatus.textContent = 'Procesando y consolidando archivos...';

        try {
          const filePromises = files.map(file => {
            return new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = (e) => {
                try {
                  const data = new Uint8Array(e.target.result);
                  const decoder = new TextDecoder('latin1');
                  const textSnippet = decoder.decode(data.slice(0, 1000)).toLowerCase();
                  let wb = null, htmlText = null, tsvText = null;
                  const isBinary = data.slice(0, 1024).some(b => b === 0);

                  if (!isBinary && (textSnippet.includes('<table') || textSnippet.includes('<html'))) htmlText = decoder.decode(data);
                  else if (!isBinary && textSnippet.includes('\t') && (file.name.endsWith('.xls') || file.name.endsWith('.txt'))) tsvText = decoder.decode(data);
                  else wb = XLSX.read(data, { type: 'array', cellDates: true });

                  resolve({ name: file.name, wb: wb, htmlText: htmlText, tsvText: tsvText });
                } catch (err) { reject(new Error(`Error al analizar ${file.name}: ${err.message}`)); }
              };
              reader.onerror = () => reject(new Error(`Error al leer ${file.name}`));
              reader.readAsArrayBuffer(file);
            });
          });

          const results = await Promise.all(filePromises);
          let fileReporte, fileStatus, fileIT;
          results.forEach(res => {
            const upperName = res.name.toUpperCase();
            if (upperName.includes('REPORTE')) fileReporte = res;
            else if (upperName.includes('STATUS')) fileStatus = res;
            else if (upperName.includes('COO') || upperName.includes('AHORRO') || upperName.includes('ARANCEL') || upperName.includes('IT')) fileIT = res;
          });

          if (!fileReporte && files.length === 1) fileReporte = results[0];

          if (fileReporte && fileReporte.wb && fileReporte.wb.SheetNames.map(n => n.toLowerCase().trim()).includes('indicadores') && files.length === 1) {
            const festivosSheetName = fileReporte.wb.SheetNames.find(n => n.toLowerCase().includes('festivo'));
            if (festivosSheetName) {
              const festivosRaw = XLSX.utils.sheet_to_json(fileReporte.wb.Sheets[festivosSheetName], { header: 1, defval: null });
              let newSet = new Set();
              festivosRaw.forEach(row => {
                row.forEach(cell => {
                  const d = parseExcelDateSafe(cell);
                  if (d) {
                    newSet.add(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
                  }
                });
              });
              if (newSet.size > 0) holidaysSet = newSet;
            }
            App.raw.indicadores = parseIndicadoresGrouped(fileReporte.wb);
            App.raw.coo = normalizeRows(safeSheet(fileReporte.wb, 'COO'));
            App.raw.registros = normalizeRows(safeSheet(fileReporte.wb, 'Registros'));
            App.raw.razones = normalizeRows(safeSheet(fileReporte.wb, 'Razones'));
          } else {
            if (!fileReporte || !fileStatus || !fileIT) throw new Error('Carga incompleta. Se necesitan los 3 archivos corporativos.');

            if (fileReporte.htmlText) {
              App.raw.indicadores = parseReporteHTML(fileReporte.htmlText);
              App.raw.razones = extractRazones(fileReporte.htmlText);
            } else {
              const festivosSheetName = fileReporte.wb.SheetNames.find(n => n.toLowerCase().includes('festivo'));
              if (festivosSheetName) {
                const festivosRaw = XLSX.utils.sheet_to_json(fileReporte.wb.Sheets[festivosSheetName], { header: 1, defval: null });
                let newSet = new Set();
                festivosRaw.forEach(row => {
                  row.forEach(cell => {
                    const d = parseExcelDateSafe(cell);
                    if (d) {
                      newSet.add(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
                    }
                  });
                });
                if (newSet.size > 0) holidaysSet = newSet;
              }
              App.raw.indicadores = parseIndicadoresGrouped(fileReporte.wb);
              App.raw.razones = [];
            }

            const wbStatus = fileStatus.wb;
            const statusSheetName = wbStatus.SheetNames.find(n => n.toLowerCase().includes('rim') || n.toLowerCase().includes('data')) || wbStatus.SheetNames[0];
            const statusRaw = XLSX.utils.sheet_to_json(wbStatus.Sheets[statusSheetName], { defval: null });

            App.raw.registros = statusRaw.map(r => {
              const normKey = (k) => k.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
              const nr = {};
              for (let k in r) nr[normKey(k)] = r[k];
              const getV = (...keys) => {
                for (let k of keys) if (nr[k] !== undefined && nr[k] !== null && nr[k] !== '') return nr[k];
                return null;
              };

              // Columna S: Fecha de Solicitud (F. SOLICITUD RIM ENVIADA AR)
              const d1 = parseExcelDateSafe(getV('fsolicitudrimenviadaar', 'fechasolicitudrimenviadaaar', 'fechasolicitud'));
              // Columna Q: Fecha de Aprobación (APROBACION)
              const d2 = parseExcelDateSafe(getV('aprobacion', 'fechaaprobacion'));
              let t = 0, monthStr = '';
              if (d1 && d2) {
                t = getWorkingDays(d1, d2);
              }
              // Determinar mes prioritariamente por la Fecha de Solicitud enviada (Columna S: d1)
              const dRef = d1 || d2;
              if (dRef instanceof Date && !isNaN(dRef)) {
                const monthNames = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
                monthStr = monthNames[dRef.getMonth()];
              }

              const negVal = String(getV('negacion') || '').toUpperCase();
              const regAp = String(getV('registroaprobado') || '').toUpperCase();
              let estadoCalculado = 'PENDIENTE';
              if (negVal.includes('SI') || negVal.includes('ERROR') || regAp.includes('ERROR') || regAp.includes('NEGADO')) estadoCalculado = 'NEGADO';
              else if (regAp.startsWith('REG') || regAp === 'OK' || getV('aprobacion') !== null) estadoCalculado = 'APROBADO';
              else if (getV('requerimientoentidad') !== null) estadoCalculado = 'REQUERIDO';

              return {
                sku: getV('producto', 'pedido'),
                noregistro: getV('registroaprobado', 'noregistro', 'documento') || 'PENDIENTE',
                vistobueno: getV('vobo'),
                estado: estadoCalculado,
                tiempo: t,
                mes: monthStr,
                fechasolicitud: d1,
                fechaaprobacion: d2,
                razones: getV('razonnegacon', 'razonrequerimiento', 'observacionparasiaco')
              };
            }).filter(r => r.sku);

            let itRaw = [];
            if (fileIT.tsvText) itRaw = parseTSV(fileIT.tsvText);
            else if (fileIT.wb) {
              const sheetName = fileIT.wb.SheetNames.find(n => n.toUpperCase().trim() === 'COO') || fileIT.wb.SheetNames.find(n => n.toUpperCase().includes('COO')) || fileIT.wb.SheetNames[0];
              itRaw = XLSX.utils.sheet_to_json(fileIT.wb.Sheets[sheetName], { defval: null });
            }

            App.raw.coo = itRaw.map(r => {
              const normKey = (k) => k.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
              const nr = {};
              for (let k in r) nr[normKey(k)] = r[k];
              
              let mesStr = '';
              if (nr['mes']) {
                mesStr = String(nr['mes']).trim().toLowerCase();
              } else {
                const dLev = parseExcelDateSafe(nr['fechalev'] || nr['fecha'] || nr['fechaaperturado']);
                if (dLev instanceof Date && !isNaN(dLev)) {
                  const monthNames = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
                  mesStr = monthNames[dLev.getMonth()];
                }
              }

              let ahorro = 0;
              if (nr['ahorroenusd'] !== undefined && nr['ahorroenusd'] !== null && String(nr['ahorroenusd']).trim() !== '') {
                ahorro = parseFloat(String(nr['ahorroenusd']).replace(/[^0-9.-]/g, '')) || 0;
              } else if (nr['ahorro'] !== undefined && nr['ahorro'] !== null && String(nr['ahorro']).trim() !== '') {
                ahorro = parseFloat(String(nr['ahorro']).replace(/[^0-9.-]/g, '')) || 0;
              } else {
                const base = parseFloat(String(nr['basearancel'] || 0).replace(/[^0-9.-]/g, '')) || 0;
                const tasa = parseFloat(String(nr['tasa'] || 1).replace(',', '.')) || 1;
                const liq = parseFloat(String(nr['liqarancelpesos'] || 0).replace(/[^0-9.-]/g, '')) || 0;
                const arancelVal = parseFloat(String(nr['arancel'] || 0).replace(/[^0-9.-]/g, '')) || 0;
                const acuerdo = String(nr['acuerdo'] || '').trim();
                const sub = String(nr['subpartida'] || '').trim();
                if (acuerdo !== '') {
                  let standardRate = 0.10;
                  if (sub.startsWith('61') || sub.startsWith('62') || sub.startsWith('63')) standardRate = 0.15;
                  else if (sub.startsWith('84') || sub.startsWith('85') || sub.startsWith('90')) standardRate = 0.05;
                  ahorro = (base * standardRate) / tasa;
                } else if (arancelVal > 0) {
                  ahorro = Math.max(0, (base * arancelVal / 100 - liq) / tasa);
                }
              }

              const paisVal = String(nr['paisdeorigen'] || nr['paisorigen'] || nr['pais'] || '').trim().toUpperCase();
              const subpartidaVal = nr['subpartida'] !== undefined && nr['subpartida'] !== null ? String(nr['subpartida']).trim() : '';

              return {
                do: nr['doimp'] || nr['do'] || nr['pedido'],
                paisdeorigen: paisVal,
                subpartida: subpartidaVal,
                ahorroenusd: ahorro,
                mes: mesStr
              };
            }).filter(r => r.paisdeorigen && r.mes);

            // Parsear Planeación / DTA si está presente
            const fileDTA = results.find(r => r.name.toUpperCase().includes('PLANEACION') || r.name.toUpperCase().includes('DTA'));
            if (fileDTA && fileDTA.wb) {
              App.raw.dtas = parseDTA(fileDTA.wb);
            }

            // Parsear Clasificación si está presente
            const fileClasif = results.find(r => r.name.toUpperCase().includes('CLASIF') || (r.wb && r.wb.SheetNames.some(s => s.toLowerCase().includes('restricci') || s.toLowerCase().includes('general'))));
            if (fileClasif && fileClasif.wb) {
              App.raw.clasificacion = parseClasificacion(fileClasif.wb);
            }
          }

          LocalDB.save('lastSession', { raw: App.raw, fileName: files.map(f => f.name).join(', ') });
          
          // Generar default_data.js automáticamente al subir archivos
          const dataStr = "// Pre-built dataset\nwindow.DEFAULT_DATA = " + JSON.stringify({raw: App.raw});
          const blob = new Blob([dataStr], {type: "text/javascript"});
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = "default_data.js";
          a.click();

          FilterEngine.initFilters();
          ChartManager.renderAll();

          els.fileNameLabel.textContent = files.length > 1 ? `${files.length} archivos cargados` : files[0].name;
          els.uploadZone.style.display = 'none';
          els.dashboard.style.display = 'block';
          els.resetBtn.style.display = 'inline-block';

          showNotification('�Archivos procesados correctamente!', 'success');
        } catch (err) {
          console.error(err);
          showError(err.message || 'Error al procesar los archivos.');
          this.resetUploadState();
        }
      }
    };

    // ==========================================
    // MODULE: FILTER ENGINE
    // ==========================================
    var FilterEngine = window.FilterEngine = {
      saveFilters() {
        try {
          const filtersObj = {
            admin: Array.from(App.filters.admin),
            linea: Array.from(App.filters.linea),
            modo: Array.from(App.filters.modo),
            year: Array.from(App.filters.year),
            dateFrom: document.getElementById('dateFrom') ? document.getElementById('dateFrom').value : null,
            dateTo: document.getElementById('dateTo') ? document.getElementById('dateTo').value : null,
            dataSig: this.dataSignature()
          };
          sessionStorage.setItem(this.storageKey(), JSON.stringify(filtersObj));
        } catch(e) {}
      },
      // Cada módulo (Procesos, Agilidad, DTAS...) tiene sus propios filtros: lo que se filtra en uno no afecta a los demás.
      // Al abrir el dashboard de nuevo o recargar con F5 se parte siempre del período completo.
      storageKey() {
        const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
        return 'siaco_3m_filters:' + page;
      },
      loadFilters() {
        try {
          if (!this._sessionChecked) {
            this._sessionChecked = true;
            try { localStorage.removeItem('siaco_3m_filters'); } catch (e) {}   // versión anterior: persistía para siempre
            const nav = (performance.getEntriesByType && performance.getEntriesByType('navigation') || [])[0];
            if (nav && nav.type === 'reload') sessionStorage.removeItem(this.storageKey());
          }
          const saved = JSON.parse(sessionStorage.getItem(this.storageKey()));
          if (saved) {
            App.filters.admin = new Set(saved.admin || []);
            App.filters.linea = new Set(saved.linea || []);
            App.filters.modo = new Set(saved.modo || []);
            App.filters.year = new Set(saved.year || []);
            return saved;
          }
        } catch(e) {}
        return null;
      },
      // Todas las fechas "de calendario" que usan los filtros (indicadores + registros RIM)
      dataDates() {
        const out = [];
        const add = (arr, ...fields) => (arr || []).forEach(r => fields.forEach(f => {
          const d = r[f];
          if (d instanceof Date && !isNaN(d)) out.push(d);
        }));
        add(App.raw.indicadores, 'fechaaperturado');
        add(App.raw.registros, 'fechasolicitud', 'fechaaprobacion');
        return out;
      },
      // Identifica la versión de los datos cargados: si cambia, el rango de fechas guardado ya no es válido
      dataSignature() {
        const dates = this.dataDates();
        if (!dates.length) return '';
        let min = dates[0].getTime(), max = min;
        dates.forEach(d => { const t = d.getTime(); if (t < min) min = t; if (t > max) max = t; });
        return [min, max, (App.raw.indicadores || []).length, (App.raw.registros || []).length].join('|');
      },
      // Corte de visualización: no se muestra ningún dato con fecha igual o posterior a este día.
      // Para mostrar todo de nuevo, poner hideFrom = null (los Excel y default_data.js no se modifican).
      hideFrom: new Date(2026, 11, 1),   // 1 de diciembre de 2026 (se muestra hasta el 30 de noviembre)
      applyCutoff() {
        const cut = this.hideFrom;
        if (!(cut instanceof Date) || isNaN(cut) || !App.raw) return;
        const isCut = (d) => d instanceof Date && !isNaN(d) && d >= cut;
        const nullDates = (r) => Object.keys(r).forEach(k => { if (isCut(r[k])) r[k] = null; });

        // Indicadores: DOs creados desde el corte se excluyen; los levantados/llegados desde el corte quedan como pendientes
        if (Array.isArray(App.raw.indicadores)) {
          App.raw.indicadores = App.raw.indicadores.filter(r => !isCut(r['fechaaperturado']));
          const derivadosLevante = ['tiempoagilidad', 'tiempolevantellegada', 'tiempofacturacion', 'cumpleagilidad',
            'cumplefacturacion', 'responsableagilidad', 'justificacionagilidad', 'responsablefacturacion', 'justificacionfacturacion',
            'tiempoinspeccion', 'cumpleinspeccion', 'detalleinspeccion', 'justificacioninspeccion'];
          App.raw.indicadores.forEach(r => {
            if (isCut(r['fechadelevante'])) {
              r['fechadelevante'] = 'PENDIENTE';
              derivadosLevante.forEach(k => { if (k in r) r[k] = null; });
            }
            if (isCut(r['fecharealdellegada'])) r['fecharealdellegada'] = 'PENDIENTE';
          });
        }
        // Registros (STATUS)
        if (Array.isArray(App.raw.registros)) {
          App.raw.registros = App.raw.registros.filter(r => !isCut(r['fechasolicitud']));
          App.raw.registros.forEach(nullDates);
        }
        // DTAs
        if (Array.isArray(App.raw.dtas)) {
          App.raw.dtas.forEach(r => {
            const levCortado = isCut(r['fechadelevante']);
            nullDates(r);
            if (levCortado) { r['dias_ingresozf_a_levante'] = null; r['dias_levante_a_llegadareal'] = null; }
          });
        }
        // Clasificación
        const cl = App.raw.clasificacion;
        if (cl && Array.isArray(cl.datosGenerales)) {
          cl.datosGenerales = cl.datosGenerales.filter(r => !isCut(r['fechacreacion']));
          cl.datosGenerales.forEach(nullDates);
        }
      },
      initFilters() {
        this.applyCutoff();
        const admins = uniqueSorted(App.raw.indicadores.map(r => r['administracion']));
        const lineas = uniqueSorted(App.raw.indicadores.map(r => r['lineadenegocio']));
        const modos = uniqueSorted(App.raw.indicadores.map(r => r['mododetransporte']));
        const years = uniqueSorted(App.raw.indicadores.map(r => {
          const d = r['fechaaperturado'];
          return (d instanceof Date && !isNaN(d)) ? d.getFullYear().toString() : null;
        }));

        const savedFilters = this.loadFilters();
        if (!savedFilters) {
          App.filters.admin = new Set();
          App.filters.linea = new Set();
          App.filters.modo = new Set();
          App.filters.year = new Set();
        }

        const chipAdminEl = document.getElementById('chipAdmin');
        const chipLineaEl = document.getElementById('chipLinea');
        const chipModoEl = document.getElementById('chipModo');
        const chipYearEl = document.getElementById('chipYear');

        if (chipAdminEl) this.chipRow(chipAdminEl, admins, 'admin', savedFilters ? savedFilters.admin : null);
        if (chipLineaEl) this.chipRow(chipLineaEl, lineas, 'linea', savedFilters ? savedFilters.linea : null);
        if (chipModoEl) this.chipRow(chipModoEl, modos, 'modo', savedFilters ? savedFilters.modo : null);
        if (chipYearEl) this.chipRow(chipYearEl, years, 'year', savedFilters ? savedFilters.year : null);

        const dates = this.dataDates();
        if (dates.length) {
          const times = dates.map(d => d.getTime());
          const min = new Date(Math.min(...times));
          const max = new Date(Math.max(...times));
          // El rango guardado solo se reutiliza si los datos no han cambiado desde que se guardó
          const keepSavedRange = !!(savedFilters && savedFilters.dataSig && savedFilters.dataSig === this.dataSignature());
          const elFrom = document.getElementById('dateFrom');
          const elTo = document.getElementById('dateTo');
          if (elFrom) elFrom.value = (keepSavedRange && savedFilters.dateFrom) ? savedFilters.dateFrom : fmtDateUTC(min);
          if (elTo) elTo.value = (keepSavedRange && savedFilters.dateTo) ? savedFilters.dateTo : fmtDateUTC(max);
          if (savedFilters && !keepSavedRange) this.saveFilters();
        }

        if (!this._listenersInit) {
          const elFrom = document.getElementById('dateFrom');
          const elTo = document.getElementById('dateTo');
          const elClear = document.getElementById('clearFiltersBtn');
          if (elFrom) elFrom.addEventListener('change', () => { this.saveFilters(); ChartManager.renderAll(); this.updateBadge(); });
          if (elTo) elTo.addEventListener('change', () => { this.saveFilters(); ChartManager.renderAll(); this.updateBadge(); });
          if (elClear) elClear.addEventListener('click', () => this.clearAllFilters());
          this._listenersInit = true;
        }
        this.updateBadge();
      },
      clearAllFilters() {
        try { sessionStorage.removeItem(this.storageKey()); } catch(e) {}
        App.filters.admin = new Set();
        App.filters.linea = new Set();
        App.filters.modo = new Set();
        App.filters.year = new Set();
        this.initFilters();
        if (App.chartFilters) {
          for (const key in App.chartFilters) {
            App.chartFilters[key] = { label: null, month: null, year: null };
          }
        }
        if (App._clasifFilters) {
          App._clasifFilters = null;
        }
        if (App._cooFilters) {
          App._cooFilters = { mes: new Set(), pais: new Set(), sub: new Set() };
        }
        ChartManager.renderAll();
        this.updateBadge();
      },
      updateBadge() {
        const badge = document.getElementById('activeFiltersBadge');
        if (badge) badge.style.display = 'none';
      },
      chipRow(container, values, filterKey, initialSelected = null) {
        if (!container) return;
        container.innerHTML = '';
        const controls = document.createElement('div');
        controls.className = 'chip-controls';
        const btnAll = document.createElement('button');
        btnAll.className = 'chip-ctrl-btn'; btnAll.textContent = 'Todos';
        const btnNone = document.createElement('button');
        btnNone.className = 'chip-ctrl-btn'; btnNone.textContent = 'Ninguno';
        controls.appendChild(btnAll); controls.appendChild(btnNone);
        container.appendChild(controls);

        const chipsContainer = document.createElement('div');
        chipsContainer.className = 'chips-subrow';

        const isCustomSelected = Array.isArray(initialSelected) && initialSelected.length > 0;

        values.forEach(v => {
          const b = document.createElement('button');
          const isAct = isCustomSelected ? initialSelected.includes(v) : true;
          b.className = 'chip' + (isAct ? ' active' : '');
          b.textContent = v;
          b.dataset.value = v;
          b.addEventListener('click', () => {
            b.classList.toggle('active');
            if (b.classList.contains('active')) App.filters[filterKey].add(v);
            else App.filters[filterKey].delete(v);
            FilterEngine.saveFilters();
            ChartManager.renderAll();
          });
          chipsContainer.appendChild(b);
          if (isAct) App.filters[filterKey].add(v);
        });
        container.appendChild(chipsContainer);

        btnAll.addEventListener('click', () => {
          chipsContainer.querySelectorAll('.chip').forEach(chip => {
            chip.classList.add('active'); App.filters[filterKey].add(chip.dataset.value);
          });
          FilterEngine.saveFilters();
          ChartManager.renderAll();
        });
        btnNone.addEventListener('click', () => {
          chipsContainer.querySelectorAll('.chip').forEach(chip => {
            chip.classList.remove('active'); App.filters[filterKey].delete(chip.dataset.value);
          });
          FilterEngine.saveFilters();
          ChartManager.renderAll();
        });
      },
      filteredIndicadores(dateField = null) {
        const fromVal = document.getElementById('dateFrom').value;
        const toVal = document.getElementById('dateTo').value;
        const from = fromVal ? parseUTCDate(fromVal) : null;
        const to = toVal ? parseUTCDate(toVal) : null;
        return App.raw.indicadores.filter(r => {
          if (App.filters.admin.size && !App.filters.admin.has(r['administracion'])) return false;
          if (App.filters.linea.size && !App.filters.linea.has(r['lineadenegocio'])) return false;
          if (App.filters.modo.size && !App.filters.modo.has(r['mododetransporte'])) return false;
          const d = (dateField ? r[dateField] : null) || r['fechaaperturado'];
          if (App.filters.year && App.filters.year.size) {
            const yrStr = (d instanceof Date && !isNaN(d)) ? d.getFullYear().toString() : '';
            if (!App.filters.year.has(yrStr)) return false;
          }
          if (from && d instanceof Date && d < from) return false;
          if (to && d instanceof Date && d >= new Date(to.getTime() + 86400000)) return false;
          return true;
        });
      }
    };

    // ==========================================
    // MODULE: CHART MANAGER
    // ==========================================
    var ChartManager = window.ChartManager = {
      _rafId: null,
      forceRenderEverything() {
        if (typeof this.renderProcesos === 'function') { try { this.renderProcesos(); } catch(e) { console.warn(e); } }
        if (typeof this.renderAgilidad === 'function') { try { this.renderAgilidad(); } catch(e) { console.warn(e); } }
        if (typeof this.renderFacturacion === 'function') { try { this.renderFacturacion(); } catch(e) { console.warn(e); } }
        if (typeof this.renderInspeccion === 'function') { try { this.renderInspeccion(); } catch(e) { console.warn(e); } }
        if (typeof this.renderRegistros === 'function') { try { this.renderRegistros(); } catch(e) { console.warn(e); } }
        if (typeof this.renderCOO === 'function') { try { this.renderCOO(); } catch(e) { console.warn(e); } }
        if (typeof this.renderDTAS === 'function') { try { this.renderDTAS(); } catch(e) { console.warn(e); } }
        if (typeof this.renderClasificacion === 'function') { try { this.renderClasificacion(); } catch(e) { console.warn(e); } }
      },
      renderAll(targetTab = null) {
        const activePane = document.querySelector('.tab-pane.active') || document.querySelector('.tab-pane');
        const activeBtn = document.querySelector('.menu-btn.active');
        const tabId = targetTab || (activePane ? activePane.id : (activeBtn ? activeBtn.dataset.tab : 'tab-procesos'));

        try {
          if (tabId === 'tab-procesos' && typeof this.renderProcesos === 'function') this.renderProcesos();
          else if (tabId === 'tab-agilidad' && typeof this.renderAgilidad === 'function') this.renderAgilidad();
          else if (tabId === 'tab-facturacion' && typeof this.renderFacturacion === 'function') this.renderFacturacion();
          else if (tabId === 'tab-inspeccion' && typeof this.renderInspeccion === 'function') this.renderInspeccion();
          else if (tabId === 'tab-registros' && typeof this.renderRegistros === 'function') this.renderRegistros();
          else if (tabId === 'tab-coo' && typeof this.renderCOO === 'function') this.renderCOO();
          else if (tabId === 'tab-dtas' && typeof this.renderDTAS === 'function') this.renderDTAS();
          else if (tabId === 'tab-clasificacion' && typeof this.renderClasificacion === 'function') this.renderClasificacion();
          else if (tabId === 'tab-datos' && typeof renderTable === 'function') renderTable();
        } catch (err) {
          console.error(`Error en renderizado de pestaña ${tabId}:`, err);
        }
        
        if (FilterEngine && typeof FilterEngine.updateBadge === 'function') {
          FilterEngine.updateBadge();
        }
      },
      renderSubTable(tbodyId, rows, fields, mod = '') {
        const tbody = document.getElementById(tbodyId);
        if (!tbody) return;
        const container = tbody.closest('.pbi-table-scroll');
        if (container && container._onScroll) {
          container.removeEventListener('scroll', container._onScroll);
          container._onScroll = null;
          container.scrollTop = 0;
        }
        tbody.innerHTML = '';
        if (!rows.length) {
          tbody.innerHTML = `<tr><td colspan="${fields.length}" style="text-align:center;color:var(--text-light)">No hay datos</td></tr>`;
          return;
        }

        const CHUNK_SIZE = 50;
        let currentIndex = 0;
        const appendRows = (start, end) => {
          const fragment = document.createDocumentFragment();
          rows.slice(start, end).forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = fields.map(f => {
              let val = r[f];
              if (f === 'responsable') val = r['responsable' + mod] || r['responsable'] || r['responsable.1'] || r['responsable.2'];
              if (f.startsWith('justificacion')) val = r[f] || r['justificacion' + mod] || r['justificacion'] || r['justificacion.1'];
              if (val instanceof Date) return `<td>${fmtDateUTC(val)}</td>`;
              return `<td>${val !== null && val !== undefined ? val : '-'}</td>`;
            }).join('');
            fragment.appendChild(tr);
          });
          tbody.appendChild(fragment);
        };

        appendRows(0, CHUNK_SIZE);
        currentIndex = CHUNK_SIZE;

        if (rows.length > CHUNK_SIZE && container) {
          const onScroll = () => {
            if (container.scrollHeight - container.scrollTop - container.clientHeight < 50) {
              if (currentIndex < rows.length) {
                const nextIndex = Math.min(currentIndex + CHUNK_SIZE, rows.length);
                appendRows(currentIndex, nextIndex);
                currentIndex = nextIndex;
              }
            }
          };
          container.addEventListener('scroll', onScroll);
          container._onScroll = onScroll;
        }
      },
      renderModuloKPI(config) {
        let baseRows = FilterEngine.filteredIndicadores(config.campoFecha);

        if (config.mod === 'agilidad' || config.mod === 'facturacion') {
          baseRows = baseRows.filter(r => r.fechadelevante instanceof Date && !isNaN(r.fechadelevante));
        }

        if (!App.chartFilters) App.chartFilters = {};
        if (!App.chartFilters[config.mod]) App.chartFilters[config.mod] = { label: null, month: null, year: null };

        const monthOrder = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

        let donutFilteredRows = [...baseRows];
        if (App.chartFilters[config.mod].month && App.chartFilters[config.mod].year) {
          donutFilteredRows = donutFilteredRows.filter(r => {
             const d = r[config.campoFecha];
             if (!(d instanceof Date) || isNaN(d)) return false;
             const mStr = monthOrder[d.getMonth()];
             const yStr = String(d.getFullYear());
             return mStr.toLowerCase() === App.chartFilters[config.mod].month.toLowerCase() && yStr === App.chartFilters[config.mod].year;
          });
        }
        
        let lineFilteredRows = [...baseRows];
        if (App.chartFilters[config.mod].label) {
          lineFilteredRows = lineFilteredRows.filter(r => String(r[config.campoCumplimiento]).toUpperCase() === App.chartFilters[config.mod].label.toUpperCase());
        }

        let fullyFilteredRows = lineFilteredRows.filter(r => donutFilteredRows.includes(r));

        this.barChart(config.chartDona, countBy(donutFilteredRows, config.campoCumplimiento, config.keepDonaBlanks), 'doughnut', (label) => {
          if (label && App.chartFilters[config.mod].label !== label) {
            App.chartFilters[config.mod].label = label;
          } else {
            App.chartFilters[config.mod].label = null;
          }
          this.renderModuloKPI(config);
        }, App.chartFilters[config.mod].label);

        let reqRows = fullyFilteredRows;
        if (config.requiredField) {
          reqRows = fullyFilteredRows.filter(r => r[config.requiredField] !== null && r[config.requiredField] !== undefined && String(r[config.requiredField]).trim() !== '');
        }

        const valoresTiempo = reqRows.map(r => r[config.campoTiempo]).filter(v => isNum(v) && numVal(v) >= 0);
        let tiempoAvg = valoresTiempo.length ? valoresTiempo.reduce((a, b) => a + numVal(b), 0) / valoresTiempo.length : 0;
        
        if (config.multiplier) {
          tiempoAvg *= config.multiplier;
        }

        const elTT = document.getElementById(config.elTT);
        const elDT = document.getElementById(config.elDT);
        if (elTT) elTT.textContent = tiempoAvg.toFixed(2).replace('.', ',');

        let dtRows = fullyFilteredRows;
        if (config.dtRequiresFechaLevante) {
          dtRows = dtRows.filter(r => r.fechadelevante instanceof Date && !isNaN(r.fechadelevante));
        }
        let dtCount = dtRows.length;
        if (config.dtFilterField) {
          if (config.dtFilterValue) {
            dtCount = dtRows.filter(r => String(r[config.dtFilterField]).toUpperCase() === String(config.dtFilterValue).toUpperCase()).length;
          } else {
            dtCount = dtRows.filter(r => {
              const v = r[config.dtFilterField];
              return v !== null && v !== undefined && String(v).trim() !== '';
            }).length;
          }
        }
        if (elDT) elDT.textContent = fmtInt(dtCount);

        const years = getYearsForRows(lineFilteredRows);
        this.renderLineChart(config.chartLinea, getLineDatasets(lineFilteredRows, years, config.campoTiempo, config.campoFecha, false, config.multiplier || 1, config.requiredField), (month, year) => {
          if (month && year && (App.chartFilters[config.mod].month !== month || App.chartFilters[config.mod].year !== year)) {
              App.chartFilters[config.mod].month = month;
              App.chartFilters[config.mod].year = year;
          } else {
              App.chartFilters[config.mod].month = null;
              App.chartFilters[config.mod].year = null;
          }
          this.renderModuloKPI(config);
        }, App.chartFilters[config.mod].month, App.chartFilters[config.mod].year);

        if (config.chartJust && document.getElementById(config.chartJust)) {
          this.barChart(config.chartJust, countBy(fullyFilteredRows.filter(r => String(r[config.campoCumplimiento]).toUpperCase() === 'NO'), config.campoJustificacion), 'pie', (justLabel) => {
            if (justLabel && App.chartFilters[config.mod].justLabel !== justLabel) {
              App.chartFilters[config.mod].justLabel = justLabel;
            } else {
              App.chartFilters[config.mod].justLabel = null;
            }
            this.renderModuloKPI(config);
          }, App.chartFilters[config.mod] ? App.chartFilters[config.mod].justLabel : null, 'right');
        }

        if (config.tblJust) {
          const tblJust = document.getElementById(config.tblJust);
          if (tblJust) {
            tblJust.innerHTML = '';
            const fromVal = document.getElementById('dateFrom').value;
            const toVal = document.getElementById('dateTo').value;
            const from = fromVal ? parseUTCDate(fromVal) : null;
            const to = toVal ? parseUTCDate(toVal) : null;

            let nonCompliant = fullyFilteredRows.filter(r => String(r[config.campoCumplimiento]).toUpperCase() === 'NO' && r[config.campoJustificacion]);
            if (App.chartFilters[config.mod] && App.chartFilters[config.mod].justLabel) {
              const selJust = String(App.chartFilters[config.mod].justLabel).toUpperCase();
              nonCompliant = nonCompliant.filter(r => String(r[config.campoJustificacion] || '').toUpperCase() === selJust);
            }

            const grouped = {};
            nonCompliant.forEach(r => {
              let d = config.campoFecha ? r[config.campoFecha] : (r['fechaaperturado'] || r['fechasolicitud']);
              if (from && d instanceof Date && d < from) return;
              if (to && d instanceof Date && d >= new Date(to.getTime() + 86400000)) return;

              const mKey = d instanceof Date && !isNaN(d) ? monthKey(d) : '0000-00';

              const responsable = r[config.campoJustificacion] || 'SIN RESPONSABLE';
              const causal = (config.campoCausal && r[config.campoCausal]) ? r[config.campoCausal] : 'SIN CAUSAL';

              const key = `${mKey}::${responsable}::${causal}`;
              if (!grouped[key]) {
                grouped[key] = {
                  monthKey: mKey,
                  monthLabel: d instanceof Date && !isNaN(d) ? monthLabel(mKey) : 'N/A',
                  responsable: responsable,
                  causal: causal,
                  count: 0
                };
              }
              grouped[key].count++;
            });

            let rowsData = Object.values(grouped);
            rowsData.sort((a, b) => {
              if (a.monthKey !== b.monthKey) return a.monthKey.localeCompare(b.monthKey);
              return b.count - a.count;
            });

            if (rowsData.length > 0) {
              const fragment = document.createDocumentFragment();
              const selRowKey = App.chartFilters[config.mod] ? App.chartFilters[config.mod].selectedRowKey : null;

              rowsData.forEach((r, idx) => {
                const tr = document.createElement('tr');
                tr.style.cursor = 'pointer';
                const rowKey = `${r.monthKey}::${r.responsable}::${r.causal}`;
                if (selRowKey === rowKey) {
                  tr.classList.add('selected-row');
                  tr.style.backgroundColor = 'rgba(0, 94, 187, 0.15)';
                }

                tr.innerHTML = `
                    <td>${idx + 1}</td>
                    <td style="text-transform:capitalize; white-space:nowrap;">${r.monthLabel}</td>
                    <td>${r.responsable}</td>
                    <td>${r.causal}</td>
                    <td style="text-align:center; font-weight:bold;">${r.count}</td>
                  `;

                tr.addEventListener('click', () => {
                  if (App.chartFilters[config.mod].selectedRowKey === rowKey) {
                    App.chartFilters[config.mod].selectedRowKey = null;
                    App.chartFilters[config.mod].selectedCausal = null;
                    App.chartFilters[config.mod].selectedResponsable = null;
                    App.chartFilters[config.mod].selectedMonthKey = null;
                  } else {
                    App.chartFilters[config.mod].selectedRowKey = rowKey;
                    App.chartFilters[config.mod].selectedCausal = r.causal;
                    App.chartFilters[config.mod].selectedResponsable = r.responsable;
                    App.chartFilters[config.mod].selectedMonthKey = r.monthKey;
                  }
                  this.renderModuloKPI(config);
                });

                fragment.appendChild(tr);
              });
              tblJust.appendChild(fragment);
            } else {
              tblJust.innerHTML = '<tr><td colspan="5" style="text-align:center;">Sin registros</td></tr>';
            }
          }
        }
        if (config.tblDetalle && config.columnasTabla) {
          let tableRows = fullyFilteredRows.filter(r => {
            const isNo = String(r[config.campoCumplimiento] || '').toUpperCase() === 'NO';
            const hasJust = !!(r[config.campoJustificacion] || r[config.campoCausal]);
            return isNo || hasJust;
          });

          if (config.tblFilterField && config.tblFilterValue) {
             tableRows = tableRows.filter(r => String(r[config.tblFilterField]).toUpperCase() === String(config.tblFilterValue).toUpperCase());
          }
          if (App.chartFilters[config.mod] && App.chartFilters[config.mod].justLabel) {
             const selJust = String(App.chartFilters[config.mod].justLabel).toUpperCase();
             tableRows = tableRows.filter(r => {
               const val = r[config.campoJustificacion] || r['responsable' + config.mod] || r['responsable'];
               return String(val || '').toUpperCase() === selJust;
             });
          }
          if (App.chartFilters[config.mod] && App.chartFilters[config.mod].selectedRowKey) {
             const selResp = String(App.chartFilters[config.mod].selectedResponsable || '').toUpperCase();
             const selCausal = String(App.chartFilters[config.mod].selectedCausal || '').toUpperCase();
             const selMKey = App.chartFilters[config.mod].selectedMonthKey;

             tableRows = tableRows.filter(r => {
               const respVal = String(r[config.campoJustificacion] || r['responsable' + config.mod] || r['responsable'] || 'SIN RESPONSABLE').toUpperCase();
               const causalVal = String((config.campoCausal && r[config.campoCausal]) ? r[config.campoCausal] : 'SIN CAUSAL').toUpperCase();
               let match = (respVal === selResp && causalVal === selCausal);

               if (match && selMKey && selMKey !== '0000-00') {
                 const d = config.campoFecha ? r[config.campoFecha] : (r['fechaaperturado'] || r['fechasolicitud']);
                 if (d instanceof Date && !isNaN(d)) {
                   match = (monthKey(d) === selMKey);
                 }
               }
               return match;
             });
          }
          this.renderSubTable(config.tblDetalle, tableRows, config.columnasTabla, config.mod);
        }
      },
    };

    // ==========================================
    // MODULE: TABLE VIEW
    // ==========================================
    function renderTable() {
      let rawData = App.raw[App.tableState.activeSheet] || [];
      if (App.tableState.activeSheet === 'clasificacion') rawData = (App.raw.clasificacion && App.raw.clasificacion.datosGenerales) || [];
      else if (App.tableState.activeSheet === 'restricciones') rawData = (App.raw.clasificacion && App.raw.clasificacion.restriccionesLegales) || [];
      let filtered = rawData;
      
      // 1. Filter
      if (App.tableState.searchQuery) {
        filtered = rawData.filter(row => Object.values(row).some(v => String(v).toLowerCase().includes(App.tableState.searchQuery)));
      }
      
      // 2. Sort
      if (App.tableState.sortCol) {
        filtered = filtered.sort((a, b) => {
          let valA = a[App.tableState.sortCol];
          let valB = b[App.tableState.sortCol];
          if (valA instanceof Date && valB instanceof Date) return App.tableState.sortAsc ? valA - valB : valB - valA;
          if (typeof valA === 'number' && typeof valB === 'number') return App.tableState.sortAsc ? valA - valB : valB - valA;
          valA = String(valA || '').toLowerCase();
          valB = String(valB || '').toLowerCase();
          if (valA < valB) return App.tableState.sortAsc ? -1 : 1;
          if (valA > valB) return App.tableState.sortAsc ? 1 : -1;
          return 0;
        });
      }

      // 3. Pagination Math
      const totalPages = Math.max(1, Math.ceil(filtered.length / App.tableState.pageSize));
      if (App.tableState.currentPage > totalPages) App.tableState.currentPage = totalPages;

      const startIdx = (App.tableState.currentPage - 1) * App.tableState.pageSize;
      const endIdx = Math.min(startIdx + App.tableState.pageSize, filtered.length);
      const pageData = filtered.slice(startIdx, endIdx);

      // 4. Update Info Text
      const infoText = document.getElementById('tableRowsInfoText');
      if (infoText) {
        infoText.textContent = filtered.length > 0 ? `Mostrando ${startIdx + 1} a ${endIdx} de ${filtered.length} registros` : '0 registros';
      }

      // 5. Render Header
      const hRow = document.getElementById('premiumDataTableHeader');
      if (hRow) hRow.innerHTML = '';
      const bContainer = document.getElementById('premiumDataTableBody');
      if (bContainer) bContainer.innerHTML = '';

      if (!pageData.length) {
        if (hRow) hRow.innerHTML = '<th>Sin registros</th>';
        if (bContainer) bContainer.innerHTML = '<tr><td style="text-align: center; padding: 40px; color: var(--muted);">No hay datos para mostrar</td></tr>';
        const emptyPagination = document.getElementById('premiumPagination');
        if (emptyPagination) emptyPagination.innerHTML = '';
        return;
      }

      const headers = Object.keys(pageData[0]);
      headers.forEach(h => { 
        const th = document.createElement('th'); 
        th.textContent = h.toUpperCase();
        if (App.tableState.sortCol === h) {
          const icon = document.createElement('span');
          icon.className = 'sort-icon';
          icon.textContent = App.tableState.sortAsc ? '▲' : '▼';
          th.appendChild(icon);
        }
        th.addEventListener('click', () => {
          if (App.tableState.sortCol === h) {
            App.tableState.sortAsc = !App.tableState.sortAsc;
          } else {
            App.tableState.sortCol = h;
            App.tableState.sortAsc = true;
          }
          App.tableState.currentPage = 1;
          renderTable();
        });
        hRow.appendChild(th); 
      });

      // Helper for badges
      const getBadgeHTML = (val) => {
        const str = String(val).toUpperCase().trim();
        let colorClass = 'badge-neutral';
        if (['SI', 'CUMPLE', 'APROBADO', 'AUTORIZADO'].includes(str)) colorClass = 'badge-success';
        else if (['NO', 'NO CUMPLE', 'RECHAZADO'].includes(str)) colorClass = 'badge-danger';
        else if (['VENCIDO', 'PENDIENTE'].includes(str)) colorClass = 'badge-warning';
        else return null; // No es un badge
        return `<span class="status-badge ${colorClass}">${val}</span>`;
      };

      // 6. Render Rows
      pageData.forEach(row => {
        const tr = document.createElement('tr');
        headers.forEach(h => {
          const td = document.createElement('td'); 
          const val = row[h];
          if (val instanceof Date) td.textContent = val.toLocaleDateString('es-CO');
          else if (typeof val === 'number') td.textContent = h.includes('ahorro') ? fmtUSD(val) : val.toLocaleString('es-CO');
          else if (val !== null && val !== undefined) {
            const badgeHTML = getBadgeHTML(val);
            if (badgeHTML) td.innerHTML = badgeHTML;
            else td.textContent = val;
          } else {
            td.textContent = '-';
          }
          tr.appendChild(td);
        });
        bContainer.appendChild(tr);
      });

      // 7. Render Premium Pagination
      const paginationContainer = document.getElementById('premiumPagination');
      if (paginationContainer) {
        paginationContainer.innerHTML = '';
        
        const createBtn = (text, isPage, disabled = false, active = false, onClick = null) => {
          if (!isPage) {
            const span = document.createElement('span');
            span.className = 'page-ellipsis';
            span.textContent = text;
            return span;
          }
          const btn = document.createElement('button');
          btn.className = 'page-btn' + (active ? ' active' : '');
          btn.textContent = text;
          btn.disabled = disabled;
          if (onClick) btn.addEventListener('click', onClick);
          return btn;
        };

        const goPage = (p) => { App.tableState.currentPage = p; renderTable(); };

        paginationContainer.appendChild(createBtn('←', true, App.tableState.currentPage === 1, false, () => goPage(App.tableState.currentPage - 1)));
        
        const maxPagesToShow = 5;
        let startPage = Math.max(1, App.tableState.currentPage - Math.floor(maxPagesToShow / 2));
        let endPage = Math.min(totalPages, startPage + maxPagesToShow - 1);
        
        if (endPage - startPage + 1 < maxPagesToShow) {
          startPage = Math.max(1, endPage - maxPagesToShow + 1);
        }

        if (startPage > 1) {
          paginationContainer.appendChild(createBtn('1', true, false, false, () => goPage(1)));
          if (startPage > 2) paginationContainer.appendChild(createBtn('...', false));
        }

        for (let i = startPage; i <= endPage; i++) {
          paginationContainer.appendChild(createBtn(i.toString(), true, false, i === App.tableState.currentPage, () => goPage(i)));
        }

        if (endPage < totalPages) {
          if (endPage < totalPages - 1) paginationContainer.appendChild(createBtn('...', false));
          paginationContainer.appendChild(createBtn(totalPages.toString(), true, false, false, () => goPage(totalPages)));
        }

        paginationContainer.appendChild(createBtn('→', true, App.tableState.currentPage === totalPages, false, () => goPage(App.tableState.currentPage + 1)));
      }
    }

    // ==========================================
    // MODULE: CORE EVENTS SYSTEM
    // ==========================================
    const CoreEvents = {
      init() {
        const currentPage = window.location.pathname.split('/').pop() || 'procesos.html';
        const activeBtn = document.querySelector(`.sidebar-menu .menu-btn[href="${currentPage}"]`) ||
                          document.querySelector(`.sidebar-menu .menu-btn[href*="${currentPage.replace('.html','')}"]`) ||
                          document.querySelector('.sidebar-menu .menu-btn.active') ||
                          document.querySelector('.sidebar-menu .menu-btn');
        
        if (activeBtn) {
          document.querySelectorAll('.sidebar-menu .menu-btn').forEach(b => b.classList.remove('active'));
          activeBtn.classList.add('active');
        }

        const activePane = document.querySelector('.tab-pane.active') || document.querySelector('.tab-pane');
        if (activePane) {
          activePane.classList.add('active');
          let delay = 0;
          activePane.querySelectorAll('.chart-panel, .pbi-kpi-mini-card, .pbi-table-panel').forEach(el => {
            el.classList.remove('animate-fade-in-up');
            void el.offsetWidth;
            el.style.animationDelay = `${delay}s`;
            el.classList.add('animate-fade-in-up');
            delay += 0.05;
          });
        }

        // Soporte Responsive: Botón Hamburguesa y Backdrop para Móvil
        let mobToggle = document.getElementById('mobileNavToggle');
        if (!mobToggle) {
          mobToggle = document.createElement('button');
          mobToggle.id = 'mobileNavToggle';
          mobToggle.className = 'mobile-nav-toggle';
          mobToggle.innerHTML = '☰';
          mobToggle.setAttribute('aria-label', 'Abrir Menú');
          document.body.appendChild(mobToggle);
        }

        let backdrop = document.getElementById('sidebarBackdrop');
        if (!backdrop) {
          backdrop = document.createElement('div');
          backdrop.id = 'sidebarBackdrop';
          backdrop.className = 'sidebar-backdrop';
          document.body.appendChild(backdrop);
        }

        const sidebar = document.querySelector('.sidebar');
        if (mobToggle && sidebar) {
          mobToggle.addEventListener('click', () => {
            sidebar.classList.toggle('open');
            backdrop.classList.toggle('active');
            mobToggle.innerHTML = sidebar.classList.contains('open') ? '✕' : '☰';
          });
        }

        if (backdrop && sidebar) {
          backdrop.addEventListener('click', () => {
            sidebar.classList.remove('open');
            backdrop.classList.remove('active');
            if (mobToggle) mobToggle.innerHTML = '☰';
          });
        }

        document.querySelectorAll('.menu-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            if (btn.tagName === 'A' && btn.getAttribute('href') && !btn.getAttribute('href').startsWith('#')) {
              return; // Deja que el enlace navegue a la página HTML
            }
            document.querySelectorAll('.menu-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            const pane = document.getElementById(btn.dataset.tab); 
            if (pane) {
              pane.classList.add('active');
              let delay = 0;
              pane.querySelectorAll('.chart-panel, .pbi-kpi-mini-card, .pbi-table-panel').forEach(el => {
                el.classList.remove('animate-fade-in-up');
                void el.offsetWidth;
                el.style.animationDelay = `${delay}s`;
                el.classList.add('animate-fade-in-up');
                delay += 0.05;
              });
            }
            ChartManager.renderAll(btn.dataset.tab);
          });
        });

        // 4. Inyectar botones de exportación individual
        document.querySelectorAll('.chart-panel').forEach(panel => {
          if (!panel.querySelector('.export-btn')) {
            const btn = document.createElement('button');
            btn.className = 'export-btn';
            btn.title = 'Exportar Gráfica';
            btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`;
            btn.addEventListener('click', () => {
              const canvas = panel.querySelector('canvas');
              if(canvas) {
                const link = document.createElement('a');
                link.download = 'grafica.png';
                link.href = canvas.toDataURL();
                link.click();
              }
            });
            panel.appendChild(btn);
          }
        });

        const tableSheetSelect = document.getElementById('tableSheetSelect');
        if (tableSheetSelect) {
          tableSheetSelect.addEventListener('change', (e) => {
            App.tableState.activeSheet = e.target.value; App.tableState.currentPage = 1; renderTable();
          });
        }

        const tableSearchInput = document.getElementById('tableSearchInput');
        if (tableSearchInput) {
          tableSearchInput.addEventListener('input', (e) => {
            App.tableState.searchQuery = e.target.value.toLowerCase().trim(); App.tableState.currentPage = 1; renderTable();
          });
        }

        const btnExportExcel = document.getElementById('btnExportExcel');
        if (btnExportExcel) {
          btnExportExcel.addEventListener('click', () => {
            const data = App.raw[App.tableState.activeSheet] || [];
            if (!data.length) return;
            const ws = XLSX.utils.json_to_sheet(data); const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, App.tableState.activeSheet);
            XLSX.writeFile(wb, `Reporte_${App.tableState.activeSheet}.xlsx`);
          });
        }

        // Solo REDIMENSIONA (no recrea) las gráficas y el mapa mundial contra
        // el layout actualmente comprometido del DOM. Usamos resize() y no
        // forceRenderEverything() aquí porque destruir/crear un Chart.js hace
        // su primer dibujo en el siguiente frame (requestAnimationFrame), y el
        // motor de impresión puede capturar la página ANTES de ese frame,
        // dejando el canvas en blanco. resize() en cambio redibuja de forma
        // síncrona sobre la instancia ya existente.
        const resizeChartsForPrint = () => {
          try {
            if (App.charts) {
              Object.values(App.charts).forEach(ch => {
                if (ch && typeof ch.resize === 'function') ch.resize();
              });
            }
            // updateSize() vuelve a medir su contenedor de forma síncrona.
            // Si en ese momento la pestaña COO no está visible, el
            // contenedor mide 0x0 y updateSize() deja la escala/traslado
            // interna del mapa en NaN de forma permanente (ni una llamada
            // posterior lo repara). Por eso solo se llama updateSize()
            // cuando el contenedor realmente tiene un tamaño válido.
            const cooMapEl = document.getElementById('cooWorldMap');
            if (App.worldMapInstance && typeof App.worldMapInstance.updateSize === 'function' &&
                cooMapEl && cooMapEl.offsetWidth > 0 && cooMapEl.offsetHeight > 0) {
              App.worldMapInstance.updateSize();
            }
          } catch (err) {
            console.warn('Advertencia previa a impresión:', err);
          }
        };

        const printBtn = document.getElementById('printReportBtn');
        if (printBtn) {
          printBtn.addEventListener('click', () => {
            // El zoom del navegador (Ctrl +/-, distinto del zoom de SO o de
            // pantalla) cambia devicePixelRatio proporcionalmente. Con un
            // zoom distinto de 100%, Chrome mide el "viewport lógico" de la
            // página de forma distinta a como lo hace con @page en modo
            // impresión, y columnas enteras del layout pueden desaparecer
            // del PDF sin ningún error visible. No hay forma de cambiar el
            // zoom del navegador por JavaScript (el navegador no lo
            // permite por seguridad), así que solo podemos detectarlo y
            // avisar.
            const dpr = window.devicePixelRatio || 1;
            const zoomPct = Math.round(dpr * 100);
            if (Math.abs(dpr - 1) > 0.03) {
              const proceed = window.confirm(
                `El zoom del navegador está en ${zoomPct}% (no 100%).\n\n` +
                'Con un zoom distinto de 100%, algunas columnas o tablas pueden no aparecer completas en el PDF.\n\n' +
                'Se recomienda presionar Ctrl+0 para volver al 100% antes de exportar.\n\n' +
                '¿Continuar de todas formas?'
              );
              if (!proceed) return;
            }

            document.body.classList.add('printing-all-tabs');
            // Forzar un reflow síncrono para que el navegador confirme el
            // cambio de layout (todas las .tab-pane visibles) antes de que
            // sigamos midiendo/renderizando sobre él.
            // eslint-disable-next-line no-unused-expressions
            document.body.offsetHeight;

            // Desactivamos la animación de entrada de Chart.js (arco
            // creciendo, barras subiendo, etc.) mientras dura la
            // exportación. Sin esto, cada pie/doughnut recreado por
            // forceRenderEverything() queda "mordido" (a medio dibujar) en
            // el PDF, porque Chart.js tarda ~1s en animar su aparición y el
            // documento se genera muchísimo antes de que eso termine.
            App.isExportingPdf = true;
            if (typeof Chart !== 'undefined') Chart.defaults.animation = false;

            // Recreamos las gráficas UNA sola vez aquí (no en beforeprint),
            // para tener tiempo de esperar su primer dibujo real antes de
            // llamar a window.print().
            if (ChartManager && typeof ChartManager.forceRenderEverything === 'function') {
              ChartManager.forceRenderEverything();
            }

            // Esperamos dos frames de animación (tiempo de sobra para que
            // Chart.js complete su dibujo inicial) más un pequeño margen,
            // y solo entonces invocamos la impresión.
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resizeChartsForPrint();
                setTimeout(() => {
                  window.print();
                }, 150);
              });
            });
          });
        }

        // Algunos navegadores aplican @media print con un layout ligeramente
        // distinto justo antes de imprimir (p.ej. cambios de ancho por la
        // barra de desplazamiento). Volvemos a llamar SOLO a resize() (nunca
        // a forceRenderEverything) para no dejar canvases en blanco.
        window.addEventListener('beforeprint', resizeChartsForPrint);

        // Algunos navegadores basados en WebKit no disparan 'beforeprint' de
        // forma confiable al usar matchMedia; este listener es un respaldo.
        if (window.matchMedia) {
          const printMql = window.matchMedia('print');
          const onPrintChange = (mql) => {
            if (mql.matches) resizeChartsForPrint();
          };
          if (typeof printMql.addEventListener === 'function') {
            printMql.addEventListener('change', onPrintChange);
          } else if (typeof printMql.addListener === 'function') {
            printMql.addListener(onPrintChange);
          }
        }

        window.addEventListener('afterprint', () => {
          document.body.classList.remove('printing-all-tabs');
          App.isExportingPdf = false;
          if (typeof Chart !== 'undefined') Chart.defaults.animation = {};
          if (ChartManager && typeof ChartManager.renderAll === 'function') {
            ChartManager.renderAll();
          }
        });

        const presentationModeBtn = document.getElementById('presentationModeBtn');
        if (presentationModeBtn) {
          presentationModeBtn.addEventListener('click', () => {
            document.body.classList.toggle('presentation-mode');
            if (App.worldMapInstance) setTimeout(() => App.worldMapInstance.updateSize(), 150);
          });
        }

        const themeToggleBtn = document.getElementById('themeToggle');
        if (themeToggleBtn) {
          themeToggleBtn.addEventListener('click', () => {
            document.body.classList.toggle('dark-mode');
            localStorage.setItem('siaco_theme', document.body.classList.contains('dark-mode') ? 'dark' : 'light');
          });
          if (localStorage.getItem('siaco_theme') === 'dark') {
            document.body.classList.add('dark-mode');
          }
        }
      }
    };

    window.addEventListener('DOMContentLoaded', () => {
      CoreEvents.init();
      if (typeof Uploader !== 'undefined' && typeof Uploader.init === 'function') {
        Uploader.init();
      }

      if (autoLoad()) {
        try {
          if (window.indexedDB && typeof window.indexedDB.deleteDatabase === 'function') {
            window.indexedDB.deleteDatabase('KPI_SIACO_DB');
          }
        } catch(e) {}
      } else {
        LocalDB.load('lastSession').then(session => {
          if (session && session.raw) {
            App.raw = reviveDates(session.raw);
            if (typeof FilterEngine !== 'undefined' && typeof FilterEngine.initFilters === 'function') FilterEngine.initFilters();
            if (typeof ChartManager !== 'undefined' && typeof ChartManager.renderAll === 'function') ChartManager.renderAll();
            if (els.uploadZone) els.uploadZone.style.display = 'none';
            if (els.dashboard) els.dashboard.style.display = 'block';
          }
        });
      }
    });



    ChartManager.barChart = function (id, dataMap, type, clickHandler = null, activeFilter = null, legendPos = 'bottom') {
      destroyChart(id);
      const canvasEl = document.getElementById(id); if (!canvasEl) return;
      const total = Object.values(dataMap).reduce((a, b) => a + b, 0);

      const panel = canvasEl.closest('.chart-panel, .pbi-table-panel');
      if (panel) {
        const existing = panel.querySelector('.empty-state-overlay');
        if (existing) existing.remove();
        if (total === 0) {
          const overlay = document.createElement('div');
          overlay.className = 'empty-state-overlay';
          overlay.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg><span>Sin datos para este filtro</span>';
          panel.appendChild(overlay);
          return;
        }
      }

      let bgColors = PALETTE;
      const labels = Object.keys(dataMap);
      if (id.toLowerCase().includes('cumple') || id.toLowerCase().includes('estado')) {
        bgColors = labels.map(label => {
          const l = String(label).toUpperCase();
          let color = PALETTE[0];
          if (l === 'SI' || l === 'CUMPLE' || l === 'APROBADO' || l === 'AUTORIZADO') color = '#1AAB40';
          else if (l === 'NO' || l === 'NO CUMPLE' || l === 'RECHAZADO') color = '#D64550';
          else if (l === 'VENCIDO') color = '#F59E0B';

          if (activeFilter && l !== String(activeFilter).toUpperCase()) {
            return color + '40'; // Add transparency if not selected
          }
          return color;
        });
      } else if (activeFilter) {
        bgColors = labels.map((label, idx) => {
          const color = PALETTE[idx % PALETTE.length];
          if (String(label).toUpperCase() !== String(activeFilter).toUpperCase()) {
            return color + '40';
          }
          return color;
        });
      }

      App.charts[id] = new Chart(canvasEl, {
        type: type,
        data: { labels: labels, datasets: [{ data: Object.values(dataMap), backgroundColor: bgColors }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          layout: { padding: 45 },
          onClick: (e, activeElements) => {
            if (activeElements.length > 0 && clickHandler) {
              const idx = activeElements[0].index;
              const label = App.charts[id].data.labels[idx];
              setTimeout(() => clickHandler(label), 0);
            } else if (clickHandler) {
              setTimeout(() => clickHandler(null), 0);
            }
          },
          plugins: {
            legend: {
              display: type !== 'bar',
              position: (type === 'pie' || type === 'doughnut') ? 'right' : 'bottom',
              // Chart.js no reduce el tamaño de fuente ni ajusta el interlineado
              // de la leyenda automáticamente cuando faltan filas por espacio:
              // simplemente las deja superpuestas. Con muchas categorías (como
              // las causales/justificaciones de los "pie") el alto por defecto
              // no alcanza, así que reducimos fuente y separación entre ítems
              // en proporción a cuántas categorías hay que listar.
              labels: {
                boxWidth: 10,
                font: { size: labels.length > 4 ? 8 : 9 },
                padding: labels.length > 4 ? 6 : 10
              },
              onClick: (e, legendItem, legend) => {
                if (clickHandler) {
                  const label = legendItem.text;
                  if (activeFilter === label) {
                    setTimeout(() => clickHandler(null), 0);
                  } else {
                    setTimeout(() => clickHandler(label), 0);
                  }
                } else {
                  Chart.defaults.plugins.legend.onClick.call(legend.chart, e, legendItem, legend);
                }
              }
            },
            datalabels: {
              display: function(context) {
                const value = context.dataset.data[context.dataIndex];
                if (!(value > 0)) return false;
                if (type === 'bar') return 'auto';
                // En pie/doughnut, las porciones muy pequeñas quedan tan
                // angostas que su etiqueta ya no cabe junto a su porción y
                // termina superpuesta con la de la porción vecina (se ve
                // como texto ilegible amontonado). Las ocultamos igual que
                // ya se ocultaría cualquier etiqueta que no entre, en vez de
                // dejar que 'auto' intente forzarlas todas.
                const pct = value / total;
                return pct >= 0.03 ? 'auto' : false;
              },
              color: type === 'pie' ? '#ffffff' : '#333',
              font: { size: 10, weight: '600' },
              formatter: (value, ctx) => {
                if (!value || total === 0) return '';
                if (type === 'bar') return value;
                let pctNum = (value * 100 / total);
                let pct = pctNum.toFixed(2).replace('.', ',');
                return `${value} (${pct}%)`;
              },
              // Los gráficos "pie" de este dashboard suelen tener muchas
              // categorías (causales, justificaciones). Con las etiquetas
              // ancladas afuera ('end'), varias porciones angostas y
              // contiguas terminan proyectando su etiqueta casi al mismo
              // punto del borde, y el texto se amontona ilegible. Los
              // doughnut, en cambio, aquí solo se usan para 2-3 categorías
              // grandes (SI/NO, cumple/no cumple) y sí tienen espacio afuera.
              // Por eso solo el tipo "pie" mueve su etiqueta al centro de
              // cada porción, donde cada una tiene su propio espacio.
              anchor: type === 'pie' ? 'center' : 'end',
              align: type === 'pie' ? 'center' : 'end',
              offset: type === 'bar' ? 4 : (type === 'pie' ? 0 : 15)
            }
          }
        }
      });
    },
      ChartManager.renderLineChart = function (id, datasets, clickHandler = null, activeMonth = null, activeYear = null) {
        destroyChart(id);
        const canvasEl = document.getElementById(id); if (!canvasEl) return;

        const hasData = datasets.some(ds => ds.data && ds.data.some(v => v !== null && v > 0));
        const panel = canvasEl.closest('.chart-panel, .pbi-table-panel');
        if (panel) {
          const existing = panel.querySelector('.empty-state-overlay');
          if (existing) existing.remove();
          if (!hasData) {
            const overlay = document.createElement('div');
            overlay.className = 'empty-state-overlay';
            overlay.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg><span>Sin datos para este filtro</span>';
            panel.appendChild(overlay);
            return;
          }
        }

        let yAxisTitle = '';
        if (id.toLowerCase().includes('agilidad')) yAxisTitle = 'Tiempo Agilidad';
        else if (id.toLowerCase().includes('factura')) yAxisTitle = 'Tiempo Facturación';
        else if (id.toLowerCase().includes('inspeccion')) yAxisTitle = 'Tiempo Inspección';

        App.charts[id] = new Chart(canvasEl, {
          type: 'line',
          data: {
            labels: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
            datasets: datasets.map(ds => {
              if (activeMonth || activeYear) {
                 // Dim datasets or points? With Chart.js lines, it's easier to just pass through, or maybe highlight.
                 // For now, let's just keep the original colors.
              }
              return ds;
            })
          },
          options: {
            responsive: true, maintainAspectRatio: false,
            layout: { padding: { top: 10, right: 10, bottom: 0, left: 0 } },
            onClick: (e, activeElements) => {
              if (activeElements.length > 0 && clickHandler) {
                const datasetIndex = activeElements[0].datasetIndex;
                const index = activeElements[0].index;
                const monthLabel = App.charts[id].data.labels[index];
                const yearLabel = App.charts[id].data.datasets[datasetIndex].label;
                setTimeout(() => clickHandler(monthLabel, yearLabel), 0);
              } else if (clickHandler) {
                setTimeout(() => clickHandler(null, null), 0);
              }
            },
            plugins: {
              legend: {
                position: 'top',
                labels: { usePointStyle: true, boxWidth: 8, font: { size: 10.5, weight: '600' } },
                title: { display: false }
              },
              datalabels: {
                display: true,
                align: 'top',
                offset: 2,
                color: (ctx) => ctx.dataset.borderColor || '#0f172a',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                borderRadius: 3,
                padding: { top: 1, bottom: 1, left: 3, right: 3 },
                font: { size: 9, weight: '700' },
                formatter: (val) => val !== null ? val.toString().replace('.', ',') : ''
              }
            },
            scales: {
              x: {
                grid: { display: false },
                ticks: { maxRotation: 0, minRotation: 0, font: { size: 9 } }
              },
              y: {
                beginAtZero: true,
                grid: { color: 'rgba(0,0,0,0.05)' },
                ticks: { font: { size: 9 } }
              }
            }
          }
        });
      };
window.App = App;
window.FilterEngine = FilterEngine;
window.ChartManager = ChartManager;
