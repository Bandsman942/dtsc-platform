/** Keep the current form and use its normal error handling after a lost connection. */
export async function activityFetch(input:string, init:RequestInit) {
  try {
    return await fetch(input,init);
  } catch {
    return new Response(null,{status:503});
  }
}
