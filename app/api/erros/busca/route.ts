import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase";
import { buscarTodos, emBlocos, respostaErro } from "@/lib/producao-api";
import { Parte, idDoCodigo } from "@/lib/producao";
import type { CupomBusca } from "@/lib/erros";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TicketLido = { id: number; op: string; referencia: string; nome_item: string | null; cor: string | null; tamanho: string | null; quantidade: number };
type CupomLido = { id: number; ticket_id: number; parte: Parte; ordem: number; nome_operacao: string; quantidade: number; costureira_id: number | null };

// ?q=3536 (OP) ou ?q=00012345 (código de barras do cupom, 8 números) → cupons da OP, com quem costurou cada um.
// Pelo código, cupomId diz qual cupom foi lido.
export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
    if (!q) return respostaErro(new Error("Informe a OP ou o código do cupom"), 400);
    const supabase = getSupabaseServer();

    let op = q;
    let cupomId: number | null = null;
    const id = /^\d{8}$/.test(q) ? idDoCodigo(q) : null;
    if (id) {
      const { data, error } = await supabase.from("ticket_operacoes").select("id, tickets(op)").eq("id", id).maybeSingle();
      if (error) throw error;
      if (data) {
        cupomId = data.id;
        op = (data.tickets as unknown as { op: string }).op;
      }
    }

    const tickets = await buscarTodos<TicketLido>((de, ate) =>
      supabase.from("tickets").select("id, op, referencia, nome_item, cor, tamanho, quantidade").eq("op", op).order("id").range(de, ate)
    );
    if (!tickets.length) {
      return respostaErro(new Error(id ? `Cupom ${q} não encontrado` : `Nenhum ticket gerado para a OP ${q}`), 404);
    }
    const porId = new Map(tickets.map((t) => [t.id, t]));
    const cupons: CupomBusca[] = [];
    for (const bloco of emBlocos(tickets.map((t) => t.id))) {
      const lidos = await buscarTodos<CupomLido>((de, ate) =>
        supabase
          .from("ticket_operacoes")
          .select("id, ticket_id, parte, ordem, nome_operacao, quantidade, costureira_id")
          .in("ticket_id", bloco)
          .order("id")
          .range(de, ate)
      );
      for (const c of lidos) {
        const t = porId.get(c.ticket_id)!;
        cupons.push({ ...c, referencia: t.referencia, nome_item: t.nome_item, cor: t.cor, tamanho: t.tamanho });
      }
    }
    return NextResponse.json({ op, cupomId, cupons });
  } catch (err) {
    return respostaErro(err);
  }
}
