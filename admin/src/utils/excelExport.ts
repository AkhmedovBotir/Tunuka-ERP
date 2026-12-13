export interface ExcelSheet {
  name: string
  headers: string[]
  rows: Array<Array<string | number | null | undefined>>
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Varaq'
}

/**
 * Generates a multi-sheet Excel (.xls SpreadsheetML XML) file with bold headers
 * and proper numeric cells. Opens natively in Microsoft Excel & LibreOffice.
 */
export function exportSheetsToExcel(filename: string, sheets: ExcelSheet[]) {
  const xmlSheets = sheets
    .map((sheet) => {
      const headerRow = `<Row>${sheet.headers
        .map(
          (h) =>
            `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(
              String(h),
            )}</Data></Cell>`,
        )
        .join('')}</Row>`

      const bodyRows = sheet.rows
        .map((row) => {
          const cells = row
            .map((cell) => {
              if (cell === null || cell === undefined || cell === '') {
                return `<Cell><Data ss:Type="String"></Data></Cell>`
              }
              if (typeof cell === 'number' && Number.isFinite(cell)) {
                return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`
              }
              return `<Cell><Data ss:Type="String">${escapeXml(
                String(cell),
              )}</Data></Cell>`
            })
            .join('')
          return `<Row>${cells}</Row>`
        })
        .join('')

      return `<Worksheet ss:Name="${escapeXml(
        sanitizeSheetName(sheet.name),
      )}"><Table>${headerRow}${bodyRows}</Table></Worksheet>`
    })
    .join('')

  const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1"/>
      <Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  ${xmlSheets}
</Workbook>`

  const blob = new Blob([workbookXml], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  })
  triggerDownload(blob, filename.endsWith('.xls') ? filename : `${filename}.xls`)
}

export function exportTableToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const quote = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val)
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }
  const lines = [
    headers.map(quote).join(','),
    ...rows.map((r) => r.map(quote).join(',')),
  ]
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  })
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`)
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
