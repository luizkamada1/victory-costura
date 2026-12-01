import { diaSemana, hojeISO } from "@/lib/producao";

function somarDias(iso: string, dias: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function periodo(preset: string): [string, string] {
  const hoje = hojeISO();
  const [a, m] = hoje.split("-").map(Number);
  switch (preset) {
    case "ontem":
      return [somarDias(hoje, -1), somarDias(hoje, -1)];
    case "semana":
      return [somarDias(hoje, -((diaSemana(hoje) + 6) % 7)), hoje];
    case "semana-passada": {
      // segunda a domingo da semana anterior
      const segunda = somarDias(hoje, -((diaSemana(hoje) + 6) % 7) - 7);
      return [segunda, somarDias(segunda, 6)];
    }
    case "30dias":
      return [somarDias(hoje, -29), hoje];
    case "mes":
      return [`${hoje.slice(0, 7)}-01`, hoje];
    case "mes-passado": {
      const inicio = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
      const fim = new Date(Date.UTC(a, m - 1, 0)).toISOString().slice(0, 10);
      return [inicio, fim];
    }
    default:
      return [hoje, hoje];
  }
}

export const PRESETS: [string, string][] = [
  ["hoje", "Hoje"],
  ["ontem", "Ontem"],
  ["semana", "Esta semana"],
  ["semana-passada", "Semana passada"],
  ["mes", "Este mês"],
  ["mes-passado", "Mês passado"],
];
