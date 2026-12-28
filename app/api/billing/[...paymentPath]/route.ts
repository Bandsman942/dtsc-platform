import { NextResponse } from "next/server";
import { GET as readPaymentHistory } from "@/lib/payments/http/client-payment-history";
import { GET as readInvoicePayment } from "@/lib/payments/http/invoice-payment-state";

type Params = { params: Promise<{ paymentPath: string[] }> };

/** Preserve the two explicit PAY-1 URLs while using a single source route.
 * Existing literal billing routes keep Next's precedence. No arbitrary
 * method, handler name, operation or tenant may be selected by the caller. */
export async function GET(req: Request, { params }: Params) {
  const { paymentPath } = await params;
  if (paymentPath.length === 1 && paymentPath[0] === "payments") {
    return readPaymentHistory(req);
  }
  if (paymentPath.length === 3 && paymentPath[0] === "invoices" && paymentPath[1] && paymentPath[2] === "payment") {
    return readInvoicePayment(req, { params: Promise.resolve({ id: paymentPath[1] }) });
  }
  return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
