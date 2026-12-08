"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import ProducaoLayout, { Aviso, api, mensagemErro } from "@/components/Layout";
import { useTabela } from "@/components/Tabela";
import { formatarData, hojeISO } from "@/lib/producao";
import { PRESETS, periodo } from "@/lib/periodos";
import type { ErroCostura } from "@/lib/erros";

type Resposta = { erros: ErroCostura[]; costurado: Record<string, number>; totalCosturado: number; tipos: string[]; sql?: string };

// os apontamentos entram no dia seguinte: em 30 dias sempre há produção para comparar
const PRESETS_ERROS: [string, string][] = [...PRESETS, ["30dias", "Últimos 30 dias"]];

const n = (v: number) => v.toLocaleString("pt-BR");
const pecasTexto = (v: number) => `${n(v)} ${v === 1 ? "peça" : "peças"}`;
const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const SEM_NOME = "Não identificada";

export default function ErrosPage() {
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(periodo("30dias"));
  const [preset, setPreset] = useState("30dias");
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // formulário: só a OP, quantas peças, o dia e uma observação
  const [op, setOp] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [data, setData] = useState(hojeISO());
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    if (!inicio || !fim || inicio > fim) return;
    setCarregando(true);
    try {
      setDados(await api<Resposta>(`/api/erros?inicio=${inicio}&fim=${fim}`));
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setCarregando(false);
    }
  }, [inicio, fim]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    setSalvando(true);
    try {
      await api("/api/erros", {
        method: "POST",
        body: JSON.stringify({ op: op.trim(), quantidade: Number(quantidade), data, observacao }),
      });
      setSucesso(`Erro registrado: OP ${op.trim()} · ${pecasTexto(Number(quantidade))}.`);
      // o dia fica, para registrar a próxima OP
      setOp("");
      setQuantidade("1");
      setObservacao("");
      campo.current?.focus();
      await carregar();
    } catch (err) {
      setErro(mensagemErro(err));
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(e: ErroCostura) {
    if (!confirm(`Excluir o registro da OP ${e.op ?? "—"} (${pecasTexto(e.quantidade)}, ${formatarData(e.data)})? Não dá para desfazer.`)) return;
    try {
      await api(`/api/erros?id=${e.id}`, { method: "DELETE" });
      await carregar();
    } catch (err) {
      setErro(mensagemErro(err));
    }
  }

  const tabela = useTabela<ErroCostura>(
    dados?.erros ?? [],
    [
      { id: "data", titulo: "Dia", valor: (e) => e.data, texto: (e) => formatarData(e.data) },
      { id: "op", titulo: "OP", valor: (e) => e.op },
      { id: "quantidade", titulo: "Peças com erro", alinhar: "right", valor: (e) => e.quantidade },
      { id: "observacao", titulo: "Observação", valor: (e) => e.observacao },
      { id: "acoes", titulo: "", alinhar: "right", ordenavel: false, filtravel: false },
    ],
    { id: "data", direcao: "desc" }
  );

  // resumo do período
  const erros = dados?.erros ?? [];
  const totalPecas = erros.reduce((s, e) => s + e.quantidade, 0);
  // registros antigos ainda podem ter a costureira
  const porCostureira = new Map<string, number>();
  for (const e of erros) {
    const id = e.costureira_id === null ? "" : String(e.costureira_id);
    porCostureira.set(id, (porCostureira.get(id) ?? 0) + e.quantidade);
  }
  const nomeDe = new Map(erros.filter((e) => e.costureira_id !== null).map((e) => [String(e.costureira_id), e.costureira ?? ""]));
  const ranking = Array.from(porCostureira.entries())
    .filter(([id]) => id)
    .map(([id, q]) => ({ id, nome: nomeDe.get(id) ?? id, q, costurado: dados?.costurado[id] ?? 0 }));
  const totalCosturado = dados?.totalCosturado ?? 0;
  const semNome = porCostureira.get("") ?? 0;

  return (
    <ProducaoLayout titulo="Erros de costura" subtitulo="O acabamento registra aqui as peças que chegaram com erro.">
      {dados?.sql && (
        <Aviso tipo="alerta">
          <strong>Falta preparar o banco.</strong> Rode no Supabase (SQL Editor) e atualize a página:
          <pre className="sql-aviso">{dados.sql}</pre>
        </Aviso>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {sucesso && <Aviso tipo="ok">{sucesso}</Aviso>}

      <section className="bloco">
        <div className="bloco-cabecalho">
          <h2>Registrar erro</h2>
        </div>
        <form onSubmit={registrar} className="campos grade-erro">
          <label className="campo">
            <span>OP</span>
            <input
              ref={campo}
              className="entrada num"
              placeholder="Número da OP"
              value={op}
              onChange={(e) => setOp(e.target.value)}
              autoComplete="off"
              required
            />
          </label>
          <label className="campo">
            <span>Peças com erro</span>
            <input
              className="entrada num"
              type="number"
              min={1}
              step={1}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              required
            />
          </label>
          <label className="campo">
            <span>Dia</span>
            <input className="entrada" type="date" max={hojeISO()} value={data} onChange={(e) => setData(e.target.value)} required />
          </label>
          <label className="campo erro-observacao">
            <span>Observação (opcional)</span>
            <input className="entrada" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </label>
          <div className="erro-acao">
            <button type="submit" className="botao botao-primario" disabled={salvando || !!dados?.sql}>
              {salvando ? "Registrando…" : "Registrar erro"}
            </button>
          </div>
        </form>
      </section>

      <section className="bloco periodo">
        <div className="periodo-fichas" role="group" aria-label="Período">
          {PRESETS_ERROS.map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              className="ficha"
              aria-pressed={preset === id}
              onClick={() => {
                setPreset(id);
                setPeriodo(periodo(id));
              }}
            >
              {rotulo}
            </button>
          ))}
        </div>
        <div className="periodo-datas">
          <label className="campo">
            <span>De</span>
            <input
              type="date"
              className="entrada"
              value={inicio}
              onChange={(e) => {
                setPreset("");
                setPeriodo([e.target.value, fim]);
              }}
            />
          </label>
          <label className="campo">
            <span>Até</span>
            <input
              type="date"
              className="entrada"
              value={fim}
              onChange={(e) => {
                setPreset("");
                setPeriodo([inicio, e.target.value]);
              }}
            />
          </label>
        </div>
      </section>

      <section className="bloco" aria-busy={carregando}>
        <div className="capacidade-kpis erros-kpis num" style={{ opacity: carregando ? 0.5 : 1 }}>
          <div>
            <span className="indicador-rotulo">Peças com erro</span>
            <strong>{dados ? n(totalPecas) : "—"}</strong>
            <span className="kpi-nota">
              em {n(erros.length)} {erros.length === 1 ? "registro" : "registros"}
            </span>
          </div>
          <div>
            <span className="indicador-rotulo">Peças costuradas</span>
            <strong>{dados ? n(totalCosturado) : "—"}</strong>
            <span className="kpi-nota">com algum cupom apontado no período</span>
          </div>
          <div>
            <span className="indicador-rotulo">Percentual de erro</span>
            <strong>{totalCosturado > 0 ? pct(totalPecas / totalCosturado) : "—"}</strong>
            <span className="kpi-nota">
              {totalCosturado > 0 ? `${n(totalPecas)} de ${n(totalCosturado)} peças` : "nada apontado neste período"}
            </span>
          </div>
        </div>
      </section>

      {ranking.length > 0 && <ErrosPorCostureira linhas={ranking} semNome={semNome} />}

      <section className="bloco" aria-busy={carregando}>
        <div className="bloco-cabecalho">
          <h2>
            Registros<span className="contagem">{erros.length}</span>
          </h2>
          {erros.length > 0 && <span className="fraco num">{pecasTexto(totalPecas)} com erro</span>}
        </div>
        {erros.length === 0 ? (
          <div className="vazio">
            <strong>{carregando ? "Carregando…" : "Nenhum erro registrado neste período"}</strong>
          </div>
        ) : (
          <div className="tabela-caixa">
            <table className="tabela">
              {tabela.thead}
              <tbody>
                {tabela.visiveis.map((e) => (
                  <tr key={e.id}>
                    <td className="num">{formatarData(e.data)}</td>
                    <td className="num forte">{e.op ?? "—"}</td>
                    <td className="direita num forte">{n(e.quantidade)}</td>
                    <td className="quebra">{e.observacao || "—"}</td>
                    <td className="direita">
                      <button
                        type="button"
                        className="botao botao-pequeno botao-icone botao-fantasma"
                        onClick={() => excluir(e)}
                        aria-label={`Excluir o registro da OP ${e.op ?? ""}`}
                        title="Excluir"
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {tabela.rodape}
          </div>
        )}
      </section>
    </ProducaoLayout>
  );
}

type LinhaCostureira = { id: string; nome: string; q: number; costurado: number };

/** Quanto cada costureira errou: peças com erro ÷ peças que ela costurou no período. */
function ErrosPorCostureira({ linhas, semNome }: { linhas: LinhaCostureira[]; semNome: number }) {
  const taxa = (l: LinhaCostureira) => (l.costurado > 0 ? l.q / l.costurado : null);
  const tabela = useTabela<LinhaCostureira>(
    linhas,
    [
      { id: "nome", titulo: "Costureira", valor: (l) => l.nome },
      { id: "errou", titulo: "Errou", alinhar: "right", valor: (l) => l.q },
      { id: "fez", titulo: "Fez", alinhar: "right", valor: (l) => l.costurado },
      {
        id: "taxa",
        titulo: "% de erro",
        alinhar: "right",
        valor: (l) => (taxa(l) === null ? null : Math.round(taxa(l)! * 10000) / 100),
        texto: (l) => (taxa(l) === null ? "—" : pct(taxa(l)!)),
      },
    ],
    { id: "errou", direcao: "desc" }
  );
  return (
    <section className="bloco">
      <div className="bloco-cabecalho">
        <div>
          <h2>Por costureira</h2>
          <p className="bloco-descricao">Peças que errou, peças que fez no período e o percentual (errou ÷ fez).</p>
        </div>
      </div>
      <div className="tabela-caixa">
        <table className="tabela tabela-compacta">
          {tabela.thead}
          <tbody>
            {tabela.visiveis.map((l) => (
              <tr key={l.id}>
                <td className="forte quebra">{l.nome}</td>
                <td className="direita num forte">{n(l.q)}</td>
                <td className="direita num">{l.costurado > 0 ? n(l.costurado) : "—"}</td>
                <td className="direita num forte">{taxa(l) === null ? "—" : pct(taxa(l)!)}</td>
              </tr>
            ))}
            {semNome > 0 && !tabela.filtrando && (
              <tr>
                <td className="fraco">{SEM_NOME}</td>
                <td className="direita num">{n(semNome)}</td>
                <td className="direita">—</td>
                <td className="direita">—</td>
              </tr>
            )}
          </tbody>
        </table>
        {tabela.rodape}
      </div>
    </section>
  );
}
