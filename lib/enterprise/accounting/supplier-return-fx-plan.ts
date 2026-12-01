import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";

/** Read-only arithmetic contract for a tax-free, debt-only acquisition return.
 * The caller must prove receipt and invoice journal legs, historical FX
 * snapshots, original GRNI reconciliation, exact stock carrying basis, and
 * unchanged payable carrying basis (no payments, compensation, revaluation
 * or other adjustments). The credit date does not reprice either basis.
 * This module does not authorize or post a return. */
type Basis = { functionalTotal: Prisma.Decimal; rate: Prisma.Decimal };
type PriorReturn = {
  transactionAmount: Prisma.Decimal;
  stockFunctional: Prisma.Decimal;
  payableFunctional: Prisma.Decimal;
  fxGain: Prisma.Decimal;
  fxLoss: Prisma.Decimal;
};
const zero=BigInt(0),one=BigInt(1),two=BigInt(2);
const maxMoney=BigInt("99999999999999999999");
// Match EnterpriseExchangeRateSnapshot and EnterpriseJournalLine (24,12).
const maxRate=BigInt("999999999999999999999999");
const rateScale=BigInt("1000000000000");
const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
function units(value:Prisma.Decimal,scale:number,max:bigint){
  if(!value.isFinite()||value.lt(0)||value.decimalPlaces()>scale)return fail();
  const n=BigInt(value.toFixed(scale).replace(".",""));
  if(n>max)return fail();
  return n;
}
function micros(value:Prisma.Decimal){return units(value,6,maxMoney);}
function decimal(value:bigint){
  if(value<zero||value>maxMoney)return fail();
  const digits=value.toString().padStart(7,"0");
  return new Prisma.Decimal(digits.slice(0,-6)+"."+digits.slice(-6));
}
function ratio(numerator:bigint,denominator:bigint){
  if(denominator<=zero||numerator<zero)return fail();
  return numerator/denominator+(numerator%denominator*two>=denominator?one:zero);
}
export function planSupplierReturnHistoricalFx(input:{
  currencyCode:string;functionalCurrencyCode:string;
  transactionTotal:Prisma.Decimal;
  receipt:Basis;invoice:Basis;
  prior:ReadonlyArray<PriorReturn>;
  transactionAmount:Prisma.Decimal;
}){
  if(!/^[A-Z]{3}$/.test(input.currencyCode)||!/^[A-Z]{3}$/.test(input.functionalCurrencyCode)||input.prior.length>100)return fail();
  const total=micros(input.transactionTotal),requested=micros(input.transactionAmount);
  if(total<=zero||requested<=zero)return fail();
  const stockBasis=micros(input.receipt.functionalTotal),debtBasis=micros(input.invoice.functionalTotal);
  for(const [basis,stored] of [[input.receipt,stockBasis],[input.invoice,debtBasis]] as const){
    const rate=units(basis.rate,12,maxRate);
    if(rate<=zero||stored<=zero||
      (input.currencyCode===input.functionalCurrencyCode&&rate!==rateScale)||
      ratio(total*rate,rateScale)!==stored)return fail();
  }
  let returned=zero;
  const split=(amount:bigint)=>{
    if(amount<=zero||returned+amount>total)return fail();
    // Cumulative residual allocation ensures that the last return cannot
    // leave a fractional functional cent/microunit or over-credit the basis.
    const stock=ratio(stockBasis*(returned+amount),total)-ratio(stockBasis*returned,total);
    const payable=ratio(debtBasis*(returned+amount),total)-ratio(debtBasis*returned,total);
    if(stock<=zero||payable<=zero)return fail();
    return {stock,payable,gain:payable>stock?payable-stock:zero,loss:stock>payable?stock-payable:zero};
  };
  for(const row of input.prior){
    const amount=micros(row.transactionAmount);
    const part=split(amount);
    if(micros(row.stockFunctional)!==part.stock||micros(row.payableFunctional)!==part.payable||
      micros(row.fxGain)!==part.gain||micros(row.fxLoss)!==part.loss)return fail();
    returned+=amount;
  }
  const part=split(requested);
  if(part.payable+part.loss!==part.stock+part.gain)return fail();
  return {
    currencyCode:input.currencyCode,functionalCurrencyCode:input.functionalCurrencyCode,
    transactionAmount:input.transactionAmount,
    stockFunctional:decimal(part.stock),clearingFunctional:decimal(part.stock),
    payableFunctional:decimal(part.payable),fxGain:decimal(part.gain),fxLoss:decimal(part.loss),
    remainingTransaction:decimal(total-returned-requested),
    remainingStockFunctional:decimal(stockBasis-ratio(stockBasis*(returned+requested),total)),
    remainingPayableFunctional:decimal(debtBasis-ratio(debtBasis*(returned+requested),total)),
  };
}
