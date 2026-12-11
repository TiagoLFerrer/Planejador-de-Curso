import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface TokenPdf {
  text: string;
  x: number;
  y: number;
  width: number;
}

export interface PaginaPdf {
  pagina: number;
  tokens: TokenPdf[];
}

/**
 * Extrai todos os tokens posicionados (x, y, width) de cada página de um PDF
 * 100% localmente no navegador via PDF.js.
 */
export async function extrairPaginasDoPdf(
  input: File | ArrayBuffer
): Promise<PaginaPdf[]> {
  const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const paginas: PaginaPdf[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const tokens: TokenPdf[] = [];
    for (const item of content.items) {
      if ("str" in item && typeof item.str === "string" && item.str.trim()) {
        tokens.push({
          text: item.str.replace(/\s+/g, " ").trim(),
          x: item.transform[4] ?? 0,
          y: item.transform[5] ?? 0,
          width: "width" in item && typeof item.width === "number" ? item.width : 0,
        });
      }
    }

    paginas.push({ pagina: pageNum, tokens });
  }

  return paginas;
}

/**
 * Converte páginas tokenizadas em linhas ordenadas por Y decrescente e X crescente.
 */
export function agruparTokensEmLinhas(tokens: TokenPdf[], toleranciaY = 3): string[] {
  const ordenados = [...tokens].sort((a, b) => {
    if (Math.abs(a.y - b.y) > toleranciaY) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const grupos: TokenPdf[][] = [];
  for (const token of ordenados) {
    const ultimaLinha = grupos[grupos.length - 1];
    if (!ultimaLinha || Math.abs(ultimaLinha[0].y - token.y) > toleranciaY) {
      grupos.push([token]);
    } else {
      ultimaLinha.push(token);
    }
  }

  return grupos
    .map((grupo) =>
      [...grupo]
        .sort((a, b) => a.x - b.x)
        .map((t) => t.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
}

/**
 * Extrai linhas de texto de um PDF 100% localmente no navegador.
 */
export async function extrairLinhasDoPdf(input: File | ArrayBuffer): Promise<string[]> {
  const paginas = await extrairPaginasDoPdf(input);
  return paginas.flatMap((p) => agruparTokensEmLinhas(p.tokens));
}
