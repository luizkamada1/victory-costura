"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { api, mensagemErro } from "@/components/Layout";
import type { DiaCapacidade } from "@/app/api/capacidade/route";
import { DIAS_SEMANA, diaSemana, formatarMinutos } from "@/lib/producao";

type Resposta = {
  dias: DiaCapacidade[];
  entrou: number;
  saiu: number;
  saldo: number;
  pecasEntrada: number;
  filaInicio: number;
  filaInicioDias: number | null;
  filaAgora: number;
  filaAgoraDias: number | null;
  filaAndamento: number;
  filaAguardando: number;
  capacidadeDia: number;
  limite: string;
};

const n1 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const dias = (v: number | null) => (v === null ? "—" : `${n1(v)} ${v >= 0.95 && v < 1.05 ? "dia" : "dias"}`);
type TipoGrafico = "entrou" | "saiu" | "fila";
type SituacaoFila = "tudo" | "andamento" | "aguardando";
const CHAVE_EFICIENCIA = "fila-eficiencia";

/**
 * A costura está dando conta? Compara o serviço que entrou (tickets gerados) com o que saiu
 * (cupons apontados) e mostra a fila, em dias de trabalho, ao fim de cada dia útil do período.
 */
export default function CapacidadeCostura({ inicio, fim, pecasSaida }: { inicio: string; fim: string; pecasSaida: number }) {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // eficiência da equipe usada para calcular a fila: 100% = no tempo padrão das operações
  const [eficiencia, setEficiencia] = useState("100");
  // gráfico mostrado embaixo; troca ao clicar no card
  const [grafico, setGrafico] = useState<TipoGrafico>("fila");
  // quais OPs entram no card "Fila hoje"
  const [situacao, setSituacao] = useState<SituacaoFila>("tudo");

  useEffect(() => {
    try {
      const salvo = localStorage.getItem(CHAVE_EFICIENCIA);
      if (salvo && Number(salvo) > 0) setEficiencia(salvo);
    } catch {}
  }, []);

  function mudarEficiencia(v: string) {
    setEficiencia(v);
    try {
      if (Number(v) > 0) localStorage.setItem(CHAVE_EFICIENCIA, v);
    } catch {}
  }

  // a 80% de eficiência, 1 hora de tempo padrão leva 1h15 de verdade
  const ef = Number(eficiencia.replace(",", ".")) > 0 ? Number(eficiencia.replace(",", ".")) : 100;
  const fator = 100 / ef;
  const ajustar = (v: number | null) => (v === null ? null : v * fator);

  useEffect(() => {
    if (!inicio || !fim) return;
    setCarregando(true);
    api<Resposta>(`/api/capacidade?inicio=${inicio}&fim=${fim}`)
      .then((r) => {
        setDados(r);
        setErro(null);
      })
      .catch((e) => setErro(mensagemErro(e)))
      .finally(() => setCarregando(false));
  }, [inicio, fim]);

  const acumulou = (dados?.saldo ?? 0) > 0;
  const variacao =
    dados && dados.filaAgoraDias !== null && dados.filaInicioDias !== null ? dados.filaAgoraDias - dados.filaInicioDias : null;
  const filaMin = !dados
    ? 0
    : situacao === "andamento"
      ? dados.filaAndamento
      : situacao === "aguardando"
        ? dados.filaAguardando
        : dados.filaAgora;
  const filaDias = dados && dados.capacidadeDia > 0 ? filaMin / dados.capacidadeDia : null;
  // card que abre um gráfico: clica em qualquer ponto dele, menos nos campos
  const cardGrafico = (tipo: TipoGrafico, classe = "") => ({
    className: `kpi-clicavel ${grafico === tipo ? "ativo" : ""} ${classe}`.trim(),
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      if (!(e.target as HTMLElement).closest("input, select, .entrada-sufixo")) setGrafico(tipo);
    },
  });
  const rotuloGrafico = (tipo: TipoGrafico, texto: string) => (
    <button type="button" className="indicador-rotulo kpi-botao" aria-pressed={grafico === tipo} title="Ver o gráfico">
      {texto}
    </button>
  );
  const diasGrafico = (dados?.dias ?? []).map((d) => ({ ...d, fila: d.fila * fator, filaDias: ajustar(d.filaDias) }));

  return (
    <section className="bloco" aria-busy={carregando}>
      <div className="bloco-cabecalho" style={{ alignItems: "flex-start" }}>
        <div>
          <h2>A costura está dando conta?</h2>
          {dados && dados.entrou + dados.saiu > 0 && (
            <span className="situacao" style={{ color: acumulou ? "var(--erro)" : "var(--ok)", marginTop: 4 }}>
              {acumulou ? <AlertTriangle size={14} aria-hidden /> : <CheckCircle2 size={14} aria-hidden />}
              {acumulou ? "Acumulando serviço: entrou mais do que saiu" : "Dando conta: saiu tanto ou mais do que entrou"}
            </span>
          )}
        </div>
      </div>
      {erro && <p className="fraco">{erro}</p>}

      <div className="capacidade-kpis num" style={{ opacity: carregando ? 0.5 : 1 }}>
        <div {...cardGrafico("entrou")}>
          {rotuloGrafico("entrou", "Entrou")}
          <strong>{dados ? formatarMinutos(dados.entrou) : "—"}</strong>
          <span className="kpi-nota">{dados ? `${dados.pecasEntrada.toLocaleString("pt-BR")} peças` : ""}</span>
        </div>
        <div {...cardGrafico("saiu")}>
          {rotuloGrafico("saiu", "Saiu")}
          <strong>{dados ? formatarMinutos(dados.saiu) : "—"}</strong>
          <span className="kpi-nota">{pecasSaida.toLocaleString("pt-BR")} peças prontas</span>
        </div>
        <div>
          <span className="indicador-rotulo">Saldo</span>
          <strong style={{ color: !dados || dados.saldo === 0 ? undefined : acumulou ? "var(--erro)" : "var(--ok)" }}>
            {dados ? `${dados.saldo > 0 ? "+" : dados.saldo < 0 ? "−" : ""}${formatarMinutos(Math.abs(dados.saldo))}` : "—"}
          </strong>
          <span className="kpi-nota">{dados ? (acumulou ? "a fila cresceu" : dados.saldo < 0 ? "a fila diminuiu" : "fila igual") : ""}</span>
        </div>
        <div {...cardGrafico("fila", "fila-hoje")}>
          {rotuloGrafico("fila", "Fila hoje")}
          <span className="entrada-sufixo fila-eficiencia" title="Eficiência da equipe usada no cálculo da fila">
            <input
              className="entrada num"
              type="number"
              min={1}
              max={200}
              step={1}
              placeholder="100"
              value={eficiencia}
              onChange={(e) => mudarEficiencia(e.target.value)}
              aria-label="Eficiência da equipe usada para calcular a fila, em porcentagem"
            />
            <span>%</span>
          </span>
          <div className="fila-valor">
            <strong>{dados ? dias(ajustar(filaDias)) : "—"}</strong>
            <select
              className="entrada"
              value={situacao}
              onChange={(e) => setSituacao(e.target.value as SituacaoFila)}
              aria-label="Quais OPs entram na fila de hoje"
            >
              <option value="tudo">Tudo</option>
              <option value="andamento">Em andamento</option>
              <option value="aguardando">Aguardando</option>
            </select>
          </div>
          <span className="kpi-nota">
            {dados ? `${formatarMinutos(filaMin * fator)} de costura` : ""}
            {situacao === "tudo" && variacao !== null && dados?.filaInicioDias !== null ? ` · era ${dias(ajustar(dados!.filaInicioDias))}` : ""}
            {ef !== 100 && dados ? ` · ${formatarMinutos(filaMin)} no tempo padrão` : ""}
          </span>
        </div>
      </div>

      <h3 className="detalhe-titulo" style={{ marginTop: 14 }}>
        {grafico === "entrou" ? "Entrou por dia" : grafico === "saiu" ? "Saiu por dia" : "Fila ao fim de cada dia útil"}{" "}
        <span className="fraco" style={{ fontWeight: 400 }}>
          {grafico === "entrou" && "· horas de costura dos tickets gerados no dia"}
          {grafico === "saiu" && "· horas de costura dos cupons apontados no dia"}
          {grafico === "fila" && <>· {situacao !== "tudo" ? "fila inteira, " : ""}em dias de trabalho{ef !== 100 ? `, a ${ef.toLocaleString("pt-BR")}% de eficiência` : ""}</>}
        </span>
      </h3>
      {grafico === "fila" ? (
        <GraficoFila dias={diasGrafico} carregando={carregando} />
      ) : (
        <GraficoHoras key={grafico} tipo={grafico} dias={dados?.dias ?? []} carregando={carregando} />
      )}
    </section>
  );
}

const ALTURA = 170;
const M = { topo: 16, direita: 56, baixo: 28, esquerda: 44 };

/** Horas de costura que entraram (ou saíram) em cada dia: uma barra por dia e a linha da média. */
function GraficoHoras({ tipo, dias: pontos, carregando }: { tipo: "entrou" | "saiu"; dias: DiaCapacidade[]; carregando?: boolean }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(640);
  const [ativo, setAtivo] = useState<number | null>(null);

  const valores = pontos.map((p) => (tipo === "entrou" ? p.entrada : p.saida) / 60);
  const vazio = !valores.some((v) => v > 0);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setLargura(Math.max(280, e.contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, [vazio]);

  if (vazio) {
    return (
      <div ref={caixa} className="grafico">
        <div className="vazio" style={{ height: ALTURA, display: "grid", placeContent: "center" }}>
          <strong>{tipo === "entrou" ? "Nada entrou neste período" : "Nada saiu neste período"}</strong>
          {tipo === "entrou" ? "Aparece quando houver tickets gerados." : "Aparece quando houver cupons apontados."}
        </div>
      </div>
    );
  }

  // escala redonda, em horas
  const bruto = Math.max(...valores, 1) / 4;
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = ([1, 2, 2.5, 5].find((m) => m * pot >= bruto) ?? 10) * pot;
  const topo = Math.ceil(Math.max(...valores, 1) / passo) * passo;
  const marcas = Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo);
  const larguraUtil = largura - M.esquerda - M.direita;
  const alturaUtil = ALTURA - M.topo - M.baixo;
  const faixa = larguraUtil / pontos.length;
  const larguraBarra = Math.min(44, faixa * 0.64);
  const y = (v: number) => M.topo + alturaUtil - (v / topo) * alturaUtil;
  const centro = (i: number) => M.esquerda + faixa * i + faixa / 2;
  const media = valores.reduce((s, v) => s + v, 0) / valores.length;
  const passoDatas = Math.max(1, Math.ceil((pontos.length * 46) / larguraUtil));
  const p = ativo !== null ? pontos[ativo] : null;
  const dicaEsquerda = ativo !== null ? Math.min(Math.max(centro(ativo) - 85, 0), largura - 170) : 0;

  return (
    <div ref={caixa} className="grafico" style={{ opacity: carregando ? 0.5 : 1 }}>
      <svg
        width={largura}
        height={ALTURA}
        role="img"
        aria-label={`Horas de costura que ${tipo === "entrou" ? "entraram" : "saíram"} por dia. Média de ${formatarMinutos(media * 60)} por dia.`}
      >
        {marcas.map((m) => (
          <g key={m}>
            <line x1={M.esquerda} x2={largura - M.direita} y1={y(m)} y2={y(m)} className="grafico-grade" />
            <text x={M.esquerda - 8} y={y(m)} className="grafico-eixo" textAnchor="end" dominantBaseline="middle">
              {m.toLocaleString("pt-BR")}h
            </text>
          </g>
        ))}
        {pontos.length > 1 && (
          <>
            <line x1={M.esquerda} x2={largura - M.direita} y1={y(media)} y2={y(media)} className="grafico-media" style={{ pointerEvents: "none" }} />
            <text x={largura - M.direita + 6} y={y(media)} className="grafico-eixo" dominantBaseline="middle">
              média
            </text>
          </>
        )}
        {pontos.map((pt, i) => {
          const v = valores[i];
          const h = y(0) - y(v);
          const x = centro(i) - larguraBarra / 2;
          const raio = Math.min(4, h, larguraBarra / 2);
          return (
            <g
              key={pt.data}
              onPointerEnter={() => setAtivo(i)}
              onPointerLeave={() => setAtivo(null)}
              style={{ opacity: ativo !== null && ativo !== i ? 0.5 : 1, transition: "opacity 120ms ease" }}
            >
              <rect x={M.esquerda + faixa * i} y={M.topo} width={faixa} height={alturaUtil} fill="transparent" />
              {h > 0 && (
                <path
                  className="barra-pecas"
                  d={`M${x},${y(0)} V${y(v) + raio} Q${x},${y(v)} ${x + raio},${y(v)} H${x + larguraBarra - raio} Q${x + larguraBarra},${y(v)} ${x + larguraBarra},${y(v) + raio} V${y(0)} Z`}
                />
              )}
              {faixa >= 40 && v > 0 && (
                <text x={centro(i)} y={y(v) - 5} className="grafico-rotulo-barra rotulo-contorno" textAnchor="middle">
                  {formatarMinutos(v * 60)}
                </text>
              )}
              {(pontos.length - 1 - i) % passoDatas === 0 && (
                <text x={centro(i)} y={ALTURA - 8} className="grafico-eixo" textAnchor="middle">
                  {diaMes(pt.data)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {p && ativo !== null && (
        <div className="grafico-dica" style={{ width: 170, left: dicaEsquerda, top: Math.max(0, y(valores[ativo]) - 76) }}>
          <strong>{formatarMinutos(valores[ativo] * 60)}</strong>
          <span>
            {diaMes(p.data)} · {DIAS_SEMANA[diaSemana(p.data)]}
          </span>
          <span>Média {formatarMinutos(media * 60)} por dia</span>
        </div>
      )}
    </div>
  );
}

function GraficoFila({ dias: pontos, carregando }: { dias: DiaCapacidade[]; carregando?: boolean }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(640);
  const [ativo, setAtivo] = useState<number | null>(null);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setLargura(Math.max(280, e.contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, [pontos.length === 0]);

  const valores = pontos.map((p) => p.filaDias ?? 0);
  if (pontos.length === 0 || pontos.every((p) => p.filaDias === null)) {
    return (
      <div ref={caixa} className="grafico">
        <div className="vazio" style={{ height: ALTURA, display: "grid", placeContent: "center" }}>
          <strong>Sem dados de fila neste período</strong>
          Aparece quando houver tickets gerados e costureiras ativas.
        </div>
      </div>
    );
  }

  const maior = Math.max(1, ...valores);
  const passo = maior <= 2 ? 0.5 : maior <= 5 ? 1 : maior <= 10 ? 2 : 5;
  const topo = Math.ceil(maior / passo) * passo;
  const marcas = Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo);
  const larguraUtil = largura - M.esquerda - M.direita;
  const alturaUtil = ALTURA - M.topo - M.baixo;
  const x = (i: number) => M.esquerda + (pontos.length === 1 ? larguraUtil / 2 : (i / (pontos.length - 1)) * larguraUtil);
  const y = (v: number) => M.topo + alturaUtil - (v / topo) * alturaUtil;
  const linha = valores.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${linha} L${x(valores.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const ultimo = pontos.length - 1;
  const passoDatas = Math.max(1, Math.ceil((pontos.length * 46) / larguraUtil));
  const subiu = valores[ultimo] > valores[0];

  function apontar(e: React.PointerEvent<SVGRectElement>) {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    let melhor = 0;
    for (let i = 1; i < pontos.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(melhor) - px)) melhor = i;
    setAtivo(melhor);
  }

  const p = ativo !== null ? pontos[ativo] : null;
  const dicaEsquerda = ativo !== null ? Math.min(Math.max(x(ativo) - 95, 0), largura - 190) : 0;

  return (
    <div ref={caixa} className="grafico" style={{ opacity: carregando ? 0.5 : 1 }}>
      <svg
        width={largura}
        height={ALTURA}
        role="img"
        aria-label={`Fila em dias de trabalho: começou com ${n1(valores[0])} e terminou com ${n1(valores[ultimo])}.`}
      >
        {marcas.map((m) => (
          <g key={m}>
            <line x1={M.esquerda} x2={largura - M.direita} y1={y(m)} y2={y(m)} className="grafico-grade" />
            <text x={M.esquerda - 8} y={y(m)} className="grafico-eixo" textAnchor="end" dominantBaseline="middle">
              {m.toLocaleString("pt-BR")}
            </text>
          </g>
        ))}
        {pontos.map((pt, i) =>
          (ultimo - i) % passoDatas === 0 ? (
            <text key={pt.data} x={x(i)} y={ALTURA - 8} className="grafico-eixo" textAnchor="middle">
              {diaMes(pt.data)}
            </text>
          ) : null
        )}
        <path d={area} className={subiu ? "fila-area fila-area-sobe" : "fila-area"} />
        {ativo !== null && <line x1={x(ativo)} x2={x(ativo)} y1={M.topo} y2={M.topo + alturaUtil} className="grafico-mira" />}
        <path d={linha} className={subiu ? "grafico-linha fila-linha-sobe" : "grafico-linha fila-linha-desce"} />
        {ativo !== null && <circle cx={x(ativo)} cy={y(valores[ativo])} r={5} className="grafico-ponto" />}
        <text x={x(ultimo) + 8} y={y(valores[ultimo])} className="grafico-rotulo" dominantBaseline="middle">
          {n1(valores[ultimo])}
        </text>
        <rect
          x={M.esquerda - 12}
          y={M.topo}
          width={larguraUtil + 24}
          height={alturaUtil}
          fill="transparent"
          onPointerMove={apontar}
          onPointerLeave={() => setAtivo(null)}
        />
      </svg>
      {p && ativo !== null && (
        <div className="grafico-dica" style={{ width: 190, left: dicaEsquerda, top: Math.max(0, y(valores[ativo]) - 104) }}>
          <strong>{dias(p.filaDias)}</strong>
          <span>
            {diaMes(p.data)} · {DIAS_SEMANA[diaSemana(p.data)]}
          </span>
          <span>
            Entrou {formatarMinutos(p.entrada)} · saiu {formatarMinutos(p.saida)}
          </span>
          <span>Fila {formatarMinutos(p.fila)}</span>
        </div>
      )}
    </div>
  );
}
