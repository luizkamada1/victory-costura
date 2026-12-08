import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase";
import { buscarTodos, respostaErro } from "@/lib/producao-api";
import { dataBrasilia } from "@/lib/producao";
import type { ErroCostura } from "@/lib/erros";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SQL_ERROS = `create table if not exists erros_costura (
  id bigint generated always as identity primary key,
  data date not null,
  op text,
  referencia text,
  nome_item text,
  cor text,
  tamanho text,
  parte text,
  nome_operacao text,
  ticket_operacao_id bigint references ticket_operacoes(id) on delete set null,
  costureira_id bigint references costureiras(id) on delete restrict,
  tipo text not null,
  quantidade integer not null check (quantidade > 0),
  observacao text,
  created_at timestamptz default now()
);
create index if not exists idx_erros_costura_data on erros_costura (data);
alter table erros_costura enable row level security;`;

const semTabela = (e: unknown) => {
  const codigo = (e as { code?: string } | null)?.code;
  return codigo === "42P01" || codigo === "PGRST205";
};
const ehData = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

type LinhaBanco = Omit<ErroCostura, "costureira" | "aguardandoApontamento"> & {
  ticket_operacoes: { costureira_id: number | null } | null;
};

// ?inicio=&fim= → erros do período, peças costuradas por costureira no período e tipos já usados
export async function GET(req: NextRequest) {
  try {
    const inicio = req.nextUrl.searchParams.get("inicio") ?? "";
    const fim = req.nextUrl.searchParams.get("fim") ?? "";
    if (!ehData(inicio) || !ehData(fim) || inicio > fim) return respostaErro(new Error("Período inválido"), 400);
    const supabase = getSupabaseServer();

    let linhas: LinhaBanco[];
    let tiposUsados: { tipo: string }[];
    try {
      [linhas, tiposUsados] = await Promise.all([
        buscarTodos<LinhaBanco>(
          (de, ate) =>
            supabase
              .from("erros_costura")
              .select(
                "id, data, op, referencia, nome_item, cor, tamanho, parte, nome_operacao, ticket_operacao_id, costureira_id, tipo, quantidade, observacao, ticket_operacoes!ticket_operacao_id(costureira_id)"
              )
              .gte("data", inicio)
              .lte("data", fim)
              .order("data", { ascending: false })
              .order("id", { ascending: false })
              .range(de, ate) as unknown as PromiseLike<{ data: LinhaBanco[] | null; error: unknown }>
        ),
        buscarTodos<{ tipo: string }>((de, ate) => supabase.from("erros_costura").select("tipo").order("id").range(de, ate)),
      ]);
    } catch (e) {
      if (semTabela(e)) return NextResponse.json({ erros: [], costurado: {}, totalCosturado: 0, tipos: [], sql: SQL_ERROS });
      throw e;
    }

    const [costureirasResp, cupons] = await Promise.all([
      supabase.from("costureiras").select("id, nome"),
      buscarTodos<{ costureira_id: number; ticket_id: number; parte: string; quantidade: number }>((de, ate) =>
        supabase
          .from("ticket_operacoes")
          .select("costureira_id, ticket_id, parte, quantidade")
          .gte("data_producao", inicio)
          .lte("data_producao", fim)
          .not("costureira_id", "is", null)
          .order("id")
          .range(de, ate)
      ),
    ]);
    if (costureirasResp.error) throw costureirasResp.error;
    const nomes = new Map((costureirasResp.data ?? []).map((c) => [c.id as number, c.nome as string]));
    // peças que cada uma costurou: a parte de um ticket conta uma vez, mesmo que ela tenha feito várias
    // operações nela (e uma vez no total, mesmo que várias pessoas tenham trabalhado nela)
    const costurado: Record<number, number> = {};
    let totalCosturado = 0;
    const vistos = new Set<string>();
    for (const c of cupons) {
      const parte = `${c.ticket_id}|${c.parte}`;
      if (!vistos.has(parte)) {
        vistos.add(parte);
        totalCosturado += c.quantidade;
      }
      if (!vistos.has(`${parte}|${c.costureira_id}`)) {
        vistos.add(`${parte}|${c.costureira_id}`);
        costurado[c.costureira_id] = (costurado[c.costureira_id] ?? 0) + c.quantidade;
      }
    }

    const erros: ErroCostura[] = linhas.map(({ ticket_operacoes: cupom, ...l }) => {
      // o cupom manda: se o apontamento for corrigido, o erro acompanha
      const id = cupom?.costureira_id ?? l.costureira_id;
      return {
        ...l,
        costureira_id: id,
        costureira: id === null ? null : nomes.get(id) ?? `#${id}`,
        aguardandoApontamento: id === null && l.ticket_operacao_id !== null,
      };
    });
    return NextResponse.json({ erros, costurado, totalCosturado, tipos: Array.from(new Set(tiposUsados.map((t) => t.tipo))) });
  } catch (err) {
    return respostaErro(err);
  }
}

// body: { data, tipo, quantidade, observacao?, cupom_id?, costureira_id?, op?, referencia?, nome_item?, cor?, tamanho?, parte?, nome_operacao? }
// Com cupom_id, os dados da peça e da operação vêm do cupom, e a costureira é a apontada nele.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const texto = (v: unknown) => String(v ?? "").trim() || null;
    const data = String(body.data ?? "");
    const quantidade = Number(body.quantidade);
    const cupomId = Number(body.cupom_id) || null;
    // o acabamento informa só a OP, a quantidade, o dia e a observação; o tipo é opcional
    let tipo = texto(body.tipo) ?? "";
    if (!ehData(data)) return respostaErro(new Error("Informe a data"), 400);
    if (data > dataBrasilia()) return respostaErro(new Error("Não dá para registrar erro numa data futura"), 400);
    if (!Number.isInteger(quantidade) || quantidade < 1) return respostaErro(new Error("Informe quantas peças estão com erro"), 400);

    const supabase = getSupabaseServer();
    let peca: Record<string, unknown> = {
      op: texto(body.op),
      referencia: texto(body.referencia),
      nome_item: texto(body.nome_item),
      cor: texto(body.cor),
      tamanho: texto(body.tamanho),
      parte: body.parte === "superior" || body.parte === "inferior" ? body.parte : null,
      nome_operacao: texto(body.nome_operacao),
      costureira_id: Number(body.costureira_id) || null,
    };
    if (cupomId) {
      const { data: cupom, error } = await supabase
        .from("ticket_operacoes")
        .select("id, parte, nome_operacao, tickets(op, referencia, nome_item, cor, tamanho)")
        .eq("id", cupomId)
        .maybeSingle();
      if (error) throw error;
      if (!cupom) return respostaErro(new Error("Cupom não encontrado"), 404);
      peca = {
        ...(cupom.tickets as unknown as Record<string, unknown>),
        parte: cupom.parte,
        nome_operacao: cupom.nome_operacao,
        costureira_id: null,
      };
    } else if (!peca.costureira_id && !peca.op) {
      return respostaErro(new Error("Informe a OP"), 400);
    } else if (peca.op) {
      const { data: tickets, error } = await supabase.from("tickets").select("id").eq("op", peca.op).limit(1);
      if (error) throw error;
      if (!tickets?.length) return respostaErro(new Error(`OP ${peca.op} não encontrada`), 404);
    }

    // mesmo tipo escrito com outra caixa ("costura torta") vira o que já existe
    const { data: iguais, error: erroTipo } = await supabase
      .from("erros_costura")
      .select("tipo")
      .ilike("tipo", tipo ? tipo.replace(/[\\%_]/g, "\\$&") : "")
      .limit(1);
    if (semTabela(erroTipo)) return respostaErro(new Error(`Falta preparar o banco. Rode no Supabase (SQL Editor): ${SQL_ERROS}`), 400);
    if (erroTipo) throw erroTipo;
    if (iguais?.length) tipo = iguais[0].tipo as string;

    const { data: criado, error } = await supabase
      .from("erros_costura")
      .insert({ ...peca, data, tipo, quantidade, observacao: texto(body.observacao), ticket_operacao_id: cupomId })
      .select("id")
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: criado.id });
  } catch (err) {
    return respostaErro(err);
  }
}

// ?id=1 → exclui um registro
export async function DELETE(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (!id) return respostaErro(new Error("Registro não informado"), 400);
    const { error } = await getSupabaseServer().from("erros_costura").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respostaErro(err);
  }
}
