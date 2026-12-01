/* ReciboPop V4.0 - estrutura de parcelas e migração de dados.
   Trabalha sempre em centavos (inteiros) para não haver erro de arredondamento.
   Não altera a tela. Usado para testar antes de publicar. */
(function (raiz) {
  "use strict";

  var VERSAO_DADOS = 2;

  function c(valorReais) { return Math.round(Number(valorReais || 0) * 100); }
  function r(centavos) { return centavos / 100; }

  /* Último dia do mês (mes: 0-11) */
  function ultimoDia(ano, mes) { return new Date(ano, mes + 1, 0).getDate(); }

  /* Data no formato AAAA-MM-DD, usando o dia preferido; se o mês não tiver esse dia,
     usa o último dia do mês (ex.: dia 31 em fevereiro -> 28 ou 29). */
  function venc(dataBase, mesesAFrente, diaPreferido) {
    var p = dataBase.split("-").map(Number);
    var total = (p[1] - 1) + mesesAFrente;
    var ano = p[0] + Math.floor(total / 12);
    var mes = ((total % 12) + 12) % 12;
    var dia = Math.min(diaPreferido || p[2], ultimoDia(ano, mes));
    return ano + "-" + String(mes + 1).padStart(2, "0") + "-" + String(dia).padStart(2, "0");
  }

  /* Divide `valor` centavos em `n` partes; a diferença de centavos fica na última. */
  function dividir(valor, n) {
    var base = Math.floor(valor / n);
    var partes = [];
    for (var i = 0; i < n; i++) partes.push(base);
    partes[n - 1] = valor - base * (n - 1);
    return partes;
  }

  /* Gera as parcelas de um plano.
     opcoes: { totalC, entradaC, parcelas (N total, incluindo entrada),
               dataInicial "AAAA-MM-DD" (vencimento da 2ª parcela), diaVencimento, dataEntrada }
     - Com entrada: parcela 1/N é a entrada (paga). As demais dividem o saldo.
     - Sem entrada: as N parcelas dividem o total, todas pendentes. */
  function gerarParcelas(o) {
    var N = o.parcelas || 1;
    var total = o.totalC, entrada = o.entradaC || 0;
    if (total <= 0) throw new Error("Valor total deve ser maior que zero.");
    if (entrada < 0 || entrada > total) throw new Error("Entrada inválida.");
    if (N < 1) throw new Error("Número de parcelas inválido.");
    var parcelas = [];

    if (N === 1) {
      /* À vista: uma parcela única 1/1 */
      var pago1 = entrada === total;
      return [{ numero: 1, total: 1, valorC: total, vencimento: o.dataEntrada, pago: pago1,
                pagoEm: pago1 ? o.dataEntrada : null }];
    }

    if (entrada > 0) {
      parcelas.push({ numero: 1, total: N, valorC: entrada, vencimento: o.dataEntrada, pago: true, pagoEm: o.dataEntrada });
      var saldo = total - entrada;
      var restantes = dividir(saldo, N - 1);
      for (var i = 0; i < N - 1; i++) {
        parcelas.push({ numero: i + 2, total: N, valorC: restantes[i],
          vencimento: venc(o.dataInicial, i, o.diaVencimento), pago: false, pagoEm: null });
      }
    } else {
      var partes = dividir(total, N);
      for (var j = 0; j < N; j++) {
        parcelas.push({ numero: j + 1, total: N, valorC: partes[j],
          vencimento: venc(o.dataInicial, j, o.diaVencimento), pago: false, pagoEm: null });
      }
    }
    return parcelas;
  }

  /* Converte um recibo da V3 (pagamentos soltos) para a V4 (parcelas).
     Regra: cada pagamento já feito vira uma parcela paga; o saldo restante vira
     uma parcela pendente. Não cria pagamento novo, nem apaga nenhum. */
  function migrarRecibo(rec) {
    if (rec && rec.versao === VERSAO_DADOS) return rec;   /* já migrado: não mexe */
    var p = rec.pagamento || {};
    var totalC = c(p.total), pagos = (p.pagamentos || []).filter(function (x) { return c(x.valor) > 0; });
    var parcelas = [], acumulado = 0;

    pagos.forEach(function (x, i) {
      var dia = (x.data || rec.criadoEm || "").slice(0, 10);
      parcelas.push({ numero: i + 1, valorC: c(x.valor), vencimento: dia, pago: true, pagoEm: dia });
      acumulado += c(x.valor);
    });

    var saldoC = totalC - acumulado;
    if (saldoC < 0) throw new Error("Recibo " + rec.numero + ": pagamentos maiores que o total.");
    if (saldoC > 0) {
      var dataRef = (rec.criadoEm || "").slice(0, 10);
      parcelas.push({ numero: parcelas.length + 1, valorC: saldoC, vencimento: dataRef, pago: false, pagoEm: null });
    }
    if (parcelas.length === 0) {
      parcelas.push({ numero: 1, valorC: totalC, vencimento: (rec.criadoEm || "").slice(0, 10), pago: false, pagoEm: null });
    }
    var N = parcelas.length;
    parcelas.forEach(function (x) { x.total = N; x.valor = r(x.valorC); delete x.valorC; });

    var novo = JSON.parse(JSON.stringify(rec));
    novo.versao = VERSAO_DADOS;
    novo.migradoDe = 1;
    novo.plano = { parcelas: parcelas, qtd: N };
    /* o campo pagamentos e os totais antigos são mantidos para compatibilidade */
    return novo;
  }

  /* Confere se um recibo é consistente. Devolve lista de problemas (vazia = ok). */
  function conferir(rec) {
    var erros = [];
    if (!rec.plano || !rec.plano.parcelas) return ["sem plano de parcelas"];
    var ps = rec.plano.parcelas;
    var somaTotal = 0, somaPaga = 0;
    ps.forEach(function (x) { somaTotal += c(x.valor); if (x.pago) somaPaga += c(x.valor); });
    if (somaTotal !== c(rec.pagamento.total)) erros.push("soma das parcelas diferente do total");
    if (somaPaga !== c(rec.pagamento.pago)) erros.push("parcelas pagas diferentes do total pago");
    ps.forEach(function (x, i) { if (x.numero !== i + 1) erros.push("numeração fora de ordem"); });
    return erros;
  }

  /* Migra um backup inteiro, sem perder nada. Não duplica pagamentos: cada recibo
     é migrado uma única vez (a função é idempotente). */
  function migrarBackup(json) {
    var d = typeof json === "string" ? JSON.parse(json) : json;
    if (!d || !Array.isArray(d.recibos)) throw new Error("Backup inválido.");
    var numeros = {};
    var recibos = d.recibos.map(function (rec) {
      if (numeros[rec.numero]) throw new Error("Número de recibo repetido: " + rec.numero);
      numeros[rec.numero] = true;
      return migrarRecibo(rec);
    });
    var saida = JSON.parse(JSON.stringify(d));
    saida.versao = VERSAO_DADOS;
    saida.recibos = recibos;
    return saida;
  }

  var API = { gerarParcelas: gerarParcelas, venc: venc, dividir: dividir,
              migrarRecibo: migrarRecibo, migrarBackup: migrarBackup, conferir: conferir,
              VERSAO_DADOS: VERSAO_DADOS };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else raiz.ReciboPopDados = API;
})(typeof window !== "undefined" ? window : this);
