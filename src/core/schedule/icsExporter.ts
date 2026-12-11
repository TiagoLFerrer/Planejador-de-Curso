import { decodificarHorarioSigaa, type SlotHorario } from "./sigaaTime";

export interface ItemCalendarioIcs {
  codigo: string;
  nome?: string;
  turma?: string;
  local?: string;
  horarioSigaa: string;
}

export interface OpcoesIcs {
  nomeCalendario?: string;
  /** Data base do início do semestre no formato YYYY-MM-DD (default: próxima segunda-feira). */
  dataInicio?: string;
  /** Data limite de repetição semanal no formato YYYY-MM-DD (default: 16 semanas após início). */
  dataFim?: string;
}

const ICS_BYDAY: Record<number, string> = {
  2: "MO",
  3: "TU",
  4: "WE",
  5: "TH",
  6: "FR",
  7: "SA",
};

function formatDateYmdCompact(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function findNextMonday(ref = new Date()): Date {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diff = day === 1 ? 0 : (8 - day) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d;
}

function firstOccurrenceForSigaaDay(startDate: Date, sigaaDay: number): Date {
  // sigaaDay: 2=Mon(1) .. 7=Sat(6)
  const targetJsDay = sigaaDay - 1;
  const result = new Date(startDate.getTime());
  const currentJsDay = result.getDay();
  const offset = (targetJsDay - currentJsDay + 7) % 7;
  result.setDate(result.getDate() + offset);
  return result;
}

function formatTimeCompact(hhmm: string): string {
  return `${hhmm.replace(":", "")}00`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function agruparSlotsConsecutivos(
  slots: SlotHorario[]
): { dia: number; inicio: string; fim: string }[] {
  const porDiaTurno = new Map<string, SlotHorario[]>();
  for (const s of slots) {
    const key = `${s.dia}_${s.turno}`;
    const arr = porDiaTurno.get(key) ?? [];
    arr.push(s);
    porDiaTurno.set(key, arr);
  }

  const blocos: { dia: number; inicio: string; fim: string }[] = [];
  for (const lista of porDiaTurno.values()) {
    lista.sort((a, b) => a.periodo - b.periodo);
    let atual = {
      dia: lista[0].dia,
      inicio: lista[0].inicio,
      fim: lista[0].fim,
      ultimoPeriodo: lista[0].periodo,
    };

    for (let i = 1; i < lista.length; i += 1) {
      const prox = lista[i];
      if (prox.periodo === atual.ultimoPeriodo + 1) {
        atual.fim = prox.fim;
        atual.ultimoPeriodo = prox.periodo;
      } else {
        blocos.push({ dia: atual.dia, inicio: atual.inicio, fim: atual.fim });
        atual = {
          dia: prox.dia,
          inicio: prox.inicio,
          fim: prox.fim,
          ultimoPeriodo: prox.periodo,
        };
      }
    }
    blocos.push({ dia: atual.dia, inicio: atual.inicio, fim: atual.fim });
  }

  return blocos;
}

/**
 * Gera um arquivo iCalendar (.ics) RFC 5545 com eventos semanais para as turmas informadas.
 */
export function gerarCalendarioIcs(
  itens: ItemCalendarioIcs[],
  opcoes: OpcoesIcs = {}
): string {
  const startDate = opcoes.dataInicio
    ? parseIsoDateLocal(opcoes.dataInicio)
    : findNextMonday();
  const endDate = opcoes.dataFim
    ? parseIsoDateLocal(opcoes.dataFim)
    : new Date(startDate.getTime() + 16 * 7 * 24 * 60 * 60 * 1000);

  const untilCompact = `${formatDateYmdCompact(endDate)}T235959`;
  const nomeCal = escapeIcsText(opcoes.nomeCalendario ?? "Grade UnB");
  const stamp = `${formatDateYmdCompact(new Date())}T000000Z`;

  const linhas: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Planejador Grade UnB//PT-BR",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${nomeCal}`,
  ];

  let eventIdx = 1;
  for (const item of itens) {
    const slots = decodificarHorarioSigaa(item.horarioSigaa);
    if (slots.length === 0) {
      continue;
    }

    const blocos = agruparSlotsConsecutivos(slots);
    const resumo = escapeIcsText(
      `${item.codigo}${item.nome ? ` - ${item.nome}` : ""}${item.turma ? ` (T${item.turma})` : ""}`
    );

    for (const bloco of blocos) {
      const occ = firstOccurrenceForSigaaDay(startDate, bloco.dia);
      const ymd = formatDateYmdCompact(occ);
      const byDay = ICS_BYDAY[bloco.dia] ?? "MO";

      linhas.push("BEGIN:VEVENT");
      linhas.push(`UID:unb-grade-${item.codigo}-${eventIdx++}@github-pages`);
      linhas.push(`DTSTAMP:${stamp}`);
      linhas.push(`DTSTART;TZID=America/Sao_Paulo:${ymd}T${formatTimeCompact(bloco.inicio)}`);
      linhas.push(`DTEND;TZID=America/Sao_Paulo:${ymd}T${formatTimeCompact(bloco.fim)}`);
      linhas.push(`RRULE:FREQ=WEEKLY;BYDAY=${byDay};UNTIL=${untilCompact}`);
      linhas.push(`SUMMARY:${resumo}`);
      if (item.local) {
        linhas.push(`LOCATION:${escapeIcsText(item.local)}`);
      }
      linhas.push("END:VEVENT");
    }
  }

  linhas.push("END:VCALENDAR");
  return `${linhas.join("\r\n")}\r\n`;
}
