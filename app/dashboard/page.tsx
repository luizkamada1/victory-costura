"use client";

import { Fragment, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, Download } from "lucide-react";
import ProducaoLayout, { Aviso, api, mensagemErro } from "@/components/Layout";
import { BarraEficiencia, pct } from "@/components/Medidas";
import GraficoEficiencia, { PontoEficiencia } from "@/components/GraficoEficiencia";
import { useTabela } from "@/components/Tabela";
import { TituloRecolhivel } from "@/components/Recolhivel";
import GraficoCostureiras, { Ordem } from "@/components/GraficoCostureiras";
import GraficoPecas from "@/components/GraficoPecas";
import FilaMaquinas from "@/components/FilaMaquinas";
import CapacidadeCostura from "@/components/CapacidadeCostura";
import ConsertoOficinas, { ResumoConsertos } from "@/components/ConsertoOficinas";
import MaquinasCostureiras from "@/components/MaquinasCostureiras";
import SeletorCostureiras from "@/components/SeletorCostureiras";
import { type ResumoPecas, porSemana, segundaDa } from "@/lib/pecas";
import { PRESETS, periodo } from "@/lib/periodos";
import { DIAS_SEMANA, corEficiencia, diaSemana, formatarData, formatarMinutos } from "@/lib/producao";

// Eficiência   = produzido ÷ disponível (jornada menos as ausências dela): rende bem quando está presente?
// Produtividade = produzido ÷ previsto (jornada sem descontar as ausências): quanto entregou do que se esperava?
type Dia = {
  data: string;
  jornada: number;
  ocorrencias: number;
  disponivel: number;
  previsto: number;
  ausencias: number;
  produzido: number;
  operacoes: number;
  pecas: number;
};
type Linha = {
  id: number;
  nome: string;
  setor: string | null;
  ativa: boolean;
  disponivel: number;
  previsto: number;
  ausencias: number;
  produzido: number;
  operacoes: number;
  eficiencia: number | null;
  produtividade: number | null;
  dias: Dia[];
  maquinas?: { maquina: string; minutos: number }[];
};

// "1" = o usuário deixou o resumo aberto; sem nada salvo, começa fechado
const CHAVE_RESUMO = "costura:eficiencia-resumo-aberto";

// dias que entram no gráfico: com produção e com tempo disponível
const apurados = (dias: PontoEficiencia[]) =>
  dias.filter((d) => d.produzido > 0 && d.disponivel > 0).sort((a, b) => a.data.localeCompare(b.data));

const minutos = (m: number) => m.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const razao = (a: number, b: number) => (b > 0 ? a / b : null);
const emPct = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 10);

function situacao(v: number | null) {
  if (v === null) return null;
  return v >= 0.85 ? "Dentro do esperado" : v >= 0.65 ? "Atenção" : "Abaixo do esperado";
}

const DICA_EFICIENCIA = "Produzido ÷ tempo disponível (jornada menos as ausências). Mostra o rendimento enquanto está presente.";
const DICA_PRODUTIVIDADE = "Produzido ÷ jornada prevista, sem descontar as ausências. Mostra quanto entregou do que se esperava.";

export default function DashboardPage() {
  const [[inicio, fim], setPeriodo] = useState<[string, string]>(periodo("mes"));
  const [preset, setPreset] = useState("mes");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [ultimoApontado, setUltimoApontado] = useState<string | null>(null);
  const [pecas, setPecas] = useState<ResumoPecas | null>(null);
  const [consertos, setConsertos] = useState<ResumoConsertos | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);
  const [resumoAberto, setResumoAberto] = useState(false);
  // costureiras do gráfico por dia (nenhuma = equipe)
  const [costureirasGrafico, setCostureirasGrafico] = useState<number[]>([]);
  const [ordemBarras, setOrdemBarras] = useState<Ordem>("eficiencia");
  // gráfico de peças por dia ou por semana (por semana só quando o período passa de uma semana)
  const [pecasPor, setPecasPor] = useState<"dia" | "semana">("dia");

  // lembra neste navegador se o resumo foi aberto
  useEffect(() => {
    try {
      if (localStorage.getItem(CHAVE_RESUMO) === "1") setResumoAberto(true);
    } catch {}
  }, []);
  function alternarResumo() {
    setResumoAberto((v) => {
      try {
        localStorage.setItem(CHAVE_RESUMO, v ? "0" : "1");
      } catch {}
      return !v;
    });
  }

  useEffect(() => {
    if (!inicio || !fim) return;
    setCarregando(true);
    setErro(null);
    api<{ costureiras: Linha[]; ultimoApontado?: string | null; pecas?: ResumoPecas; consertos?: ResumoConsertos }>(`/api/eficiencia?inicio=${inicio}&fim=${fim}`)
      .then((r) => {
        setLinhas(r.costureiras);
        setUltimoApontado(r.ultimoApontado ?? null);
        setPecas(r.pecas ?? null);
        setConsertos(r.consertos ?? null);
      })
      .catch((e) => setErro(mensagemErro(e)))
      .finally(() => setCarregando(false));
  }, [inicio, fim]);

  const tabela = useTabela<Linha>(
    linhas,
    [
      { id: "ranking", titulo: <span title="Posição pela eficiência (ou pela produtividade, ao ordenar por ela)">Nº</span>, alinhar: "center", largura: 44 },
      { id: "nome", titulo: "Costureira", valor: (l) => l.nome },
      { id: "setor", titulo: "Setor", valor: (l) => l.setor },
      {
        id: "previsto",
        titulo: <span title="Jornada prevista no período, com horas extras e ocorrências da fábrica">Jornada</span>,
        alinhar: "right",
        valor: (l) => l.previsto,
        texto: (l) => formatarMinutos(l.previsto),
      },
      {
        id: "ausencias",
        titulo: <span title="Faltas e saídas lançadas para a costureira em Jornada e Ocorrências">Ausências</span>,
        alinhar: "right",
        valor: (l) => l.ausencias,
        texto: (l) => formatarMinutos(l.ausencias),
      },
      {
        id: "produzido",
        titulo: "Produzido",
        alinhar: "right",
        valor: (l) => l.produzido,
        texto: (l) => formatarMinutos(l.produzido),
      },
      { id: "cupons", titulo: "Cupons", alinhar: "right", valor: (l) => l.operacoes },
      {
        id: "eficiencia",
        titulo: <span title={DICA_EFICIENCIA}>Eficiência</span>,
        largura: "19%",
        // em %, para o filtro aceitar ">80"
        valor: (l) => emPct(l.eficiencia),
        texto: (l) => pct(l.eficiencia),
      },
      {
        id: "produtividade",
        titulo: <span title={DICA_PRODUTIVIDADE}>Produtividade</span>,
        largura: "19%",
        valor: (l) => emPct(l.produtividade),
        texto: (l) => pct(l.produtividade),
      },
    ],
    { id: "eficiencia", direcao: "desc" }
  );
  const visiveis = tabela.visiveis;
  // ranking entre todas as costureiras do período (filtrar não muda a posição); empate divide a posição
  const notaRanking = (l: Linha) => (tabela.ordem?.id === "produtividade" ? l.produtividade : l.eficiencia);
  const posicao = (l: Linha) => {
    const nota = notaRanking(l);
    return nota === null ? null : 1 + linhas.filter((o) => (notaRanking(o) ?? -1) > nota).length;
  };
  const totalDisp = visiveis.reduce((s, l) => s + l.disponivel, 0);
  const totalPrev = visiveis.reduce((s, l) => s + l.previsto, 0);
  const totalAus = visiveis.reduce((s, l) => s + l.ausencias, 0);
  const totalProd = visiveis.reduce((s, l) => s + l.produzido, 0);
  const totalCupons = visiveis.reduce((s, l) => s + l.operacoes, 0);
  const efPeriodo = razao(totalProd, totalDisp);
  const prodPeriodo = razao(totalProd, totalPrev);

  // Gráfico por dia: os dias apurados (com produção) do período, somando as costureiras visíveis na tabela
  // costureiras marcadas no seletor: a linha soma só elas
  const escolhidas = linhas.filter((l) => costureirasGrafico.includes(l.id));
  const porDia = new Map<string, PontoEficiencia & { previsto: number }>();
  for (const l of escolhidas.length ? escolhidas : visiveis) {
    for (const d of l.dias) {
      const atual = porDia.get(d.data) ?? { data: d.data, produzido: 0, disponivel: 0, previsto: 0 };
      atual.produzido += d.produzido;
      atual.disponivel += d.disponivel;
      atual.previsto += d.previsto;
      porDia.set(d.data, atual);
    }
  }
  const pontosGrafico = apurados(Array.from(porDia.values()));
  const nomeGrafico =
    escolhidas.length === 1 ? escolhidas[0].nome : escolhidas.length > 1 ? `${escolhidas.length} costureiras` : undefined;

  const podeSemana = !!inicio && !!fim && segundaDa(inicio) !== segundaDa(fim);
  const pecasSemanal = podeSemana && pecasPor === "semana";
  const barrasPecas = pecasSemanal ? porSemana(pecas?.porDia ?? [], inicio, fim) : pecas?.porDia ?? [];

  async function exportar() {
    const XLSX = await import("xlsx");
    const resumo = visiveis.map((l) => ({
      Costureira: l.nome,
      Setor: l.setor ?? "",
      "Jornada prevista (min)": l.previsto,
      "Ausências (min)": l.ausencias,
      "Minutos disponíveis": l.disponivel,
      "Minutos produzidos": Math.round(l.produzido * 10) / 10,
      Cupons: l.operacoes,
      "Eficiência (%)": emPct(l.eficiencia) ?? "",
      "Produtividade (%)": emPct(l.produtividade) ?? "",
    }));
    const diario = visiveis.flatMap((l) =>
      l.dias.map((d) => ({
        Costureira: l.nome,
        Data: formatarData(d.data),
        "Jornada (min)": d.jornada,
        "Ocorrências (min)": d.ocorrencias,
        "Ausências (min)": d.ausencias,
        "Disponível (min)": d.disponivel,
        "Produzido (min)": Math.round(d.produzido * 10) / 10,
        "Eficiência (%)": emPct(razao(d.produzido, d.disponivel)) ?? "",
        "Produtividade (%)": emPct(razao(d.produzido, d.previsto)) ?? "",
      }))
    );
    const folhaMaquinas = visiveis.flatMap((l) => {
      const total = (l.maquinas ?? []).reduce((s, m) => s + m.minutos, 0);
      return (l.maquinas ?? []).map((m) => ({
        Costureira: l.nome,
        Máquina: m.maquina,
        "Minutos produzidos": Math.round(m.minutos * 10) / 10,
        "Proporção (%)": total > 0 ? Math.round((m.minutos / total) * 1000) / 10 : "",
      }));
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), "Resumo");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(diario), "Por dia");
    if (folhaMaquinas.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(folhaMaquinas), "Máquinas");
    if (pecas?.porDia.length) {
      const folhaPecas = pecas.porDia.map((d) => ({
        Data: formatarData(d.data),
        "Peças prontas": d.pecas,
        "Conjuntos prontos": d.conjuntos ?? 0,
        "Partes superiores prontas": d.superior,
        "Partes inferiores prontas": d.inferior,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(folhaPecas), "Peças por dia");
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(pecas.porReferencia.map((r) => ({ Referência: r.referencia, Pijama: r.nome ?? "", Peças: r.pecas }))),
        "Peças por referência"
      );
    }
    XLSX.writeFile(wb, `dashboard_${inicio}_${fim}.xlsx`);
  }

  return (
    <ProducaoLayout
      titulo="Dashboard"
      subtitulo="Peças produzidas, eficiência e produtividade da costura no período."
      acoes={
        <button type="button" className="botao botao-secundario" onClick={exportar} disabled={!visiveis.length}>
          <Download size={16} aria-hidden />
          Exportar para Excel
        </button>
      }
    >
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <section className="bloco periodo">
        <div className="periodo-fichas" role="group" aria-label="Período">
          {PRESETS.map(([id, rotulo]) => (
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
        {ultimoApontado && ultimoApontado < fim && (
          <p className="nota-apontamento">
            Produção apontada até <strong>{formatarData(ultimoApontado)}</strong>. Os dias seguintes ainda não entram
            na conta; passam a contar quando forem apontados.
          </p>
        )}
      </section>

      <div className="resumo-cabecalho">
        <TituloRecolhivel aberto={resumoAberto} onAlternar={alternarResumo}>
          Resumo do período
        </TituloRecolhivel>
        {!resumoAberto && (
          <span className="resumo-linha num" style={{ opacity: carregando ? 0.5 : 1 }}>
            <span className="fraco">Eficiência</span>
            <strong style={{ color: corEficiencia(efPeriodo) }}>{pct(efPeriodo)}</strong>
            <span className="fraco">Produtividade</span>
            <strong style={{ color: corEficiencia(prodPeriodo) }}>{pct(prodPeriodo)}</strong>
            <span className="fraco">Peças</span>
            <strong>{(pecas?.total ?? 0).toLocaleString("pt-BR")}</strong>
          </span>
        )}
      </div>

      {resumoAberto && (
        <div className="resumo-dashboard">
          {/* indicadores numa faixa só, e os dois gráficos lado a lado: o dashboard cabe sem rolar tanto */}
          <div className="kpis" style={{ opacity: carregando ? 0.5 : 1 }} aria-busy={carregando}>
            <section className="bloco kpi">
              <Indicador rotulo="Eficiência" dica={DICA_EFICIENCIA} valor={efPeriodo} classe="legenda-ef" />
            </section>
            <section className="bloco kpi">
              <Indicador rotulo="Produtividade" dica={DICA_PRODUTIVIDADE} valor={prodPeriodo} classe="legenda-prod" />
            </section>
            <section className="bloco kpi">
              <div className="indicador">
                <span className="indicador-rotulo">Peças prontas</span>
                <div className="numero-heroi num">{(pecas?.total ?? 0).toLocaleString("pt-BR")}</div>
                <span className="kpi-nota">{(pecas?.totalConjuntos ?? 0).toLocaleString("pt-BR")} conjuntos · equipe toda</span>
              </div>
            </section>
            <section className="bloco kpi">
              <div className="indicador">
                <span className="indicador-rotulo">Média de peças por dia</span>
                <div className="numero-heroi num">
                  {pecas?.porDia.length ? Math.round(pecas.total / pecas.porDia.length).toLocaleString("pt-BR") : "—"}
                </div>
                <span className="kpi-nota">
                  {pecas?.porDia.length ? `em ${pecas.porDia.length} ${pecas.porDia.length === 1 ? "dia" : "dias"}` : ""}
                </span>
              </div>
            </section>
          </div>

          <div className="graficos-dupla">
            <section className="bloco" aria-busy={carregando}>
              <div className="bloco-cabecalho" style={{ alignItems: "flex-start" }}>
                <div>
                  <h2>Eficiência por dia</h2>
                  <div className="legenda" style={{ marginTop: 4 }}>
                    <span>
                      <i className="legenda-ef" /> Eficiência
                    </span>
                    <span>
                      <i className="legenda-linha-prod" /> Produtividade
                    </span>
                  </div>
                </div>
                <SeletorCostureiras
                  opcoes={linhas}
                  marcadas={costureirasGrafico}
                  onChange={setCostureirasGrafico}
                  rotuloTodas={tabela.filtrando ? "Costureiras filtradas" : "Toda a equipe"}
                />
              </div>
              <GraficoEficiencia pontos={pontosGrafico} carregando={carregando} nome={nomeGrafico} />
            </section>

            <section className="bloco" aria-busy={carregando}>
              <div className="bloco-cabecalho" style={{ flexWrap: "wrap", rowGap: 6 }}>
                <h2>{pecasSemanal ? "Peças por semana" : "Peças por dia"}</h2>
                {podeSemana && (
                  <div className="periodo-fichas fichas-agrupar" role="group" aria-label="Agrupar as peças por">
                    {(
                      [
                        ["dia", "Dia"],
                        ["semana", "Semana"],
                      ] as const
                    ).map(([id, rotulo]) => (
                      <button key={id} type="button" className="ficha" aria-pressed={pecasPor === id} onClick={() => setPecasPor(id)}>
                        {rotulo}
                      </button>
                    ))}
                  </div>
                )}
                {!!pecas?.total && (
                  <span className="fraco num" style={{ fontSize: 13 }}>
                    {pecas.total.toLocaleString("pt-BR")} peças · <strong style={{ color: "var(--tinta)" }}>{(pecas.totalConjuntos ?? 0).toLocaleString("pt-BR")} conjuntos</strong>
                  </span>
                )}
              </div>
              <div className="legenda" style={{ marginBottom: 6 }}>
                <span>
                  <i className="barra-pecas" style={{ background: "var(--rosa-escuro)" }} /> Peças prontas
                </span>
                <span>
                  <i className="legenda-linha-conjuntos" /> Conjuntos prontos
                </span>
              </div>
              <GraficoPecas dias={barrasPecas} carregando={carregando} />
            </section>
          </div>

          <section className="bloco" aria-busy={carregando}>
            <div className="bloco-cabecalho" style={{ alignItems: "flex-start", marginBottom: 10 }}>
              <div>
                <h2>Comparativo por costureira</h2>
              </div>
              <div className="ordem-grafico">
                Ordenar por
                <div className="periodo-fichas" role="group" aria-label="Ordenar o gráfico por">
                  {(
                    [
                      ["eficiencia", "Eficiência"],
                      ["produtividade", "Produtividade"],
                    ] as [Ordem, string][]
                  ).map(([id, rotulo]) => (
                    <button key={id} type="button" className="ficha" aria-pressed={ordemBarras === id} onClick={() => setOrdemBarras(id)}>
                      {rotulo}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="legenda" style={{ marginBottom: 8 }}>
              <span>
                <i className="legenda-ef" /> Eficiência
              </span>
              <span>
                <i className="legenda-prod" /> Produtividade
              </span>
            </div>
            <GraficoCostureiras barras={visiveis.filter((l) => l.previsto > 0)} ordem={ordemBarras} carregando={carregando} />
          </section>

          <CapacidadeCostura inicio={inicio} fim={fim} pecasSaida={pecas?.total ?? 0} />

          {consertos && consertos.minutos > 0 && (
            <ConsertoOficinas
              consertos={consertos}
              minutosTrabalhados={linhas.reduce((s, l) => s + l.disponivel, 0) + consertos.minutos}
              carregando={carregando}
            />
          )}

          <MaquinasCostureiras linhas={visiveis} carregando={carregando} />

          <FilaMaquinas />
        </div>
      )}

      <section className="bloco" aria-busy={carregando}>
        <div className="bloco-cabecalho">
          <div>
            <h2>Por costureira</h2>
            <p className="bloco-descricao">
              Clique numa linha para ver o dia a dia. Todas as barras usam a mesma régua; o traço marca 100%.
            </p>
          </div>
          {carregando && <span className="fraco" style={{ fontSize: 12.5 }}>Atualizando…</span>}
        </div>
        <div className="tabela-caixa">
          <table className="tabela">
            {tabela.thead}
            <tbody>
              {visiveis.map((l) => {
                const aberto = aberta === l.id;
                return (
                  <Fragment key={l.id}>
                    <tr
                      style={{ cursor: "pointer" }}
                      onClick={() => setAberta(aberto ? null : l.id)}
                      data-selecionada={aberto}
                      aria-expanded={aberto}
                    >
                      <td className="forte num" style={{ textAlign: "center" }}>
                        {posicao(l) ?? "—"}
                      </td>
                      <td className="forte quebra">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <ChevronRight
                            size={15}
                            aria-hidden
                            style={{ transform: aberto ? "rotate(90deg)" : "none", transition: "transform 160ms ease-out" }}
                          />
                          {l.nome}
                        </span>
                      </td>
                      <td>{l.setor ?? "—"}</td>
                      <td className="direita">{formatarMinutos(l.previsto)}</td>
                      <td className="direita" style={{ color: l.ausencias > 0 ? "var(--erro)" : "var(--tinta-3)" }}>
                        {l.ausencias > 0 ? formatarMinutos(l.ausencias) : "—"}
                      </td>
                      <td className="direita">{formatarMinutos(l.produzido)}</td>
                      <td className="direita">{l.operacoes}</td>
                      <td>
                        <BarraEficiencia ef={l.eficiencia} />
                      </td>
                      <td>
                        <BarraEficiencia ef={l.produtividade} rotulo="Produtividade" />
                      </td>
                    </tr>
                    {aberto && (
                      <tr className="detalhe">
                        <td colSpan={9} style={{ padding: "8px 20px 16px" }}>
                          {l.dias.length ? (
                            <DetalheDias costureiraId={l.id} dias={l.dias} />
                          ) : (
                            <div className="vazio">Sem jornada nem produção neste período.</div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            {visiveis.length > 0 && (
              <tfoot>
                <tr className="total">
                  <td colSpan={3}>{tabela.filtrando ? "Total filtrado" : "Total da equipe"}</td>
                  <td className="direita">{formatarMinutos(totalPrev)}</td>
                  <td className="direita">{totalAus > 0 ? formatarMinutos(totalAus) : "—"}</td>
                  <td className="direita">{formatarMinutos(totalProd)}</td>
                  <td className="direita">{totalCupons}</td>
                  <td>
                    <BarraEficiencia ef={efPeriodo} />
                  </td>
                  <td>
                    <BarraEficiencia ef={prodPeriodo} rotulo="Produtividade" />
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          {tabela.rodape}
          {visiveis.length === 0 && !carregando && (
            <div className="vazio">
              <strong>Nenhuma costureira neste período</strong>
              Cadastre costureiras e aponte cupons para ver a eficiência aqui.
            </div>
          )}
        </div>
      </section>
    </ProducaoLayout>
  );
}

function Indicador({ rotulo, dica, valor, classe }: { rotulo: string; dica: string; valor: number | null; classe: string }) {
  const texto = situacao(valor);
  const Icone = valor !== null && valor >= 0.85 ? CheckCircle2 : AlertTriangle;
  return (
    <div className="indicador" title={dica}>
      <span className="indicador-rotulo legenda">
        <i className={classe} />
        {rotulo}
      </span>
      <div className="numero-heroi">{pct(valor)}</div>
      {texto && (
        <span className="situacao" style={{ color: corEficiencia(valor) }}>
          <Icone size={14} aria-hidden />
          {texto}
        </span>
      )}
    </div>
  );
}

function DetalheDias({ costureiraId, dias }: { costureiraId: number; dias: Dia[] }) {
  // dia aberto: mostra as operações que ela fez nele
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const tabela = useTabela<Dia>(dias, [
    { id: "data", titulo: "Dia", valor: (d) => d.data, texto: (d) => `${formatarData(d.data)} ${DIAS_SEMANA[diaSemana(d.data)]}` },
    { id: "jornada", titulo: "Jornada", alinhar: "right", valor: (d) => d.jornada },
    { id: "ocorrencias", titulo: "Ocorrências", alinhar: "right", valor: (d) => d.ocorrencias },
    { id: "disponivel", titulo: "Disponível", alinhar: "right", valor: (d) => d.disponivel },
    { id: "produzido", titulo: "Produzido", alinhar: "right", valor: (d) => d.produzido, texto: (d) => minutos(d.produzido) },
    { id: "cupons", titulo: "Cupons", alinhar: "right", valor: (d) => d.operacoes },
    {
      id: "eficiencia",
      titulo: <span title={DICA_EFICIENCIA}>Eficiência</span>,
      largura: "20%",
      valor: (d) => emPct(razao(d.produzido, d.disponivel)),
      texto: (d) => (d.disponivel > 0 ? pct(razao(d.produzido, d.disponivel)) : "produção sem jornada"),
    },
    {
      id: "produtividade",
      titulo: <span title={DICA_PRODUTIVIDADE}>Produtividade</span>,
      largura: "20%",
      valor: (d) => emPct(razao(d.produzido, d.previsto)),
      texto: (d) => pct(razao(d.produzido, d.previsto)),
    },
  ]);
  return (
    <>
      <table className="tabela">
        {tabela.thead}
        <tbody>
          {tabela.visiveis.map((d) => {
            const temCupom = d.operacoes > 0;
            const aberto = temCupom && diaAberto === d.data;
            return (
            <Fragment key={d.data}>
            <tr
              style={temCupom ? { cursor: "pointer" } : undefined}
              onClick={temCupom ? () => setDiaAberto(aberto ? null : d.data) : undefined}
              data-selecionada={aberto}
              aria-expanded={temCupom ? aberto : undefined}
              title={temCupom ? (aberto ? "Clique para fechar" : "Clique para ver as operações do dia") : undefined}
            >
              <td>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <ChevronRight
                    size={14}
                    aria-hidden
                    style={{
                      visibility: temCupom ? "visible" : "hidden",
                      transform: aberto ? "rotate(90deg)" : "none",
                      transition: "transform 160ms ease-out",
                    }}
                  />
                  <span>
                    {formatarData(d.data)} <span className="fraco">{DIAS_SEMANA[diaSemana(d.data)].slice(0, 3)}</span>
                  </span>
                </span>
              </td>
              <td className="direita">{d.jornada}</td>
              <td
                className="direita"
                style={{ color: d.ocorrencias < 0 ? "var(--erro)" : d.ocorrencias > 0 ? "var(--ok)" : "var(--tinta-3)" }}
              >
                {d.ocorrencias > 0 ? `+${d.ocorrencias}` : d.ocorrencias || "—"}
              </td>
              <td className="direita">{d.disponivel}</td>
              <td className="direita">{minutos(d.produzido)}</td>
              <td className="direita">{d.operacoes}</td>
              <td>
                {d.disponivel > 0 ? (
                  <BarraEficiencia ef={razao(d.produzido, d.disponivel)} />
                ) : d.produzido > 0 ? (
                  <span style={{ color: "var(--alerta)", fontSize: 12.5 }}>Produção num dia sem jornada</span>
                ) : (
                  <span className="fraco">—</span>
                )}
              </td>
              <td>
                {d.previsto > 0 ? (
                  <BarraEficiencia ef={razao(d.produzido, d.previsto)} rotulo="Produtividade" />
                ) : (
                  <span className="fraco">—</span>
                )}
              </td>
            </tr>
            {aberto && (
              <tr className="detalhe-dia">
                <td colSpan={8}>
                  <OperacoesDoDia costureiraId={costureiraId} data={d.data} />
                </td>
              </tr>
            )}
            </Fragment>
            );
          })}
        </tbody>
      </table>
      {tabela.rodape}
    </>
  );
}

type CupomDoDia = {
  id: number;
  nome_operacao: string;
  maquina: string | null;
  parte: "superior" | "inferior";
  ordem: number;
  tempo_minutos: number;
  quantidade: number;
  minutos_total: number;
  ticket: { op: string; referencia: string; nome_item: string | null; cor: string | null; tamanho: string | null } | null;
};

/** Os cupons que a costureira apontou num dia: OP, peça, operação, peças e minutos. */
function OperacoesDoDia({ costureiraId, data }: { costureiraId: number; data: string }) {
  const [cupons, setCupons] = useState<CupomDoDia[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    api<{ apontamentos: CupomDoDia[] }>(`/api/apontamentos?costureira_id=${costureiraId}&data=${data}`)
      .then((r) => vivo && setCupons(r.apontamentos))
      .catch((e) => vivo && setErro(mensagemErro(e)));
    return () => {
      vivo = false;
    };
  }, [costureiraId, data]);

  // ordem inicial: por OP, peça e a ordem das operações; os títulos ordenam por qualquer coluna
  const lista = [...(cupons ?? [])].sort(
    (a, b) =>
      (a.ticket?.op ?? "").localeCompare(b.ticket?.op ?? "", "pt-BR", { numeric: true }) ||
      (a.ticket?.referencia ?? "").localeCompare(b.ticket?.referencia ?? "") ||
      (a.ticket?.cor ?? "").localeCompare(b.ticket?.cor ?? "") ||
      (a.ticket?.tamanho ?? "").localeCompare(b.ticket?.tamanho ?? "", "pt-BR", { numeric: true }) ||
      a.parte.localeCompare(b.parte) * -1 ||
      a.ordem - b.ordem
  );
  const pijama = (c: CupomDoDia) => [c.ticket?.referencia, c.ticket?.cor, c.ticket?.tamanho].filter(Boolean).join(" · ");
  const tabela = useTabela<CupomDoDia>(
    lista,
    [
      { id: "op", titulo: "OP", valor: (c) => c.ticket?.op },
      { id: "pijama", titulo: "Pijama", valor: pijama },
      { id: "operacao", titulo: "Operação", valor: (c) => `${c.nome_operacao} (${c.parte === "superior" ? "Sup" : "Inf"})` },
      { id: "maquina", titulo: "Máquina", valor: (c) => c.maquina },
      { id: "pecas", titulo: "Peças", alinhar: "right", valor: (c) => c.quantidade },
      { id: "tempo", titulo: "Tempo (min)", alinhar: "right", valor: (c) => c.tempo_minutos },
      { id: "minutos", titulo: "Minutos", alinhar: "right", valor: (c) => c.minutos_total },
    ],
    null,
    { filtrosAbertos: false }
  );

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!cupons) return <div className="fraco operacoes-dia-carregando">Carregando as operações…</div>;
  if (!cupons.length) return <div className="fraco operacoes-dia-carregando">Nenhum cupom apontado neste dia.</div>;

  const visiveis = tabela.visiveis;
  const pecas = visiveis.reduce((s, c) => s + c.quantidade, 0);
  const total = visiveis.reduce((s, c) => s + c.minutos_total, 0);
  return (
    <>
    <table className="tabela tabela-compacta operacoes-dia">
      {tabela.thead}
      <tbody>
        {visiveis.map((c) => (
          <tr key={c.id}>
            <td className="num forte">{c.ticket?.op ?? "—"}</td>
            <td className="quebra">{pijama(c) || "—"}</td>
            <td className="quebra">
              {c.nome_operacao} <span className="fraco">({c.parte === "superior" ? "Sup" : "Inf"})</span>
            </td>
            <td className="quebra">{c.maquina ?? "—"}</td>
            <td className="direita num">{c.quantidade.toLocaleString("pt-BR")}</td>
            <td className="direita num">{minutos(c.tempo_minutos)}</td>
            <td className="direita num forte">{minutos(c.minutos_total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="total">
          <td colSpan={4}>
            {visiveis.length} {visiveis.length === 1 ? "cupom" : "cupons"}
            {tabela.filtrando && <span className="fraco"> (filtrados)</span>}
          </td>
          <td className="direita num">{pecas.toLocaleString("pt-BR")}</td>
          <td />
          <td className="direita num">{minutos(total)}</td>
        </tr>
      </tfoot>
    </table>
    {tabela.rodape}
    </>
  );
}
