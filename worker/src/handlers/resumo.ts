import type { Db, Document } from "mongodb";
import type { Env } from "../env";
import { json, VALUE_BRL_EXPR } from "../http";

/**
 * "Patrimônio" aqui é o capital líquido investido (compras - vendas), em
 * BRL (convertendo pelo usd_rate do movimento quando aplicável). Não há
 * fonte de cotação atual no banco, então isto é custo, não valor de mercado
 * marcado a mercado — um próximo passo natural seria plugar uma API de
 * cotações para "posição atual" a preço de mercado.
 */
const SIGNED_VALUE_BRL: Document = {
  $cond: [{ $eq: ["$type", "Compra"] }, VALUE_BRL_EXPR, { $multiply: [VALUE_BRL_EXPR, -1] }],
};
const SIGNED_QUANTITY: Document = {
  $cond: [{ $eq: ["$type", "Compra"] }, "$quantity", { $multiply: ["$quantity", -1] }],
};

async function posicaoAtual(db: Db) {
  return db
    .collection("movimentos")
    .aggregate([
      {
        $addFields: {
          signedQuantity: SIGNED_QUANTITY,
          signedValueBRL: SIGNED_VALUE_BRL,
        },
      },
      {
        $group: {
          _id: "$ticker",
          category: { $last: "$category" },
          quantidade: { $sum: "$signedQuantity" },
          valorInvestidoBRL: { $sum: "$signedValueBRL" },
        },
      },
      { $match: { quantidade: { $gt: 1e-9 } } },
      {
        $addFields: {
          precoMedioBRL: { $divide: ["$valorInvestidoBRL", "$quantidade"] },
        },
      },
      { $sort: { valorInvestidoBRL: -1 } },
      {
        $project: {
          _id: 0,
          ticker: "$_id",
          category: 1,
          quantidade: 1,
          valorInvestidoBRL: 1,
          precoMedioBRL: 1,
        },
      },
    ])
    .toArray();
}

async function evolucaoPatrimonio(db: Db) {
  return db
    .collection("movimentos")
    .aggregate([
      { $addFields: { signedValueBRL: SIGNED_VALUE_BRL } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
          aporteLiquidoBRL: { $sum: "$signedValueBRL" },
        },
      },
      { $sort: { _id: 1 } },
      {
        $setWindowFields: {
          sortBy: { _id: 1 },
          output: {
            patrimonioAcumuladoBRL: {
              $sum: "$aporteLiquidoBRL",
              window: { documents: ["unbounded", "current"] },
            },
          },
        },
      },
      { $project: { _id: 0, mes: "$_id", aporteLiquidoBRL: 1, patrimonioAcumuladoBRL: 1 } },
    ])
    .toArray();
}

async function dividendosPorTicker(db: Db) {
  return db
    .collection("dividendos")
    .aggregate([
      { $addFields: { valueBRL: VALUE_BRL_EXPR } },
      { $group: { _id: "$ticker", totalBRL: { $sum: "$valueBRL" } } },
      { $sort: { totalBRL: -1 } },
      { $project: { _id: 0, ticker: "$_id", totalBRL: 1 } },
    ])
    .toArray();
}

async function evolucaoDividendos(db: Db) {
  return db
    .collection("dividendos")
    .aggregate([
      { $addFields: { valueBRL: VALUE_BRL_EXPR } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$date" } },
          totalBRL: { $sum: "$valueBRL" },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, mes: "$_id", totalBRL: 1 } },
    ])
    .toArray();
}

export async function handleResumo(db: Db, env: Env): Promise<Response> {
  const [posicao, evolucaoPatr, divPorTicker, evolucaoDiv] = await Promise.all([
    posicaoAtual(db),
    evolucaoPatrimonio(db),
    dividendosPorTicker(db),
    evolucaoDividendos(db),
  ]);

  const patrimonioInvestidoBRL = posicao.reduce(
    (acc, p) => acc + (p.valorInvestidoBRL as number),
    0
  );
  const totalDividendosBRL = divPorTicker.reduce(
    (acc, d) => acc + (d.totalBRL as number),
    0
  );

  return json(
    {
      patrimonioInvestidoBRL,
      totalDividendosBRL,
      posicaoAtual: posicao,
      dividendosPorTicker: divPorTicker,
      evolucaoPatrimonio: evolucaoPatr,
      evolucaoDividendos: evolucaoDiv,
    },
    env
  );
}
