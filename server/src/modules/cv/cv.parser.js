import fs from 'node:fs';
import { PDFParse } from 'pdf-parse';

const MAX_TEXT_LENGTH = 100_000;

export async function extractPdfText(filePath) {
  const data = await fs.promises.readFile(filePath);
  const parser = new PDFParse({ data });

  try {
    const result = await parser.getText();
    const text = (result.text ?? '').trim();

    return {
      text: text.slice(0, MAX_TEXT_LENGTH),
      truncated: text.length > MAX_TEXT_LENGTH,
      pages: Array.isArray(result.pages) ? result.pages.length : null
    };
  } finally {
    await parser.destroy();
  }
}
