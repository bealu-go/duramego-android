import zlib from 'node:zlib'

export interface ExportSheet {
  name: string
  rows: Array<Array<string | number | boolean | null | undefined>>
}

export interface PdfSection {
  title: string
  headers: string[]
  colWidths?: number[]
  rows: Array<Array<string | number | boolean | null | undefined>>
}

export interface PdfReportInput {
  title: string
  subtitle: string
  kpis: Array<{ label: string; value: string }>
  sections: PdfSection[]
}

/** Neutralize spreadsheet formula prefixes (=, +, -, @, tab, cr) on string cells. */
export function sanitizeSpreadsheetText(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  let s = String(raw).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/\r?\n/g, ' ')
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return s
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function colLetter(idx: number): string {
  let n = idx + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function sanitizeSheetName(name: string, index: number, used: Set<string>): string {
  let clean = String(name || `Sheet${index + 1}`)
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 28)
  if (!clean) clean = `Sheet${index + 1}`
  let candidate = clean
  let suffix = 2
  while (used.has(candidate.toLowerCase())) {
    const tag = ` ${suffix++}`
    candidate = clean.slice(0, 31 - tag.length) + tag
  }
  used.add(candidate.toLowerCase())
  return candidate
}

function buildWorksheetXml(rows: ExportSheet['rows']): string {
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 1)
  const widths: number[] = Array(maxCols).fill(12)
  rows.forEach((r) => {
    r.forEach((cell, cIdx) => {
      const len = String(cell ?? '').length
      if (len + 3 > widths[cIdx]) widths[cIdx] = Math.min(46, len + 3)
    })
  })
  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')

  const rowXml: string[] = []
  rows.forEach((r, rIdx) => {
    const rNum = rIdx + 1
    const isHeader = rIdx === 0
    const styleAttr = isHeader ? ' s="1"' : ''
    const cellsXml: string[] = []
    r.forEach((val, cIdx) => {
      const ref = `${colLetter(cIdx)}${rNum}`
      if (typeof val === 'number' && Number.isFinite(val)) {
        cellsXml.push(`<c r="${ref}"${styleAttr}><v>${val}</v></c>`)
      } else if (typeof val === 'boolean') {
        cellsXml.push(`<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${val ? 'Yes' : 'No'}</t></is></c>`)
      } else {
        const text = sanitizeSpreadsheetText(val)
        cellsXml.push(
          `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`
        )
      }
    })
    rowXml.push(`<row r="${rNum}"${isHeader ? ' ht="22" customHeight="1"' : ''}>${cellsXml.join('')}</row>`)
  })

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + `<cols>${colsXml}</cols>`
    + `<sheetData>${rowXml.join('')}</sheetData>`
    + `</worksheet>`
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tbl[i] = c >>> 0
  }
  return tbl
})()

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const raw = entry.data
    const compressed = zlib.deflateRawSync(raw)
    const crc = crc32(raw)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0) // Local file header signature
    local.writeUInt16LE(20, 4) // Version needed
    local.writeUInt16LE(0x0800, 6) // UTF-8 filename flag
    local.writeUInt16LE(8, 8) // Deflate
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0x5421, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)

    localParts.push(local, nameBuf, compressed)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0) // Central directory header signature
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0x5421, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)

    centralParts.push(central, nameBuf)
    offset += local.length + nameBuf.length + compressed.length
  }

  const centralDir = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralDir, eocd])
}

export function buildXlsxWorkbook(sheets: ExportSheet[]): Buffer {
  const usedNames = new Set<string>()
  const normalized = (sheets.length ? sheets : [{ name: 'Summary', rows: [['Empty']] }]).map((s, idx) => ({
    name: sanitizeSheetName(s.name, idx, usedNames),
    rows: s.rows.length ? s.rows : [['No records']],
  }))

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
    + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
    + normalized
      .map(
        (_s, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('')
    + `</Types>`

  const rootRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
    + `</Relationships>`

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<sheets>`
    + normalized
      .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')
    + `</sheets>`
    + `</workbook>`

  const wbRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + normalized
      .map(
        (_s, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('')
    + `<Relationship Id="rId${normalized.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    + `</Relationships>`

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<fonts count="2">`
    + `<font><sz val="11"/><name val="Calibri"/></font>`
    + `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>`
    + `</fonts>`
    + `<fills count="3">`
    + `<fill><patternFill patternType="none"/></fill>`
    + `<fill><patternFill patternType="gray125"/></fill>`
    + `<fill><patternFill patternType="solid"><fgColor rgb="FF174EA6"/><bgColor indexed="64"/></patternFill></fill>`
    + `</fills>`
    + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
    + `<cellXfs count="2">`
    + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
    + `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>`
    + `</cellXfs>`
    + `</styleSheet>`

  const entries: Array<{ name: string; data: Buffer }> = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(wbRels, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    ...normalized.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(buildWorksheetXml(s.rows), 'utf8'),
    })),
  ]

  return buildZip(entries)
}

/* ---- Clean multi-page PDF 1.4 report generator ---- */
function toPdfAscii(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00D7]/g, 'x')
    .replace(/[\u00B7\u2022]/g, ' | ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2026]/g, '...')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pdfEsc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function clipText(text: string, maxChars: number): string {
  const clean = toPdfAscii(text)
  if (maxChars <= 2 || clean.length <= maxChars) return clean
  return clean.slice(0, maxChars - 2) + '..'
}

export function buildPdfReport(input: PdfReportInput): Buffer {
  // A4 portrait points: 595 x 842
  const W = 595
  const H = 842
  const ML = 36
  const MR = 36
  const CW = W - ML - MR // 523pt content width

  const pages: string[][] = []
  let cmds: string[] = []
  let y = H - 36

  const startNewPage = (firstPage: boolean) => {
    if (cmds.length) pages.push(cmds)
    cmds = []
    if (firstPage) {
      cmds.push('q 0.090 0.306 0.651 rg', `${ML} ${H - 92} ${CW} 56 re f Q`)
      cmds.push(
        `BT /F2 17 Tf 1 1 1 rg ${ML + 14} ${H - 60} Td (${pdfEsc(toPdfAscii(input.title))}) Tj ET`
      )
      cmds.push(
        `BT /F1 9.5 Tf 0.85 0.92 1 rg ${ML + 14} ${H - 78} Td (${pdfEsc(toPdfAscii(input.subtitle))}) Tj ET`
      )
      y = H - 108
    } else {
      cmds.push('q 0.090 0.306 0.651 rg', `${ML} ${H - 60} ${CW} 24 re f Q`)
      cmds.push(
        `BT /F2 10 Tf 1 1 1 rg ${ML + 10} ${H - 52} Td (${pdfEsc(toPdfAscii(input.title))} - Continued) Tj ET`
      )
      y = H - 76
    }
  }

  const ensureSpace = (needed: number, onPageBreak?: () => void) => {
    if (y - needed < 46) {
      startNewPage(false)
      if (onPageBreak) onPageBreak()
    }
  }

  startNewPage(true)

  // KPI grid (up to 4 cards per row)
  if (input.kpis.length) {
    const perRow = Math.min(4, Math.max(1, input.kpis.length))
    const gap = 8
    const boxW = (CW - gap * (perRow - 1)) / perRow
    const boxH = 44
    for (let i = 0; i < input.kpis.length; i += perRow) {
      ensureSpace(boxH + 10)
      const slice = input.kpis.slice(i, i + perRow)
      slice.forEach((k, idx) => {
        const x = ML + idx * (boxW + gap)
        cmds.push('q 0.945 0.961 0.980 rg 0.84 0.88 0.93 RG 0.8 w', `${x.toFixed(1)} ${(y - boxH).toFixed(1)} ${boxW.toFixed(1)} ${boxH} re B Q`)
        const maxCh = Math.max(10, Math.floor((boxW - 14) / 5.5))
        cmds.push(
          `BT /F1 8 Tf 0.35 0.42 0.52 rg ${(x + 8).toFixed(1)} ${(y - 15).toFixed(1)} Td (${pdfEsc(clipText(k.label, maxCh))}) Tj ET`
        )
        cmds.push(
          `BT /F2 12 Tf 0.06 0.09 0.16 rg ${(x + 8).toFixed(1)} ${(y - 33).toFixed(1)} Td (${pdfEsc(clipText(k.value, maxCh))}) Tj ET`
        )
      })
      y -= boxH + 10
    }
    y -= 4
  }

  for (const sec of input.sections) {
    const colCount = Math.max(1, sec.headers.length)
    const rawWidths =
      sec.colWidths && sec.colWidths.length === colCount
        ? sec.colWidths
        : Array(colCount).fill(CW / colCount)
    const sumW = rawWidths.reduce((a, b) => a + b, 0) || CW
    const widths = rawWidths.map((w) => (w / sumW) * CW)

    const drawTableHeader = () => {
      cmds.push('q 0.910 0.941 0.976 rg', `${ML} ${(y - 20).toFixed(1)} ${CW} 20 re f Q`)
      let x = ML + 5
      sec.headers.forEach((hd, idx) => {
        const cw = widths[idx]
        const maxCh = Math.max(4, Math.floor((cw - 8) / 4.8))
        cmds.push(
          `BT /F2 8 Tf 0.12 0.20 0.34 rg ${x.toFixed(1)} ${(y - 13.5).toFixed(1)} Td (${pdfEsc(clipText(hd, maxCh))}) Tj ET`
        )
        x += cw
      })
      y -= 20
    }

    ensureSpace(56)
    cmds.push(`BT /F2 12 Tf 0.06 0.09 0.16 rg ${ML} ${(y - 14).toFixed(1)} Td (${pdfEsc(clipText(sec.title, 85))}) Tj ET`)
    y -= 22
    drawTableHeader()

    if (!sec.rows.length) {
      ensureSpace(22)
      cmds.push(`BT /F1 9 Tf 0.40 0.47 0.56 rg ${ML + 5} ${(y - 14).toFixed(1)} Td (No records recorded.) Tj ET`)
      y -= 24
      continue
    }

    sec.rows.forEach((row, rIdx) => {
      ensureSpace(20, () => {
        cmds.push(`BT /F2 10.5 Tf 0.06 0.09 0.16 rg ${ML} ${(y - 12).toFixed(1)} Td (${pdfEsc(clipText(sec.title + ' (cont.)', 85))}) Tj ET`)
        y -= 18
        drawTableHeader()
      })
      if (rIdx % 2 === 1) {
        cmds.push('q 0.975 0.982 0.992 rg', `${ML} ${(y - 18).toFixed(1)} ${CW} 18 re f Q`)
      }
      cmds.push('q 0.90 0.92 0.95 RG 0.5 w', `${ML} ${(y - 18).toFixed(1)} m ${ML + CW} ${(y - 18).toFixed(1)} l S Q`)
      let x = ML + 5
      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const cw = widths[cIdx]
        const maxCh = Math.max(4, Math.floor((cw - 8) / 4.7))
        const txt = clipText(String(row[cIdx] ?? ''), maxCh)
        cmds.push(
          `BT /F1 8.3 Tf 0.09 0.13 0.21 rg ${x.toFixed(1)} ${(y - 12.5).toFixed(1)} Td (${pdfEsc(txt)}) Tj ET`
        )
        x += cw
      }
      y -= 18
    })
    y -= 12
  }

  if (cmds.length) pages.push(cmds)

  // Stamp footers on all pages
  const totalPages = pages.length
  pages.forEach((p, idx) => {
    p.push(
      `BT /F1 8 Tf 0.45 0.52 0.62 rg ${ML} 22 Td (GO DELIVERY Durame  |  Page ${idx + 1} of ${totalPages}) Tj ET`
    )
  })

  // Assemble PDF 1.4 objects
  const objects: string[] = []
  const addObj = (body: string) => {
    objects.push(body)
    return objects.length
  }

  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>')
  const pagesId = addObj('') // placeholder at index pagesId - 1

  const pageIds: number[] = []
  for (const pCmds of pages) {
    const stream = pCmds.join('\n')
    const streamLen = Buffer.byteLength(stream, 'latin1')
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`)
    const pId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    )
    pageIds.push(pId)
  }

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`)

  const chunks: string[] = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n']
  const offsets: number[] = [0]
  let bytePos = Buffer.byteLength(chunks[0], 'latin1')

  objects.forEach((body, idx) => {
    offsets.push(bytePos)
    const objStr = `${idx + 1} 0 obj\n${body}\nendobj\n`
    chunks.push(objStr)
    bytePos += Buffer.byteLength(objStr, 'latin1')
  })

  const xrefPos = bytePos
  chunks.push(`xref\n0 ${objects.length + 1}\n`)
  chunks.push('0000000000 65535 f \n')
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`)

  return Buffer.from(chunks.join(''), 'latin1')
}
