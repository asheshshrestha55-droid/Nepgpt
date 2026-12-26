import { NextRequest } from 'next/server';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import pptxgen from 'pptxgenjs';
import ExcelJS from 'exceljs';
import { getAccountContext } from '../../../../lib/account';

export const runtime = 'nodejs';
const MAX_CONTENT_LENGTH = 180_000;

function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  row.push(field.replace(/\r$/, ''));
  if (row.some(value => value.length > 0)) rows.push(row);
  if (!rows.length || rows.length > 5000 || rows.some(value => value.length > 100)) throw new Error('CSV must contain up to 5,000 rows and 100 columns.');
  return rows;
}

function markdownParagraphs(content: string): Paragraph[] {
  return content.split(/\r?\n/).map(line => {
    if (line.startsWith('# ')) return new Paragraph({ text: line.slice(2), heading: HeadingLevel.TITLE, spacing: { after: 220 } });
    if (line.startsWith('## ')) return new Paragraph({ text: line.slice(3), heading: HeadingLevel.HEADING_1, spacing: { before: 180, after: 100 } });
    if (line.startsWith('### ')) return new Paragraph({ text: line.slice(4), heading: HeadingLevel.HEADING_2, spacing: { before: 140, after: 80 } });
    if (/^[-*] /.test(line)) return new Paragraph({ text: line.slice(2), bullet: { level: 0 }, spacing: { after: 70 } });
    if (/^\d+\. /.test(line)) return new Paragraph({ text: line.replace(/^\d+\. /, ''), numbering: { reference: 'numbered-list', level: 0 }, spacing: { after: 70 } });
    if (line.startsWith('```')) return new Paragraph({ children: [new TextRun({ text: line, font: 'Courier New' })] });
    return new Paragraph({ text: line || ' ', spacing: { after: 90 } });
  });
}

function parseSlides(content: string, title: string): string[] {
  const sections = content.split(/(?=^##? Slide\s+\d+\b)/im).map(value => value.trim()).filter(Boolean);
  if (sections.length) return sections;
  const headings = content.split(/(?=^## )/m).map(value => value.trim()).filter(Boolean);
  return headings.length ? headings : [title + '\n' + content];
}

export async function POST(request: NextRequest) {
  try {
    const account = await getAccountContext(request);
    if (!account) return Response.json({ error: 'Sign in is required to export files.' }, { status: 401 });
    const body = await request.json().catch(() => null) as { format?: string; title?: string; content?: string } | null;
    if (!body || typeof body.content !== 'string' || !body.content.trim() || body.content.length > MAX_CONTENT_LENGTH) {
      return Response.json({ error: 'Provide generated content under 180,000 characters.' }, { status: 400 });
    }
    const format = body.format;
    const title = (typeof body.title === 'string' ? body.title : 'NepGPT export').slice(0, 120);
    let filename = '';
    let mimeType = '';
    let base64 = '';

    if (format === 'docx') {
      const document = new Document({ sections: [{ properties: {}, children: markdownParagraphs(body.content) }] });
      base64 = await Packer.toBase64String(document);
      filename = 'nepgpt-document.docx';
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (format === 'pptx') {
      const pptx = new pptxgen();
      pptx.layout = 'LAYOUT_WIDE';
      pptx.author = 'NepGPT';
      pptx.subject = 'Generated presentation';
      pptx.title = title;
      pptx.theme = { headFontFace: 'Aptos Display', bodyFontFace: 'Aptos', lang: 'en-US' };
      const slides = parseSlides(body.content, title);
      for (let index = 0; index < slides.length; index += 1) {
        const slide = pptx.addSlide();
        const lines = slides[index].split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        const heading = (lines.shift() || (index === 0 ? title : 'Slide ' + (index + 1))).replace(/^#{1,3}\s*/, '');
        slide.addText(heading, { x: 0.55, y: 0.45, w: 12.2, h: 0.7, fontFace: 'Aptos Display', fontSize: 27, bold: true, color: '16324F', breakLine: false });
        const bullets = lines.filter(line => !/^Suggested visual:|^Visual suggestion:/i.test(line)).map(line => line.replace(/^[-*•]\s*/, '').replace(/^\d+\.\s*/, ''));
        if (bullets.length) slide.addText(bullets.join('\n'), { x: 0.8, y: 1.45, w: 11.8, h: 5.1, fontFace: 'Aptos', fontSize: 19, color: '263238', bullet: { indent: 18 }, paraSpaceAfterPt: 12, breakLine: false, valign: 'top', fit: 'shrink' });
        slide.addText(String(index + 1), { x: 12.25, y: 7.05, w: 0.45, h: 0.2, fontSize: 9, color: '64748B', align: 'right' });
      }
      base64 = await pptx.write({ outputType: 'base64' }) as string;
      filename = 'nepgpt-presentation.pptx';
      mimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    } else if (format === 'xlsx') {
      const rows = parseCsv(body.content);
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('NepGPT data');
      sheet.addRows(rows);
      const header = sheet.getRow(1);
      header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16324F' } };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      for (let column = 1; column <= Math.max(...rows.map(row => row.length)); column += 1) sheet.getColumn(column).width = Math.min(40, Math.max(12, ...rows.map(row => String(row[column - 1] || '').length + 2)));
      const bytes = await workbook.xlsx.writeBuffer();
      base64 = Buffer.from(bytes).toString('base64');
      filename = 'nepgpt-spreadsheet.xlsx';
      mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else {
      return Response.json({ error: 'Unsupported export format.' }, { status: 400 });
    }
    return Response.json({ filename, mimeType, base64 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Export failed.';
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
