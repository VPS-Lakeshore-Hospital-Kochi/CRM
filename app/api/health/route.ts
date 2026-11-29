/** Liveness only: no database, so the container reports healthy on its own. */
export function GET() {
  return Response.json({ status: "ok" });
}
