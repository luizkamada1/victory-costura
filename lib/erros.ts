import type { Parte } from "@/lib/producao";

// Tipos sugeridos; o acabamento pode digitar outros, que passam a aparecer na lista
export const TIPOS_ERRO = [
  "Costura aberta",
  "Costura torta",
  "Ponto falhado",
  "Franzido",
  "Peça furada",
  "Medida errada",
  "Acabamento malfeito",
  "Elástico malfeito",
  "Etiqueta errada",
  "Parte trocada",
  "Mancha ou sujeira",
];

export type ErroCostura = {
  id: number;
  data: string;
  op: string | null;
  referencia: string | null;
  nome_item: string | null;
  cor: string | null;
  tamanho: string | null;
  parte: Parte | null;
  nome_operacao: string | null;
  ticket_operacao_id: number | null;
  // quem costurou: a escolhida no registro ou a que está apontada no cupom (null = não identificada)
  costureira_id: number | null;
  costureira: string | null;
  // cupom ligado ao erro, mas ainda não apontado: o nome aparece quando for apontado
  aguardandoApontamento: boolean;
  tipo: string;
  quantidade: number;
  observacao: string | null;
};

// cupom (operação de um ticket) encontrado pela busca por OP ou código de barras
export type CupomBusca = {
  id: number;
  ticket_id: number;
  referencia: string;
  nome_item: string | null;
  cor: string | null;
  tamanho: string | null;
  quantidade: number;
  parte: Parte;
  ordem: number;
  nome_operacao: string;
  costureira_id: number | null;
};
