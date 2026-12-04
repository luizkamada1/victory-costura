"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useTabela } from "@/components/Tabela";
import { DIAS_SEMANA, diaSemana, formatarData } from "@/lib/producao";
import type { ItemDoDia, PecasDia } from "@/lib/pecas";

const n = (v: number) => v.toLocaleString("pt-BR");
const ouTraco = (v: number) => (v > 0 ? n(v) : "—");

/** Janela com as peças que ficaram prontas num dia (abre ao clicar na barra do gráfico). */
export default function PecasDoDia({ dia, onFechar }: { dia: PecasDia; onFechar: () => void }) {
  const janela = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!janela.current?.open) janela.current?.showModal();
  }, []);

  const tabela = useTabela<ItemDoDia>(dia.itens ?? [], [
    { id: "op", titulo: "OP", valor: (i) => i.op },
    { id: "pijama", titulo: "Pijama", largura: "34%", valor: (i) => `${i.referencia} ${i.nome ?? ""}`.trim() },
    { id: "cor", titulo: "Cor", valor: (i) => i.cor },
    { id: "tamanhos", titulo: "Tamanhos", valor: (i) => i.tamanhos.join(", ") },
    { id: "superior", titulo: "Sup", alinhar: "right", valor: (i) => i.superior },
    { id: "inferior", titulo: "Inf", alinhar: "right", valor: (i) => i.inferior },
    { id: "pecas", titulo: "Peças", alinhar: "right", valor: (i) => i.pecas },
    { id: "conjuntos", titulo: "Conj.", alinhar: "right", valor: (i) => i.conjuntos },
  ]);
  const itens = tabela.visiveis;
  const soma = (campo: "superior" | "inferior" | "pecas" | "conjuntos") => itens.reduce((s, i) => s + i[campo], 0);

  return (
    <dialog
      ref={janela}
      className="modal modal-pecas-dia"
      onClose={onFechar}
      onClick={(e) => e.target === janela.current && janela.current.close()}
    >
      <div className="modal-conteudo">
        <div className="modal-cabecalho">
          <div>
            <h2>
              {dia.ate
                ? `Peças prontas de ${formatarData(dia.data)} a ${formatarData(dia.ate)}`
                : `Peças prontas em ${formatarData(dia.data)} · ${DIAS_SEMANA[diaSemana(dia.data)]}`}
            </h2>
            <p className="bloco-descricao num">
              {n(dia.pecas)} peças · {n(dia.conjuntos)} conj. · {n(dia.superior)} Sup · {n(dia.inferior)} Inf
            </p>
          </div>
          <button
            type="button"
            className="botao botao-pequeno botao-icone botao-fantasma"
            onClick={() => janela.current?.close()}
            aria-label="Fechar"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="tabela-caixa pecas-dia-tabela">
          <table className="tabela tabela-compacta">
            {tabela.thead}
            <tbody>
              {itens.map((i) => (
                <tr key={`${i.op}|${i.referencia}|${i.cor ?? ""}`}>
                  <td className="forte num">{i.op}</td>
                  <td className="quebra">
                    {i.referencia}
                    {i.nome && <span className="fraco"> · {i.nome}</span>}
                  </td>
                  <td className="quebra">{i.cor || "—"}</td>
                  <td className="quebra">{i.tamanhos.join(", ") || "—"}</td>
                  <td className="direita num">{ouTraco(i.superior)}</td>
                  <td className="direita num">{ouTraco(i.inferior)}</td>
                  <td className="direita num forte">{n(i.pecas)}</td>
                  <td className="direita num">{ouTraco(i.conjuntos)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total">
                <td colSpan={4}>{tabela.filtrando ? "Total filtrado" : dia.ate ? "Total da semana" : "Total do dia"}</td>
                <td className="direita num">{n(soma("superior"))}</td>
                <td className="direita num">{n(soma("inferior"))}</td>
                <td className="direita num">{n(soma("pecas"))}</td>
                <td className="direita num">{n(soma("conjuntos"))}</td>
              </tr>
            </tfoot>
          </table>
          {tabela.rodape}
        </div>

        <div className="modal-rodape">
          <button type="button" className="botao botao-contorno" onClick={() => janela.current?.close()}>
            Fechar
          </button>
        </div>
      </div>
    </dialog>
  );
}
