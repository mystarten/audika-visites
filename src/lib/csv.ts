/** Export CSV compatible Excel FR : séparateur ";" + BOM UTF-8 + virgule décimale. */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    if (v == null) return ''
    let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v)
    if (/[;"\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
    return s
  }
  return '﻿' + [headers, ...rows].map((r) => r.map(esc).join(';')).join('\r\n')
}

export function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
