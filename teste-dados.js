const D = require("./recibopop-dados.js");
let falhas = 0;
function eq(nome, a, b) {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { falhas++; console.log("FALHOU:", nome, "\n  esperado:", JSON.stringify(b), "\n  obtido:  ", JSON.stringify(a)); }
  else console.log("ok:", nome);
}

// 1) À vista: uma parcela 1/1 paga
const avista = D.gerarParcelas({ totalC: 100000, entradaC: 100000, parcelas: 1, dataEntrada: "2026-11-30" });
eq("à vista gera 1/1 paga", avista, [{ numero: 1, total: 1, valorC: 100000, vencimento: "2026-11-30", pago: true, pagoEm: "2026-11-30" }]);

// 2) Exemplo oficial: R$ 1.000,00 em 5x com entrada de R$ 200,00
const ex = D.gerarParcelas({ totalC: 100000, entradaC: 20000, parcelas: 5, dataEntrada: "2026-11-30", dataInicial: "2026-12-30", diaVencimento: 30 });
eq("exemplo 5x: valores", ex.map(p => p.valorC), [20000, 20000, 20000, 20000, 20000]);
eq("exemplo 5x: numeração", ex.map(p => p.numero), [1, 2, 3, 4, 5]);
eq("exemplo 5x: pagas", ex.map(p => p.pago), [true, false, false, false, false]);
eq("exemplo 5x: vencimentos", ex.map(p => p.vencimento), ["2026-11-30", "2026-12-30", "2027-01-30", "2027-02-28", "2027-03-30"]);

// 3) Centavos ficam na última parcela: R$ 1.000,00 em 3x sem entrada
const cent = D.gerarParcelas({ totalC: 100000, entradaC: 0, parcelas: 3, dataInicial: "2026-12-01", diaVencimento: 1 });
eq("centavos na última: 33,33 / 33,33 / 33,34", cent.map(p => p.valorC), [33333, 33333, 33334]);
eq("soma exata", cent.reduce((s, p) => s + p.valorC, 0), 100000);

// 4) Dia 31 em fevereiro usa o último dia
eq("dia 31 -> 28/02 (não bissexto)", D.venc("2027-01-31", 1, 31), "2027-02-28");
eq("dia 31 -> 29/02 (bissexto 2028)", D.venc("2028-01-31", 1, 31), "2028-02-29");
eq("dia 31 -> 30/04", D.venc("2027-03-31", 1, 31), "2027-04-30");

// 5) Migração do RP-000001 real: total 1000, pago 300 (entrada), saldo 700
const rp1 = { numero: "RP-000001", criadoEm: "2026-11-26T10:00:00.000Z", dados: { cliente: "ERICH", descricao: "Serviço graduação" },
  pagamento: { total: 1000, pago: 300, saldo: 700, quitado: false, pagamentos: [{ valor: 300, data: "2026-11-26T10:00:00.000Z" }] } };
const m1 = D.migrarRecibo(rp1);
eq("RP-000001 vira 2 parcelas (1/2 paga, 2/2 pendente)", m1.plano.parcelas.map(p => [p.numero, p.total, p.valor, p.pago]), [[1, 2, 300, true], [2, 2, 700, false]]);
eq("RP-000001 sem conferir erro", D.conferir(m1), []);
eq("RP-000001 mantém pagamentos originais", m1.pagamento.pagamentos, rp1.pagamento.pagamentos);
eq("RP-000001 mantém número e cliente", [m1.numero, m1.dados.cliente], ["RP-000001", "ERICH"]);

// 6) Migração de recibo à vista antigo (quitado com um pagamento)
const av = { numero: "RP-000002", criadoEm: "2026-11-30T10:00:00.000Z", dados: { cliente: "Teste", descricao: "x" },
  pagamento: { total: 500, pago: 500, saldo: 0, quitado: true, pagamentos: [{ valor: 500, data: "2026-11-30T10:00:00.000Z" }] } };
const m2 = D.migrarRecibo(av);
eq("à vista antigo vira 1/1 paga", m2.plano.parcelas.map(p => [p.numero, p.total, p.pago]), [[1, 1, true]]);
eq("à vista antigo sem erro", D.conferir(m2), []);

// 7) Não duplica: migrar duas vezes dá o mesmo resultado
const duas = D.migrarRecibo(m1);
eq("migrar de novo não muda o recibo", duas, m1);

// 8) Backup inteiro: preserva contador, número, logo e todos os recibos
const backup = { versao: 1, recibos: [rp1, av], contador: { "2026-11": 2 }, numero: "2", logo: "data:image/jpeg;base64,AAA" };
const bm = D.migrarBackup(JSON.stringify(backup));
eq("backup vira versão 2", bm.versao, 2);
eq("backup mantém 2 recibos", bm.recibos.length, 2);
eq("backup preserva contador/numero/logo", [bm.contador, bm.numero, bm.logo], [backup.contador, backup.numero, backup.logo]);
eq("backup: total de pagos preservado", bm.recibos.reduce((s, x) => s + x.pagamento.pago, 0), 800);
eq("backup: parcelas consistentes", bm.recibos.map(x => D.conferir(x)), [[], []]);

// 9) Número repetido é recusado (evita sobrescrever recibos)
let recusou = false;
try { D.migrarBackup({ recibos: [rp1, rp1] }); } catch (e) { recusou = true; }
eq("recusa número repetido", recusou, true);

console.log(falhas === 0 ? "\nTODOS OS TESTES PASSARAM" : "\nFALHAS: " + falhas);
process.exit(falhas ? 1 : 0);
