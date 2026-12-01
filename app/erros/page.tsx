"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import ProducaoLayout, { Aviso, api, mensagemErro } from "@/components/Layout";
import { useTabela } from "@/components/Tabela";
import { Costureira, NOME_PARTE, PARTES, formatarData, hojeISO } from "@/lib/producao";
import { PRESETS, periodo } from "@/lib/periodos";
import { CupomBusca, ErroCostura, TIPOS_ERRO } from "@/lib/erros";

type Busca = { op: string; cupomId: number | null; cupons: CupomBusca[] };
type Resposta = { erros: ErroCostura[]; costurado: Record<string, number>; totalCosturado: number; tipos: string[]; sql?: string };

// os apontamentos entram no dia seguinte: em 30 dias sempre há produção para comparar
const PRESETS_ERROS: [string, string][] = [...PRESETS, ["30dias", "Últimos 30 dias"]];

const n = (v: number) => v.toLocaleString("pt-BR");
const pecasTexto = (v: number) => `${n(v)} ${v === 1 ? "peça" : "peças"}`;
const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const SEM_NOME = "Não identificada";
const ABREVIADA = { superior: "Sup", inferior: "Inf" } as const;

const chavePeca = (c: CupomBusca) => [c.referencia, c.cor ?? "", c.tamanho ?? ""].join("|");
const chaveOperacao = (c: CupomBusca) => `${c.parte}|${c.nome_operacao}`;
const distintos = <T,>(lista: T[], chave: (i: T) => string) => Array.from(new Map(lista.map((i) => [chave(i), i])).values());

// Opções de "quem costurou": um cupom por costureira (ou por ticket, se ainda não apontado)
function opcoesDeQuem(cupons: CupomBusca[]) {
  return distintos(cupons, (c) => (c.costureira_id ? `c${c.costureira_id}` : `t${c.id}`));
}

export default function ErrosPage() {
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(periodo("30dias"));
  const [preset, setPreset] = useState("30dias");
  const [dados, setDados] = useState<Resposta | null>(null);
  const [costureiras, setCostureiras] = useState<Costureira[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // formulário
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState<Busca | null>(null);
  const [peca, setPeca] = useState("");
  const [operacao, setOperacao] = useState("");
  const [quem, setQuem] = useState(""); // "cupom:ID", "costureira:ID" ou "" (não identificada)
  const [tipo, setTipo] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [data, setData] = useState(hojeISO());
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  const nome = (id: number) => costureiras.find((c) => c.id === id)?.nome ?? `#${id}`;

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
  useEffect(() => {
    api<{ costureiras: Costureira[] }>("/api/costureiras")
      .then((r) => setCostureiras(r.costureiras))
      .catch((e) => setErro(mensagemErro(e)));
  }, []);

  // cupons da peça e da operação escolhidas
  const cuponsPeca = (busca?.cupons ?? []).filter((c) => chavePeca(c) === peca);
  const cuponsOperacao = cuponsPeca.filter((c) => chaveOperacao(c) === operacao);
  const pecas = distintos(busca?.cupons ?? [], chavePeca);
  const operacoes = distintos(cuponsPeca, chaveOperacao).sort(
    (a, b) => PARTES.indexOf(a.parte) - PARTES.indexOf(b.parte) || a.ordem - b.ordem
  );
  const quemCosturou = opcoesDeQuem(cuponsOperacao);
  // não dá para ter mais peças com erro do que as peças que a pessoa costurou nessa operação
  const cupomEscolhido = cuponsOperacao.find((c) => `cupom:${c.id}` === quem);
  const limitePecas = cupomEscolhido
    ? cuponsOperacao
        .filter((c) => (cupomEscolhido.costureira_id ? c.costureira_id === cupomEscolhido.costureira_id : c.id === cupomEscolhido.id))
        .reduce((s, c) => s + c.quantidade, 0)
    : undefined;

  function escolherOperacao(cupons: CupomBusca[], chave: string) {
    setOperacao(chave);
    const opcoes = opcoesDeQuem(cupons.filter((c) => chaveOperacao(c) === chave));
    // só uma pessoa fez: já vem escolhida; mais de uma: o acabamento diz qual
    setQuem(chave && opcoes.length === 1 ? `cupom:${opcoes[0].id}` : "");
  }
  function escolherPeca(chave: string) {
    setPeca(chave);
    setOperacao("");
    setQuem("");
  }

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setErro(null);
    setSucesso(null);
    try {
      const r = await api<Busca>(`/api/erros/busca?q=${encodeURIComponent(texto.trim())}`);
      setBusca(r);
      const lido = r.cupons.find((c) => c.id === r.cupomId);
      const unica = distintos(r.cupons, chavePeca);
      if (lido) {
        setPeca(chavePeca(lido));
        setOperacao(chaveOperacao(lido));
        setQuem(`cupom:${lido.id}`);
      } else escolherPeca(unica.length === 1 ? chavePeca(unica[0]) : "");
    } catch (err) {
      setBusca(null);
      escolherPeca("");
      setErro(mensagemErro(err));
    }
  }

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setSucesso(null);
    const p = cuponsPeca[0];
    const o = cuponsOperacao[0];
    const [origem, id] = quem.split(":");
    setSalvando(true);
    try {
      await api("/api/erros", {
        method: "POST",
        body: JSON.stringify({
          data,
          tipo,
          quantidade: Number(quantidade),
          observacao,
          cupom_id: origem === "cupom" ? Number(id) : null,
          costureira_id: origem === "costureira" ? Number(id) : null,
          op: busca?.op,
          referencia: p?.referencia,
          nome_item: p?.nome_item,
          cor: p?.cor,
          tamanho: p?.tamanho,
          parte: o?.parte,
          nome_operacao: o?.nome_operacao,
        }),
      });
      setSucesso(`Erro registrado: ${tipo} · ${pecasTexto(Number(quantidade))}.`);
      // a OP e a peça ficam, para registrar outro erro nela
      setOperacao("");
      setQuem("");
      setTipo("");
      setQuantidade("1");
      setObservacao("");
      setTexto("");
      campo.current?.focus();
      await carregar();
    } catch (err) {
      setErro(mensagemErro(err));
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(e: ErroCostura) {
    if (!confirm(`Excluir o registro "${e.tipo}" (${pecasTexto(e.quantidade)}, ${e.costureira ?? SEM_NOME})? Não dá para desfazer.`)) return;
    try {
      await api(`/api/erros?id=${e.id}`, { method: "DELETE" });
      await carregar();
    } catch (err) {
      setErro(mensagemErro(err));
    }
  }

  const quemTexto = (e: ErroCostura) => e.costureira ?? (e.aguardandoApontamento ? "Aguardando apontamento" : SEM_NOME);
  const tabela = useTabela<ErroCostura>(
    dados?.erros ?? [],
    [
      { id: "data", titulo: "Dia", valor: (e) => e.data, texto: (e) => formatarData(e.data) },
      { id: "costureira", titulo: "Costureira", valor: quemTexto },
      { id: "tipo", titulo: "Erro", valor: (e) => e.tipo },
      { id: "quantidade", titulo: "Peças", alinhar: "right", valor: (e) => e.quantidade },
      { id: "op", titulo: "OP", valor: (e) => e.op },
      {
        id: "peca",
        titulo: "Peça",
        valor: (e) => [e.referencia, e.cor, e.tamanho].filter(Boolean).join(" · "),
      },
      {
        id: "operacao",
        titulo: "Operação",
        valor: (e) => (e.nome_operacao ? `${e.nome_operacao}${e.parte ? ` (${ABREVIADA[e.parte]})` : ""}` : ""),
      },
      { id: "observacao", titulo: "Observação", valor: (e) => e.observacao },
      { id: "acoes", titulo: "", alinhar: "right", ordenavel: false, filtravel: false },
    ],
    { id: "data", direcao: "desc" }
  );

  // resumo do período
  const erros = dados?.erros ?? [];
  const totalPecas = erros.reduce((s, e) => s + e.quantidade, 0);
  const somar = (chave: (e: ErroCostura) => string) => {
    const mapa = new Map<string, number>();
    for (const e of erros) mapa.set(chave(e), (mapa.get(chave(e)) ?? 0) + e.quantidade);
    return Array.from(mapa.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
  };
  const porCostureira = somar((e) => (e.costureira_id === null ? "" : String(e.costureira_id)));
  const nomeDe = new Map(erros.filter((e) => e.costureira_id !== null).map((e) => [String(e.costureira_id), e.costureira ?? ""]));
  // a posição é só de quem foi identificada
  const ranking = porCostureira.filter(([id]) => id).map(([id, q]) => ({ id, nome: nomeDe.get(id) ?? id, q, costurado: dados?.costurado[id] ?? 0 }));
  const totalCosturado = dados?.totalCosturado ?? 0;
  const semNome = porCostureira.find(([id]) => !id)?.[1] ?? 0;
  const tipos = distintos([...(dados?.tipos ?? []), ...TIPOS_ERRO], (t) => t.toLowerCase()).sort((a, b) => a.localeCompare(b, "pt-BR"));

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
        <form onSubmit={buscar} className="campo erro-busca">
          <label htmlFor="busca-erro">OP ou código do cupom</label>
          <div className="erro-busca-linha">
            <input
              ref={campo}
              id="busca-erro"
              className="entrada"
              placeholder="Digite a OP ou escaneie o cupom"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              autoComplete="off"
            />
            <button type="submit" className="botao botao-secundario">
              <Search size={16} aria-hidden />
              Buscar
            </button>
          </div>
        </form>

        <form onSubmit={registrar} className="campos grade-erro">
          {busca && (
            <>
              <label className="campo">
                <span>Peça da OP {busca.op}</span>
                <select className="entrada" value={peca} onChange={(e) => escolherPeca(e.target.value)} required>
                  <option value="">Escolha a peça</option>
                  {pecas.map((p) => (
                    <option key={chavePeca(p)} value={chavePeca(p)}>
                      {[p.referencia, p.cor, p.tamanho].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </label>
              <label className="campo">
                <span>Operação com erro</span>
                <select className="entrada" value={operacao} onChange={(e) => escolherOperacao(cuponsPeca, e.target.value)} disabled={!peca}>
                  <option value="">Não sei / geral</option>
                  {PARTES.map((parte) => {
                    const lista = operacoes.filter((o) => o.parte === parte);
                    return lista.length ? (
                      <optgroup key={parte} label={NOME_PARTE[parte]}>
                        {lista.map((o) => (
                          <option key={chaveOperacao(o)} value={chaveOperacao(o)}>
                            {o.nome_operacao}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              </label>
            </>
          )}
          <label className="campo">
            <span>Quem costurou</span>
            <select className="entrada" value={quem} onChange={(e) => setQuem(e.target.value)}>
              <option value="">{quemCosturou.length > 1 ? "Mais de uma fez: escolha (ou deixe sem)" : SEM_NOME}</option>
              {quemCosturou.length > 0 && (
                <optgroup label="Pelos cupons">
                  {quemCosturou.map((c) => {
                    // o cupom lido pode não ser o primeiro da costureira: mantém o que foi escaneado
                    const id = cupomEscolhido && c.costureira_id && cupomEscolhido.costureira_id === c.costureira_id ? cupomEscolhido.id : c.id;
                    return (
                      <option key={c.id} value={`cupom:${id}`}>
                        {c.costureira_id ? nome(c.costureira_id) : `Ainda não apontado (ticket ${c.ticket_id})`}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              <optgroup label="Todas as costureiras">
                {costureiras
                  .filter((c) => c.ativa)
                  .map((c) => (
                    <option key={c.id} value={`costureira:${c.id}`}>
                      {c.nome}
                    </option>
                  ))}
              </optgroup>
            </select>
          </label>
          <label className="campo">
            <span>Tipo de erro</span>
            <input
              className="entrada"
              list="tipos-erro"
              placeholder="Escolha ou digite"
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              required
            />
            <datalist id="tipos-erro">
              {tipos.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
          <label className="campo">
            <span>Peças com erro</span>
            <input
              className="entrada num"
              type="number"
              min={1}
              max={limitePecas}
              step={1}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              required
            />
          </label>
          <label className="campo">
            <span>Dia em que foi visto</span>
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

      {erros.length > 0 && (
        <div className="erros-dupla" aria-busy={carregando}>
          <ErrosPorCostureira linhas={ranking} semNome={semNome} />
          <section className="bloco">
            <div className="bloco-cabecalho">
              <div>
                <h2>Por tipo de erro</h2>
                <p className="bloco-descricao">Peças com erro e a % do total.</p>
              </div>
            </div>
            <Barras itens={somar((e) => e.tipo).map(([t, q]) => ({ chave: t, nome: t, valor: q, nota: pct(q / totalPecas) }))} />
          </section>
        </div>
      )}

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
                    <td className={e.costureira ? "forte quebra" : "fraco quebra"}>{quemTexto(e)}</td>
                    <td className="quebra">{e.tipo}</td>
                    <td className="direita num forte">{n(e.quantidade)}</td>
                    <td className="num">{e.op ?? "—"}</td>
                    <td className="quebra">{[e.referencia, e.cor, e.tamanho].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="quebra">
                      {e.nome_operacao ?? "—"}
                      {e.nome_operacao && e.parte && <span className="fraco"> ({ABREVIADA[e.parte]})</span>}
                    </td>
                    <td className="quebra">{e.observacao || "—"}</td>
                    <td className="direita">
                      <button
                        type="button"
                        className="botao botao-pequeno botao-icone botao-fantasma"
                        onClick={() => excluir(e)}
                        aria-label={`Excluir o registro ${e.tipo}`}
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

function Barras({ itens }: { itens: { chave: string; nome: string; valor: number; nota: string }[] }) {
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div className="conserto-lista">
      {itens.map((i) => (
        <div key={i.chave} className="conserto-linha erro-linha">
          <div className="conserto-nome">
            <span>{i.nome}</span>
          </div>
          <div className="fila-barra conserto-barra" aria-hidden>
            <span style={{ width: `${(i.valor / maior) * 100}%` }} />
          </div>
          <span className="fila-valor num">
            {n(i.valor)} {i.nota && <span className="fraco">· {i.nota}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}
