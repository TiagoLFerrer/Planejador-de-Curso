import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PositionedToken {
  text: string;
  x: number;
  y: number;
}

/**
 * Extrai linhas de texto de um PDF 100% localmente no navegador,
 * agrupando tokens pela coordenada Y (com tolerância) e ordenando por X.
 */
export async function extrairLinhasDoPdf(input: File | ArrayBuffer): Promise<string[]> {
  const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const todasLinhas: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const tokens: PositionedToken[] = [];
    for (const item of content.items) {
      if ("str" in item && typeof item.str === "string" && item.str.trim()) {
        tokens.push({
          text: item.str,
          x: item.transform[4] ?? 0,
          y: item.transform[5] ?? 0,
        });
      }
    }

    // Ordena de cima para baixo (y decrescente) e esquerda para direita (x crescente)
    tokens.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3) {
        return b.y - a.y;
      }
      return a.x - b.x;
    });

    const linhasPagina: PositionedToken[][] = [];
    for (const token of tokens) {
      const ultimaLinha = linhasPagina[linhasPagina.length - 1];
      if (!ultimaLinha || Math.abs(ultimaLinha[0].y - token.y) > 3) {
        linhasPagina.push([token]);
      } else {
        ultimaLinha.push(token);
      }
    }

    for (const linhaTokens of linhasPagina) {
      linhaTokens.sort((a, b) => a.x - b.x);
      const texto = linhaTokens
        .map((t) => t.text.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (texto) {
        todasLinhas.push(texto);
      }
    }
  }

  return todasLinhas;
}
