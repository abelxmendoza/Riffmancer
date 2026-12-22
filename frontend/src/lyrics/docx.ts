import { strToU8, zipSync } from 'fflate'

/**
 * A minimal Word document (.docx) for a lyric sheet: a title, a line under it, then each section
 * as a bold heading and its lines. Built by hand so it needs no library. Pure.
 */

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const run = (text: string, options: { bold?: boolean; size?: number; italic?: boolean } = {}) =>
  `<w:r><w:rPr>${options.bold ? '<w:b/>' : ''}${options.italic ? '<w:i/>' : ''}${options.size ? `<w:sz w:val="${options.size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${escape(text)}</w:t></w:r>`
const para = (inner: string, spaceAfter = 0) => `<w:p><w:pPr><w:spacing w:after="${spaceAfter}"/></w:pPr>${inner}</w:p>`

export interface SheetDoc {
  title: string
  subtitle: string
  sections: { name: string; lines: string[] }[]
}

export function lyricDocXml(doc: SheetDoc): string {
  const body = [
    para(run(doc.title, { bold: true, size: 40 }), 80),
    para(run(doc.subtitle, { italic: true, size: 20 }), 360),
    ...doc.sections.flatMap((section) => [
      para(run(section.name, { bold: true, size: 24 }), 80),
      ...section.lines.map((line, index) => para(run(line, { size: 24 }), index === section.lines.length - 1 ? 280 : 0)),
    ]),
  ].join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`
}

export function lyricDocx(doc: SheetDoc): Uint8Array {
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(lyricDocXml(doc)),
  })
}
