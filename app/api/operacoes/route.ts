import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase";
import { buscarTodos, carregarAjustes, emBlocos, respostaErro } from "@/lib/producao-api";
import { PARTES, Parte, fatorGrade } from "@/lib/producao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getSupabaseServer();
    const { data, error } = await supabase
      .from("operacoes")
      .select("id, nome, tempo_minutos, maquina, parte")
      .order("parte", { ascending: false })
      .order("nome");
    if (error) throw error;
    const operacoes = (data ?? []).map((o) => ({ ...o, tempo_minutos: Number(o.tempo_minutos) }));
    return NextResponse.json({ operacoes });
  } catch (err) {
    return respostaErro(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const nome = String(body.nome ?? "").trim();
    const tempo = Number(body.tempo_minutos);
    const parte = body.parte as Parte;
    if (!nome) return respostaErro(new Error("Informe o nome da operação"), 400);
    if (!(tempo > 0)) return respostaErro(new Error("Informe o tempo da operação (maior que zero)"), 400);
    if (!PARTES.includes(parte)) return respostaErro(new Error("Informe a parte (superior ou inferior)"), 400);

    const linha = { nome, tempo_minutos: tempo, maquina: String(body.maquina ?? "").trim() || null, parte };
    const supabase = getSupabaseServer();
    if (body.id) {
      const { error } = await supabase.from("operacoes").update(linha).eq("id", body.id);
      if (error) throw error;
      // os cupons guardam uma cópia da operação; a máquina acompanha a mudança (o tempo não,
      // para não mexer na produção já apontada)
      const { error: erroCupons } = await supabase
        .from("ticket_operacoes")
        .update({ maquina: linha.maquina })
        .eq("operacao_id", body.id);
      if (erroCupons) throw erroCupons;

      // a pedido: os cupons ainda não apontados passam a usar o tempo novo (com o ajuste da grade do item);
      // os apontados nunca mudam, para não mexer na eficiência já calculada
      let atualizados = 0;
      if (body.atualizar_pendentes) {
        const { ajustes } = await carregarAjustes(supabase);
        type Pendente = { id: number; quantidade: number; tickets: { itens: { grades: string[] | null } | null } | null };
        const pendentes = await buscarTodos<Pendente>(
          (de, ate) =>
            supabase
              .from("ticket_operacoes")
              .select("id, quantidade, tickets(itens(grades))")
              .eq("operacao_id", body.id)
              .is("costureira_id", null)
              .order("id")
              .range(de, ate) as unknown as PromiseLike<{ data: Pendente[] | null; error: unknown }>
        );
        // agrupa os que ficam com o mesmo tempo e a mesma quantidade, para gravar de uma vez
        const grupos = new Map<string, { tempo: number; total: number; ids: number[] }>();
        for (const c of pendentes) {
          const t = Math.round(tempo * fatorGrade(c.tickets?.itens?.grades ?? [], ajustes) * 10000) / 10000;
          const total = Math.round(t * c.quantidade * 10000) / 10000;
          const g = grupos.get(`${t}|${total}`) ?? { tempo: t, total, ids: [] };
          g.ids.push(c.id);
          grupos.set(`${t}|${total}`, g);
        }
        for (const g of Array.from(grupos.values())) {
          for (const bloco of emBlocos(g.ids)) {
            const { data, error } = await supabase
              .from("ticket_operacoes")
              .update({ tempo_minutos: g.tempo, minutos_total: g.total })
              .in("id", bloco)
              .is("costureira_id", null)
              .select("id");
            if (error) throw error;
            atualizados += data?.length ?? 0;
          }
        }
      }
      return NextResponse.json({ ok: true, id: Number(body.id), atualizados });
    }
    const { data, error } = await supabase.from("operacoes").insert(linha).select("id").single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: data.id });
  } catch (err) {
    return respostaErro(err);
  }
}

// Tickets já gerados guardam uma cópia da operação, então excluir não afeta o histórico
export async function DELETE(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get("id"));
    const supabase = getSupabaseServer();
    const { error } = await supabase.from("operacoes").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respostaErro(err);
  }
}
